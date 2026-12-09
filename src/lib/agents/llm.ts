import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

/** Anything that can turn (system, user) prompts into JSON matching a zod schema. */
export interface LlmClient {
  generateJson<T>(options: {
    system: string;
    user: string;
    schema: z.ZodType<T>;
    temperature?: number;
    /** Total time this call may take across all model attempts. */
    timeoutMs?: number;
  }): Promise<T>;
}

export class LlmError extends Error {}

/** Used only until model discovery finishes; discovery replaces it with what this key can really use. */
const DEFAULT_MODEL = "gemini-flash-lite-latest";
const TIMEOUT_MS = 20_000;
/** Each model attempt gets at most this long before the next model is tried. */
const ATTEMPT_MS = 12_000;

/** JSON-schema keywords the Gemini API accepts; everything else is stripped. */
const ALLOWED_KEYS = new Set([
  "type",
  "properties",
  "items",
  "required",
  "enum",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "description",
  "anyOf",
]);

export function toGeminiSchema(schema: z.ZodType): unknown {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node === null || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (!ALLOWED_KEYS.has(key)) continue;
      if (key === "properties" && value && typeof value === "object") {
        out[key] = Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, strip(sub)]));
      } else {
        out[key] = strip(value);
      }
    }
    return out;
  };
  return strip(z.toJSONSchema(schema, { target: "draft-2020-12" }));
}

/** Pulls a JSON object out of model text, tolerating stray code fences. */
export function parseJsonText(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  return JSON.parse(trimmed);
}

const NOT_TEXT = /(image|tts|audio|live|embed|vision|robotics|computer|thinking|exp)/i;

/** Numeric version inside a model name, e.g. "models/gemini-3.8-flash" -> 3.8. */
const versionOf = (name: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(name)?.[1] ?? 0);

/**
 * Orders the account's Flash models for use: stable before preview, Flash-Lite
 * before full Flash (higher free quota, rarely overloaded, faster), newest first.
 * Returns bare names such as "gemini-3.8-flash-lite".
 */
export function rankFlashModels(models: { name?: string; supportedActions?: string[] }[]): string[] {
  const score = (name: string) =>
    (/preview/i.test(name) ? 0 : 2) + (/lite/i.test(name) ? 1 : 0) + versionOf(name) / 100;
  return models
    .filter(
      (m): m is { name: string; supportedActions?: string[] } =>
        Boolean(m.name?.includes("flash")) &&
        !NOT_TEXT.test(m.name ?? "") &&
        (m.supportedActions?.includes("generateContent") ?? true),
    )
    .map((m) => m.name.replace(/^models\//, ""))
    .sort((a, b) => score(b) - score(a));
}

/** A model this key can never use (removed or not offered to new users). */
const isGone = (error: unknown) => /(404|not found|no longer available)/i.test(String(error));

/** Errors where another model or a short wait may succeed. */
export const isRetryable = (error: unknown) =>
  /(404|429|500|503|not found|not supported|quota|UNAVAILABLE|overloaded|high demand|aborted|timeout|SyntaxError|JSON)/i.test(
    String(error),
  );

const MAX_MODELS_TRIED = 4;

/** Model discovery must never hold up a plan for long; the default model is used meanwhile. */
const DISCOVERY_MS = 5_000;

/** Rejects if the promise has not settled within `ms`, so a hung network call cannot stall a request. */
export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export class GeminiClient implements LlmClient {
  private readonly ai: GoogleGenAI;
  private models: string[];
  private discovery: Promise<void> | null = null;

  private readonly pinned: boolean;

  constructor(apiKey: string, model?: string) {
    this.ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
    this.pinned = Boolean(model);
    this.models = [model ?? DEFAULT_MODEL];
  }

  /** Forgets a model this key cannot use; if none are left, starts over with discovery. */
  private dropModel(model: string): void {
    const rest = this.models.filter((m) => m !== model);
    if (rest.length > 0) {
      this.models = rest;
      return;
    }
    this.models = [DEFAULT_MODEL];
    this.discovery = null;
  }

  /** Runs once per instance: learns which Flash models this key can use, keeping the preferred one first. */
  private discoverModels(): Promise<void> {
    const lookup = async () => {
      const found: { name?: string; supportedActions?: string[] }[] = [];
      for await (const model of await this.ai.models.list()) found.push(model);
      const ranked = rankFlashModels(found);
      if (ranked.length) {
        // Keep an explicit GEMINI_MODEL first; otherwise trust the ranking.
        const preferred = this.pinned ? this.models : [];
        this.models = [...new Set([...preferred, ...ranked])];
      }
    };
    this.discovery ??= withTimeout(lookup(), DISCOVERY_MS, "Model discovery timed out").catch((error: unknown) => {
      console.warn("Model discovery failed:", String(error).slice(0, 200));
      this.discovery = null; // Try again on the next request instead of staying on the default model.
    });
    return this.discovery;
  }

  async generateJson<T>({
    system,
    user,
    schema,
    temperature = 0.4,
    timeoutMs = TIMEOUT_MS,
  }: {
    system: string;
    user: string;
    schema: z.ZodType<T>;
    temperature?: number;
    timeoutMs?: number;
  }): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    await this.discoverModels();
    let lastError: unknown;
    const candidates = this.models.slice(0, MAX_MODELS_TRIED);
    for (const [index, model] of candidates.entries()) {
      const remaining = deadline - Date.now();
      if (remaining < 2_000) break;
      try {
        const response = await this.ai.models.generateContent({
          model,
          contents: user,
          config: {
            systemInstruction: system,
            temperature,
            responseMimeType: "application/json",
            responseJsonSchema: toGeminiSchema(schema),
            abortSignal: AbortSignal.timeout(Math.min(ATTEMPT_MS, remaining)),
          },
        });
        const parsed = schema.safeParse(parseJsonText(response.text ?? ""));
        if (parsed.success) {
          // Remember the model that worked so later calls start with it.
          if (index > 0) this.models = [model, ...this.models.filter((m) => m !== model)];
          return parsed.data;
        }
        lastError = parsed.error;
      } catch (error) {
        lastError = error;
        console.warn(`Gemini model ${model} failed:`, String(error).slice(0, 120));
        // Never try a removed model again in this instance.
        if (isGone(error)) this.dropModel(model);
        if (!isRetryable(error)) break;
      }
    }
    throw new LlmError(`Model did not return valid JSON: ${String(lastError).slice(0, 200)}`);
  }
}

/** Returns a Gemini client when a key is configured, otherwise null (the app then uses the rule-based planner). */
export function createDefaultClient(env: NodeJS.ProcessEnv = process.env): LlmClient | null {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return new GeminiClient(key, env.GEMINI_MODEL?.trim() || undefined);
}

import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

/** Anything that can turn (system, user) prompts into JSON matching a zod schema. */
export interface LlmClient {
  generateJson<T>(options: { system: string; user: string; schema: z.ZodType<T>; temperature?: number }): Promise<T>;
}

export class LlmError extends Error {}

/** Preferred model; if this account does not have it, a working Flash model is discovered automatically. */
const DEFAULT_MODEL = "gemini-2.5-flash";
const TIMEOUT_MS = 25_000;
const MAX_ATTEMPTS = 2;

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

const EXCLUDED = /(lite|image|tts|audio|live|embed|vision|exp|preview|thinking|robotics|computer)/i;

/** Numeric version inside a model name, e.g. "models/gemini-3.8-flash" -> 3.8. */
const versionOf = (name: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(name)?.[1] ?? 0);

/**
 * Picks the newest stable Gemini Flash model that supports generateContent.
 * Falls back to preview models if no stable one exists.
 */
export function pickFlashModel(models: { name?: string; supportedActions?: string[] }[]): string | null {
  const usable = models.filter(
    (m): m is { name: string; supportedActions?: string[] } =>
      Boolean(m.name?.includes("flash")) && (m.supportedActions?.includes("generateContent") ?? true),
  );
  const rank = (list: typeof usable) => [...list].sort((a, b) => versionOf(b.name) - versionOf(a.name))[0]?.name;
  const stable = usable.filter((m) => !EXCLUDED.test(m.name));
  const preview = usable.filter((m) => !/(lite|image|tts|audio|live|embed|robotics|computer)/i.test(m.name));
  const chosen = rank(stable) ?? rank(preview);
  return chosen ? chosen.replace(/^models\//, "") : null;
}

const isModelMissing = (error: unknown) => /not found|not supported|404/i.test(String(error));

export class GeminiClient implements LlmClient {
  private readonly ai: GoogleGenAI;
  private model: string;
  private discovery: Promise<void> | null = null;

  constructor(apiKey: string, model: string = DEFAULT_MODEL) {
    this.ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
    this.model = model;
  }

  /** Runs once per instance: asks the API which models exist and switches to a working Flash model. */
  private discoverModel(): Promise<void> {
    this.discovery ??= (async () => {
      const models: { name?: string; supportedActions?: string[] }[] = [];
      for await (const model of await this.ai.models.list()) models.push(model);
      const picked = pickFlashModel(models);
      if (picked) this.model = picked;
    })().catch((error: unknown) => {
      console.warn("Model discovery failed:", String(error).slice(0, 200));
    });
    return this.discovery;
  }

  async generateJson<T>({
    system,
    user,
    schema,
    temperature = 0.4,
  }: {
    system: string;
    user: string;
    schema: z.ZodType<T>;
    temperature?: number;
  }): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const response = await this.ai.models.generateContent({
          model: this.model,
          contents: user,
          config: {
            systemInstruction: system,
            temperature,
            responseMimeType: "application/json",
            responseJsonSchema: toGeminiSchema(schema),
            abortSignal: AbortSignal.timeout(TIMEOUT_MS),
          },
        });
        const parsed = schema.safeParse(parseJsonText(response.text ?? ""));
        if (parsed.success) return parsed.data;
        lastError = parsed.error;
      } catch (error) {
        lastError = error;
        if (isModelMissing(error)) await this.discoverModel();
      }
    }
    throw new LlmError(`Model did not return valid JSON: ${String(lastError).slice(0, 200)}`);
  }
}

/** Returns a Gemini client when a key is configured, otherwise null (the app then uses the rule-based planner). */
export function createDefaultClient(env: NodeJS.ProcessEnv = process.env): LlmClient | null {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return new GeminiClient(key, env.GEMINI_MODEL?.trim() || DEFAULT_MODEL);
}

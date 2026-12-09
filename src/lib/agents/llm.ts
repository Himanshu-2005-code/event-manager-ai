import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

/** Anything that can turn (system, user) prompts into JSON matching a zod schema. */
export interface LlmClient {
  generateJson<T>(options: { system: string; user: string; schema: z.ZodType<T>; temperature?: number }): Promise<T>;
}

export class LlmError extends Error {}

const DEFAULT_MODEL = "gemini-flash-latest";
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

export class GeminiClient implements LlmClient {
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  constructor(apiKey: string, model: string = DEFAULT_MODEL) {
    this.ai = new GoogleGenAI({ apiKey });
    this.model = model;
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

import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJsonText, toGeminiSchema } from "@/lib/agents/llm";
import { eventData } from "@/lib/agents/prompts";
import { TtlCache } from "@/lib/cache";
import { buildIcs, googleCalendarUrl, icsEscape } from "@/lib/calendar";
import { eventKind, fallbackChecklist, scaleFor } from "@/lib/fallback";
import { splitNdjson } from "@/lib/ndjson";
import { clientKey, RateLimiter } from "@/lib/rateLimit";
import { context } from "./helpers";

describe("TtlCache", () => {
  it("expires entries and evicts the least recently used", () => {
    let now = 0;
    const cache = new TtlCache<number>(2, 100, () => now);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.get("a");
    cache.set("c", 3);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    now = 200;
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(1);
  });
});

describe("RateLimiter", () => {
  it("blocks after the limit and frees up after the window", () => {
    let now = 0;
    const limiter = new RateLimiter(2, 1_000, () => now);
    expect(limiter.allow("ip")).toBe(true);
    expect(limiter.allow("ip")).toBe(true);
    expect(limiter.allow("ip")).toBe(false);
    expect(limiter.allow("other")).toBe(true);
    now = 1_500;
    expect(limiter.allow("ip")).toBe(true);
  });
  it("reads the client IP from proxy headers", () => {
    expect(clientKey(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientKey(new Headers())).toBe("unknown");
  });
});

describe("calendar", () => {
  it("builds a Google Calendar link in IST", () => {
    const url = new URL(googleCalendarUrl({ title: "Party: Dinner", date: "2027-01-20", start: "19:00", end: "21:00" }));
    expect(url.hostname).toBe("calendar.google.com");
    expect(url.searchParams.get("dates")).toBe("20270120T190000/20270120T210000");
    expect(url.searchParams.get("ctz")).toBe("Asia/Kolkata");
  });
  it("escapes text and builds a valid .ics file", () => {
    expect(icsEscape("a,b;c\nd")).toBe("a\\,b\\;c\\nd");
    const ics = buildIcs({
      eventName: "Party",
      date: "2027-01-20",
      schedule: [{ start: "19:00", end: "21:00", activity: "Dinner" }],
      checklist: [{ task: "Book venue", dueDate: "2026-12-21" }],
      stamp: "20261209T000000Z",
    });
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics).toContain("DTSTART;TZID=Asia/Kolkata:20270120T190000");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261221");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });
});

describe("llm helpers", () => {
  it("keeps only Gemini-supported schema keywords", () => {
    const schema = toGeminiSchema(z.object({ name: z.string().regex(/a/).min(2), n: z.number().max(3) })) as {
      properties: Record<string, Record<string, unknown>>;
    };
    expect(schema.properties.name).toEqual({ type: "string" });
    expect(schema.properties.n).toEqual({ type: "number", maximum: 3 });
    expect(JSON.stringify(schema)).not.toContain("$schema");
  });
  it("parses JSON even inside code fences", () => {
    expect(parseJsonText('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
  it("wraps user data in delimiters for the model", () => {
    const text = eventData(context());
    expect(text.startsWith("<event_data>")).toBe(true);
    expect(text.endsWith("</event_data>")).toBe(true);
  });
});

describe("fallback planner", () => {
  it("classifies events and scales", () => {
    expect(eventKind("corporate conference")).toBe("professional");
    expect(eventKind("college fest")).toBe("campus");
    expect(eventKind("wedding")).toBe("celebration");
    expect([1, 30, 150, 800, 5000].map(scaleFor)).toEqual(["intimate", "small", "medium", "large", "massive"]);
  });
  it("squeezes deadlines into the days left", () => {
    const tasks = fallbackChecklist(context({ daysUntilEvent: 0 })).tasks;
    expect(tasks.every((t) => t.daysBefore === 0)).toBe(true);
  });
});

describe("splitNdjson", () => {
  it("returns complete lines and keeps the partial tail", () => {
    const { lines, rest } = splitNdjson('{"a":1}\n{"b":2}\n{"c"');
    expect(lines).toEqual([{ a: 1 }, { b: 2 }]);
    expect(rest).toBe('{"c"');
  });
  it("skips malformed lines", () => {
    expect(splitNdjson("not json\n").lines).toEqual([]);
  });
});

describe("rankFlashModels", () => {
  it("orders stable Flash before Lite and preview, newest first, and skips non-text models", async () => {
    const { rankFlashModels } = await import("@/lib/agents/llm");
    expect(
      rankFlashModels([
        { name: "models/gemini-2.5-flash", supportedActions: ["generateContent"] },
        { name: "models/gemini-3.8-flash", supportedActions: ["generateContent"] },
        { name: "models/gemini-3.8-flash-lite", supportedActions: ["generateContent"] },
        { name: "models/gemini-4-flash-preview", supportedActions: ["generateContent"] },
        { name: "models/gemini-4-flash-image", supportedActions: ["generateContent"] },
        { name: "models/gemini-3.1-pro", supportedActions: ["generateContent"] },
        { name: "models/text-embedding-004", supportedActions: ["embedContent"] },
      ]),
    ).toEqual(["gemini-3.8-flash-lite", "gemini-3.8-flash", "gemini-2.5-flash", "gemini-4-flash-preview"]);
  });
  it("recognises errors worth retrying on another model", async () => {
    const { isRetryable } = await import("@/lib/agents/llm");
    expect(isRetryable(new Error('{"code":503,"status":"UNAVAILABLE"}'))).toBe(true);
    expect(isRetryable(new Error("You exceeded your current quota"))).toBe(true);
    expect(isRetryable(new Error("API key not valid"))).toBe(false);
  });
});

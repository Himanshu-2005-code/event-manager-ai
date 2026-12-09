import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { POST } from "@/app/api/plan/route";
import { readNdjson } from "@/lib/ndjson";
import { todayIST, subtractDays } from "@/lib/context";

const future = subtractDays(todayIST(), -30);
const body = { eventType: "wedding", date: future, budget: 300000, guests: 120 };

const post = (data: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost/api/plan", {
      method: "POST",
      headers: { "content-type": "application/json", host: "localhost", "x-forwarded-for": `9.9.9.${Math.random()}`, ...headers },
      body: typeof data === "string" ? data : JSON.stringify(data),
    }),
  );

describe("POST /api/plan", () => {
  it("streams agent progress and a complete plan", async () => {
    delete process.env.GEMINI_API_KEY;
    const response = await post(body);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("ndjson");
    const messages: { type: string }[] = [];
    await readNdjson(response.body!, (m) => messages.push(m as { type: string }));
    expect(messages.some((m) => m.type === "trace")).toBe(true);
    expect(messages.at(-1)?.type).toBe("result");
  });

  it("rejects bad input with a clear message", async () => {
    const response = await post({ ...body, guests: -5 });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/guest/i);
  });

  it("rejects past dates, invalid JSON, wrong content type and cross-site calls", async () => {
    expect((await post({ ...body, date: "2020-01-01" })).status).toBe(400);
    expect((await post("{bad json")).status).toBe(400);
    expect((await post(body, { "content-type": "text/plain" })).status).toBe(415);
    expect((await post(body, { origin: "https://evil.example" })).status).toBe(403);
  });

  it("rejects oversized bodies", async () => {
    expect((await post({ ...body, customEventType: "x".repeat(5000) })).status).toBe(413);
  });

  it("rate-limits a single client", async () => {
    const ip = { "x-forwarded-for": "7.7.7.7" };
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await post({ ...body, guests: 0 }, ip)).status);
    expect(statuses).toContain(429);
  });
});

describe("GET /api/health", () => {
  it("reports status without leaking the key", async () => {
    const data = await GET().json();
    expect(data.status).toBe("ok");
    expect(JSON.stringify(data)).not.toMatch(/AIza/);
  });
});

import { describe, expect, it } from "vitest";
import { buildContext, cacheKey, daysBetween, InputError, parseDay, subtractDays, todayIST } from "@/lib/context";

const request = { eventType: "wedding" as const, date: "2027-02-10", budget: 500_000, guests: 200 };

describe("dates", () => {
  it("rejects impossible dates", () => {
    expect(Number.isNaN(parseDay("2027-02-31"))).toBe(true);
    expect(Number.isNaN(parseDay("bad"))).toBe(true);
  });
  it("counts and subtracts days across months", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(subtractDays("2027-03-01", 1)).toBe("2027-02-28");
  });
  it("returns today in IST", () => {
    expect(todayIST(new Date("2026-12-09T20:00:00Z"))).toBe("2026-12-10");
  });
});

describe("buildContext", () => {
  it("derives days left and budget per guest", () => {
    const ctx = buildContext(request, "2026-12-09");
    expect(ctx).toMatchObject({ eventName: "wedding", daysUntilEvent: 63, budgetPerGuest: 2_500 });
  });
  it("uses the custom name for other events", () => {
    expect(buildContext({ ...request, eventType: "other", customEventType: "Housewarming" }, "2026-12-09").eventName).toBe(
      "Housewarming",
    );
  });
  it("rejects past, far-future and impossible dates", () => {
    expect(() => buildContext({ ...request, date: "2026-12-01" }, "2026-12-09")).toThrow(InputError);
    expect(() => buildContext({ ...request, date: "2030-01-01" }, "2026-12-09")).toThrow(/2 years/);
    expect(() => buildContext({ ...request, date: "2027-02-30" }, "2026-12-09")).toThrow(/does not exist/);
  });
  it("builds a stable cache key", () => {
    const ctx = buildContext(request, "2026-12-09");
    expect(cacheKey(ctx)).toBe("wedding|2027-02-10|500000|200|balanced|any|mixed|any");
  });
});

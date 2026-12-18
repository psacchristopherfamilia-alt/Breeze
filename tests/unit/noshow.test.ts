import { describe, expect, it } from "vitest";
import { FALLBACK_PLANS } from "@/lib/plans";
import { WORK_DAYS_PER_MONTH, appointmentsToPayFor, monthlyNoShowCost, planForPros } from "@/lib/noshow";

describe("no-show calculator", () => {
  it("computes missed appointments and lost revenue", () => {
    const r = monthlyNoShowCost({ pros: 3, apptsPerProPerDay: 7, avgTicket: 45, noShowPct: 8 });
    expect(r.appointments).toBe(3 * 7 * WORK_DAYS_PER_MONTH);
    expect(r.missed).toBe(Math.round((3 * 7 * WORK_DAYS_PER_MONTH * 8) / 100));
    expect(r.lost).toBe(r.missed * 45);
  });

  it("never returns negative or impossible values", () => {
    expect(monthlyNoShowCost({ pros: -1, apptsPerProPerDay: 5, avgTicket: 40, noShowPct: 10 }).lost).toBe(0);
    expect(monthlyNoShowCost({ pros: 1, apptsPerProPerDay: 1, avgTicket: 40, noShowPct: 500 }).missed).toBe(WORK_DAYS_PER_MONTH);
  });

  it("picks the plan by team size", () => {
    expect(planForPros(FALLBACK_PLANS, 1)?.code).toBe("solo");
    expect(planForPros(FALLBACK_PLANS, 4)?.code).toBe("studio");
    expect(planForPros(FALLBACK_PLANS, 12)?.code).toBe("salon");
  });

  it("counts how many saved appointments pay for the plan", () => {
    expect(appointmentsToPayFor(5900, 45)).toBe(2);
    expect(appointmentsToPayFor(2900, 0)).toBe(0);
  });
});

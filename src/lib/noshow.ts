import type { PublicPlan } from "./plans";

/** Días de trabajo al mes que usa la calculadora (6 días por semana). */
export const WORK_DAYS_PER_MONTH = 26;

export interface NoShowInput {
  pros: number;
  apptsPerProPerDay: number;
  avgTicket: number;
  noShowPct: number;
}

/** Cuánto se pierde al mes por citas a las que el cliente no llega. Solo aritmética: no promete cuánto baja con Breeze. */
export function monthlyNoShowCost({ pros, apptsPerProPerDay, avgTicket, noShowPct }: NoShowInput) {
  const appointments = Math.max(0, pros) * Math.max(0, apptsPerProPerDay) * WORK_DAYS_PER_MONTH;
  const missed = Math.round((appointments * Math.min(100, Math.max(0, noShowPct))) / 100);
  return { appointments, missed, lost: missed * Math.max(0, avgTicket) };
}

/** Plan que corresponde a un número de profesionales (el último plan no tiene tope). */
export function planForPros(plans: PublicPlan[], pros: number): PublicPlan | undefined {
  return plans.find((p) => pros >= p.minPros && (p.maxPros === null || pros <= p.maxPros)) ?? plans[plans.length - 1];
}

/** Cuántas citas recuperadas al mes pagan el plan. */
export function appointmentsToPayFor(planMonthlyCents: number, avgTicket: number) {
  if (avgTicket <= 0) return 0;
  return Math.ceil(planMonthlyCents / 100 / avgTicket);
}

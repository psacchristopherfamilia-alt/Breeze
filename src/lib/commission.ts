/**
 * Lo que cobra un directorio de reservas con comisión por cada cliente nuevo que llega por él:
 * 20 % de la primera visita, mínimo US$6. Es la tarifa pública de Fresha (fresha.com/pricing),
 * consultada en diciembre de 2026. Si cambia, se cambia aquí y en `bizLanding.commission.note`.
 */
export const MARKETPLACE_FEE = { pct: 20, minUsd: 6 } as const;

/** Comisión del mes por clientes nuevos. Solo aritmética. */
export function monthlyCommission(newClients: number, avgTicket: number) {
  const perClient = Math.max(MARKETPLACE_FEE.minUsd, (Math.max(0, avgTicket) * MARKETPLACE_FEE.pct) / 100);
  return Math.max(0, newClients) * perClient;
}

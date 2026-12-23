/**
 * Datos de los textos legales. ANTES DE LANZAR:
 *  1. Que un abogado de Turks and Caicos revise los textos (src/lib/legal/content.ts).
 *  2. Cambia `reviewed` a true (se quita el aviso de borrador).
 * El test unitario exige que nunca queden datos entre [corchetes]: estas páginas salen en Google.
 * Si se cambia el contenido, sube `version` (queda guardada con la aceptación del negocio).
 */
export const LEGAL = {
  company: "Christopher Familia Perez",
  contactEmail: "Christopherfamiliaperez@gmail.com",
  governingLaw: "the Turks and Caicos Islands",
  version: "2026-12-draft-3",
  updated: "2026-12-23",
  reviewed: false,
} as const;

export type LegalDocId = "privacy" | "terms" | "business-terms";
export const LEGAL_PATH: Record<LegalDocId, string> = {
  privacy: "/privacy",
  terms: "/terms",
  "business-terms": "/business-terms",
};

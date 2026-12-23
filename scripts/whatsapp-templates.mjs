#!/usr/bin/env node
/**
 * Plantillas de WhatsApp de Breeze (4 mensajes × 2 idiomas).
 *   node scripts/whatsapp-templates.mjs            → solo muestra lo que se enviaría (no llama a Meta)
 *   node scripts/whatsapp-templates.mjs --status   → estado de aprobación en Meta
 *   node scripts/whatsapp-templates.mjs --submit   → las envía a Meta para que las apruebe
 * Variables: WHATSAPP_TOKEN y WHATSAPP_BUSINESS_ACCOUNT_ID (y NEXT_PUBLIC_APP_URL para el botón).
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const catalog = JSON.parse(readFileSync(new URL("../src/lib/notifications/whatsapp-templates.json", import.meta.url), "utf8"));

export function buildTemplates(appUrl) {
  const base = appUrl.replace(/\/$/, "");
  return Object.entries(catalog.templates).flatMap(([kind, t]) =>
    ["en", "es"].map((language) => {
      const s = catalog.samples[language];
      const sample = kind === "cancellation" ? [...s.slice(0, 4), s[5]] : s;
      const path = kind === "cancellation" ? "s/coral-barber" : `b/${"a".repeat(64)}`;
      return {
        name: t.name,
        language,
        category: "UTILITY",
        components: [
          { type: "BODY", text: t[language].body, example: { body_text: [sample] } },
          { type: "FOOTER", text: catalog.footer[language] },
          { type: "BUTTONS", buttons: [{ type: "URL", text: t[language].button, url: `${base}/{{1}}`, example: [`${base}/${path}`] }] },
        ],
      };
    }),
  );
}

async function main() {
  const mode = process.argv[2] ?? "--dry-run";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://breeze.saasifytci.com";
  const templates = buildTemplates(appUrl);
  if (mode === "--dry-run") {
    console.log(JSON.stringify(templates, null, 2));
    return;
  }
  const { WHATSAPP_TOKEN: token, WHATSAPP_BUSINESS_ACCOUNT_ID: waba, WHATSAPP_GRAPH_VERSION: v = "v26.0" } = process.env;
  if (!token || !waba) throw new Error("Faltan WHATSAPP_TOKEN o WHATSAPP_BUSINESS_ACCOUNT_ID");
  if (!appUrl.startsWith("https://")) throw new Error("NEXT_PUBLIC_APP_URL debe ser la dirección pública (https://…)");
  const url = `https://graph.facebook.com/${v}/${waba}/message_templates`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  if (mode === "--status") {
    const r = await (await fetch(`${url}?fields=name,language,status,category,rejected_reason&limit=100`, { headers })).json();
    if (r.error) throw new Error(r.error.message);
    for (const t of r.data.filter((x) => x.name.startsWith("breeze_"))) console.log(t.name, t.language, t.status, t.category, t.rejected_reason ?? "");
    return;
  }
  if (mode !== "--submit") throw new Error(`Opción desconocida: ${mode}`);
  let failed = 0;
  for (const t of templates) {
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(t) });
    const r = await res.json();
    if (!res.ok) failed++;
    console.log(res.ok ? "✓" : "✗", t.name, t.language, res.ok ? r.status : (r.error?.error_user_msg ?? r.error?.message));
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

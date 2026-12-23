import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { WHATSAPP_REMINDERS } from "@/lib/notifications/channels";
import { isMetaSignatureValid, parseWebhook } from "@/lib/notifications/whatsapp";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Avisos de Meta: si un mensaje llegó o falló, y los clientes que responden STOP.
 * Apagado (404) mientras NEXT_PUBLIC_WHATSAPP_REMINDERS no esté en «on».
 */
export const dynamic = "force-dynamic";

/** Meta comprueba la dirección una vez, al configurarla. */
export async function GET(req: NextRequest) {
  const secret = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!WHATSAPP_REMINDERS || !secret) return new NextResponse(null, { status: 404 });
  const q = req.nextUrl.searchParams;
  const got = Buffer.from(q.get("hub.verify_token") ?? "");
  const want = Buffer.from(secret);
  const ok = q.get("hub.mode") === "subscribe" && got.length === want.length && timingSafeEqual(got, want);
  return ok
    ? new NextResponse(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } })
    : new NextResponse(null, { status: 403 });
}

export async function POST(req: NextRequest) {
  if (!WHATSAPP_REMINDERS || !process.env.WHATSAPP_APP_SECRET) return new NextResponse(null, { status: 404 });
  const raw = await req.text();
  if (!isMetaSignatureValid(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET)) {
    return new NextResponse(null, { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const events = parseWebhook(body, process.env.WHATSAPP_PHONE_NUMBER_ID);
  if (!events.statuses.length && !events.optOuts.length) return NextResponse.json({ ok: true });

  const supabase = createAdminClient();
  const deliver = async (s: (typeof events.statuses)[number]) => {
    const { data, error } = await supabase.rpc("whatsapp_delivery", { p_message_id: s.id, p_status: s.status, p_error: s.error ?? undefined });
    if (error) throw error;
    return data;
  };
  try {
    for (const from of events.optOuts) {
      const { error } = await supabase.rpc("whatsapp_opt_out", { p_phone: from });
      if (error) throw error;
    }
    for (const s of events.statuses) {
      if (!["delivered", "read", "failed"].includes(s.status)) continue;
      // El fallo puede llegar antes de que el worker haya guardado el id del mensaje: un segundo intento.
      if ((await deliver(s)) === "unknown" && s.status === "failed") {
        await new Promise((r) => setTimeout(r, 2000));
        await deliver(s);
      }
    }
  } catch {
    return NextResponse.json({ error: "retry" }, { status: 500 }); // Meta lo vuelve a enviar
  }
  return NextResponse.json({ ok: true });
}

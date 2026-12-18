import { NextResponse } from "next/server";
import { eventSchema } from "@/lib/analytics";

/**
 * Recibe los eventos de la landing (landing_viewed, cta_clicked…) y los deja en los logs del servidor
 * con un prefijo fijo para filtrarlos. No guarda IP ni datos personales.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 2000) return new NextResponse(null, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const parsed = eventSchema.safeParse(json);
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  console.info("[breeze-event]", JSON.stringify({ ...parsed.data, at: new Date().toISOString() }));
  return new NextResponse(null, { status: 204 });
}

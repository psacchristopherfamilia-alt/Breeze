import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { providersFromEnv } from "@/lib/notifications/providers";
import { withReplyEmails } from "@/lib/notifications/reply-to";
import type { JobPayload } from "@/lib/notifications/types";
import { drainNotifications } from "@/lib/notifications/worker";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Worker de confirmaciones y recordatorios. Lo llama pg_cron (vía pg_net) o el cron del hosting
 * cada minuto con:  Authorization: Bearer <CRON_SECRET>
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(req: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "cron_not_configured" }, { status: 503 });
  if (!isCronAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let supabase: ReturnType<typeof createAdminClient>;
  try {
    supabase = createAdminClient();
  } catch {
    return NextResponse.json({ error: "supabase_admin_not_configured" }, { status: 503 });
  }
  const summary = await drainNotifications({
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin,
    providers: providersFromEnv(),
    async claim(limit) {
      const { data, error } = await supabase.rpc("claim_notification_jobs", { p_limit: limit });
      if (error) throw error;
      return withReplyEmails((data ?? []) as unknown as JobPayload[], (slugs) => supabase.from("salons").select("slug, reply_email").in("slug", slugs));
    },
    async complete(jobId, r) {
      const { error } = await supabase.rpc("complete_notification_job", {
        p_job_id: jobId,
        p_ok: r.ok,
        p_channel: r.channel,
        p_provider: r.provider,
        p_provider_message_id: r.providerMessageId,
        p_error: r.error,
      });
      if (error) throw error;
    },
    async postpone(jobId, minutes, reason) {
      const { error } = await supabase.rpc("postpone_notification_job", { p_job_id: jobId, p_minutes: minutes, p_error: reason });
      if (error) throw error;
    },
  });
  return NextResponse.json(summary);
}

export const GET = handle; // Vercel Cron usa GET
export const POST = handle; // pg_net / otros usan POST

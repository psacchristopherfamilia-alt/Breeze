import { renderMessage } from "./templates";
import { ProviderBusyError, type Channel, type JobPayload, type ProviderSet } from "./types";

/**
 * Orden de canales para un mensaje: el preferido primero; luego WhatsApp → SMS → correo.
 * WhatsApp solo si el cliente lo aceptó y el plan del salón lo incluye (whatsapp_allowed). Solo canales con proveedor configurado y destino.
 */
export function channelOrder(job: JobPayload, providers: ProviderSet): { channel: Channel; to: string }[] {
  const c = job.customer;
  const dest: Record<Channel, string | null> = {
    whatsapp: c.whatsapp_opt_in && job.whatsapp_allowed === true ? c.phone : null,
    sms: c.phone,
    email: c.email,
  };
  const order: Channel[] = [job.channel, "whatsapp", "sms", "email"];
  const seen = new Set<Channel>();
  const out: { channel: Channel; to: string }[] = [];
  for (const ch of order) {
    if (seen.has(ch)) continue;
    seen.add(ch);
    const to = dest[ch];
    if (to && providers[ch]) out.push({ channel: ch, to });
  }
  return out;
}

export interface WorkerDeps {
  claim(limit: number): Promise<JobPayload[]>;
  complete(
    jobId: string,
    r: { ok: boolean; channel?: Channel; provider?: string; providerMessageId?: string; error?: string },
  ): Promise<void>;
  /** Devuelve el mensaje a la cola para más tarde sin gastarle un intento (cupo del proveedor agotado). */
  postpone?(jobId: string, minutes: number, error: string): Promise<void>;
  providers: ProviderSet;
  appUrl: string;
  /** Mensajes por segundo como máximo (Resend admite 10 por equipo). */
  perSecond?: number;
  sleep?(ms: number): Promise<void>;
  now?(): number;
}

export interface BatchSummary {
  claimed: number;
  sent: number;
  failed: number;
  postponed: number;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Veces que se vuelve a probar un envío frenado por ir demasiado rápido. */
const MAX_THROTTLE_RETRIES = 3;
/** Espera cuando se agotó el cupo diario o mensual del proveedor. */
export const QUOTA_POSTPONE_MIN = 60;
/** Espera cuando el proveedor sigue frenando por velocidad después de varios intentos. */
export const RATE_POSTPONE_MIN = 2;

/** Procesa un lote: reclama, redacta, envía (con caída al siguiente canal) y cierra cada trabajo. */
export async function runNotificationBatch(deps: WorkerDeps, limit = 25): Promise<BatchSummary> {
  const sleep = deps.sleep ?? realSleep;
  const gap = Math.ceil(1000 / (deps.perSecond ?? 8));
  const jobs = await deps.claim(limit);
  const summary: BatchSummary = { claimed: jobs.length, sent: 0, failed: 0, postponed: 0 };

  // Los envíos salen de uno en uno, separados por `gap`, pero sin esperar la respuesta del anterior.
  let turn: Promise<void> = Promise.resolve();
  let first = true;
  const nextTurn = () => {
    const wait = first ? 0 : gap;
    first = false;
    turn = turn.then(() => (wait ? sleep(wait) : undefined));
    return turn;
  };

  const one = async (job: JobPayload) => {
    const errors: string[] = [];
    let postponeMin = 0;
    for (const { channel, to } of channelOrder(job, deps.providers)) {
      const provider = deps.providers[channel]!;
      let sent: { id: string } | null = null;
      try {
        const message = renderMessage(job, deps.appUrl);
        for (let tries = 0; !sent; tries++) {
          await nextTurn();
          try {
            sent = await provider.send(to, message);
          } catch (e) {
            if (!(e instanceof ProviderBusyError) || e.reason !== "rate" || tries >= MAX_THROTTLE_RETRIES) throw e;
            await sleep(e.retryAfterMs);
          }
        }
      } catch (e) {
        if (e instanceof ProviderBusyError) postponeMin = e.reason === "quota" ? QUOTA_POSTPONE_MIN : RATE_POSTPONE_MIN;
        errors.push(`${channel}: ${(e as Error).message}`);
        continue;
      }
      await deps.complete(job.job_id, { ok: true, channel, provider: provider.name, providerMessageId: sent.id });
      summary.sent++;
      return;
    }
    const error = errors.join(" | ") || "no_channel_available";
    if (postponeMin && deps.postpone) {
      await deps.postpone(job.job_id, postponeMin, error);
      summary.postponed++;
      return;
    }
    await deps.complete(job.job_id, { ok: false, error });
    summary.failed++;
  };

  // Si cerrar un mensaje falla (base de datos), los demás del lote se terminan igual y el error sale al final.
  const results = await Promise.allSettled(jobs.map(one));
  const broken = results.find((r) => r.status === "rejected");
  if (broken) throw (broken as PromiseRejectedResult).reason;
  return summary;
}

/**
 * Vacía la cola: un lote tras otro hasta que no quede nada o se acabe el tiempo.
 * El presupuesto deja margen para terminar el último lote antes de los 30 s que espera quien llama.
 */
export async function drainNotifications(deps: WorkerDeps, { budgetMs = 20_000, batch = 25 } = {}): Promise<BatchSummary> {
  const now = deps.now ?? Date.now;
  const start = now();
  const total: BatchSummary = { claimed: 0, sent: 0, failed: 0, postponed: 0 };
  do {
    const r = await runNotificationBatch(deps, batch);
    total.claimed += r.claimed;
    total.sent += r.sent;
    total.failed += r.failed;
    total.postponed += r.postponed;
    // Un lote más corto NO significa cola vacía: los recordatorios de citas ya pasadas se descartan al reclamar.
    if (r.claimed === 0 || r.postponed > 0) break;
  } while (now() - start < budgetMs);
  return total;
}

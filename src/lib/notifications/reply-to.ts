import type { JobPayload } from "./types";

type Lookup = (slugs: string[]) => PromiseLike<{ data: { slug: string; reply_email: string | null }[] | null; error: unknown }>;

/**
 * Añade a cada mensaje el correo del salón al que deben llegar las respuestas.
 * Si la consulta falla, los mensajes salen igual, sin dirección de respuesta: un recordatorio nunca se pierde por esto.
 */
export async function withReplyEmails(jobs: JobPayload[], lookup: Lookup): Promise<JobPayload[]> {
  const slugs = [...new Set(jobs.map((j) => j.salon.slug))];
  if (!slugs.length) return jobs;
  try {
    const { data, error } = await lookup(slugs);
    if (error || !data) return jobs;
    const bySlug = new Map(data.map((s) => [s.slug, s.reply_email]));
    return jobs.map((j) => ({ ...j, salon: { ...j.salon, reply_email: bySlug.get(j.salon.slug) ?? null } }));
  } catch {
    return jobs;
  }
}

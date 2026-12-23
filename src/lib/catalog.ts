import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * ¿Hay al menos un salón visible en el catálogo? (la RLS ya descarta los no publicados y los suspendidos).
 * `null` = no se pudo saber (fallo de red o de la base): quien llama no debe afirmar que está vacío.
 */
export async function hasPublishedSalons(): Promise<boolean | null> {
  if (!isSupabaseConfigured()) return true;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("salons").select("id").eq("is_published", true).limit(1);
    return error ? null : (data?.length ?? 0) > 0;
  } catch {
    return null;
  }
}

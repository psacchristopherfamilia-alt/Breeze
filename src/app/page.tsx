import { redirect } from "next/navigation";
import { Hub } from "@/components/Hub";
import { hasPublishedSalons } from "@/lib/catalog";
import { homePath } from "@/lib/home";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Con Supabase conectado, la portada es la app del cliente (/explore) en cuanto haya un salón publicado;
 * mientras no haya ninguno, la página de venta (/negocios). El cambio es automático, por eso la redirección
 * es temporal (307): una permanente se queda guardada en el navegador del visitante.
 * Sin Supabase (prototipo) se muestra el hub con las tres partes y datos falsos.
 */
export const dynamic = "force-dynamic";

export default async function Home() {
  if (isSupabaseConfigured()) redirect(homePath(await hasPublishedSalons()));
  return <Hub />;
}

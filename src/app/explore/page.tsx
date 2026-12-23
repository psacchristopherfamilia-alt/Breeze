import type { Metadata } from "next";
import { ExploreView, type ExploreSalon } from "@/components/explore/ExploreView";
import { coverFor } from "@/lib/booking/types";
import { colorOf } from "@/lib/colors";
import { mediaUrl } from "@/lib/media";
import { showRating } from "@/lib/reviews";
import { type BusinessType, type Zone } from "@/lib/mock/data";
import { mockSalons } from "@/lib/mock/explore";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { canonical } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Book salons, barbershops and spas in Turks and Caicos",
  alternates: canonical("/explore"),
};

/** Búsqueda de salones por nombre, servicio, tipo y zona. */
export default async function ExplorePage() {
  if (!isSupabaseConfigured()) return <ExploreView salons={mockSalons()} />;
  const salons = await liveSalons();
  // Si la consulta falló no se afirma que no hay salones: sale el buscador normal, vacío.
  return <ExploreView salons={salons ?? []} noneYet={salons?.length === 0} />;
}

async function liveSalons(): Promise<ExploreSalon[] | null> {
  const supabase = await createClient();
  // RLS: solo salones publicados y columnas públicas.
  const [{ data: salons, error }, { data: pros }, { data: services }] = await Promise.all([
    supabase.from("salons").select("id, slug, name, business_types, zone, cover_path, rating_avg, rating_count").eq("is_published", true).order("name"),
    supabase.from("professionals").select("id, salon_id, public_name, color_hex, sort_order").eq("is_active", true).order("sort_order"),
    supabase.from("services").select("salon_id, name_en, name_es, price_cents").eq("is_active", true),
  ]);
  if (error) return null;
  return (salons ?? []).map((s) => {
    const svc = (services ?? []).filter((v) => v.salon_id === s.id);
    return {
      id: s.id,
      slug: s.slug,
      name: s.name,
      businessTypes: s.business_types as BusinessType[],
      zone: s.zone as Zone,
      cover: coverFor(s.id),
      ...(showRating(s.rating_count) ? { rating: Number(s.rating_avg), reviews: s.rating_count } : {}),
      coverUrl: mediaUrl(s.cover_path),
      pros: (pros ?? [])
        .filter((p) => p.salon_id === s.id)
        .map((p) => {
          const [first, ...rest] = (p.public_name ?? "").split(" ");
          return { id: p.id, firstName: first, lastName: rest.join(" "), colorHex: p.color_hex };
        }),
      fromCents: svc.length ? Math.min(...svc.map((v) => v.price_cents)) : null,
      searchText: [s.name, ...svc.flatMap((v) => [v.name_en, v.name_es])].join(" "),
    };
  });
}

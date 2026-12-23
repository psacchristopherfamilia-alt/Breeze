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

interface CatalogRow {
  id: string;
  slug: string;
  name: string;
  business_types: BusinessType[];
  zone: Zone;
  cover_path: string | null;
  rating_avg: number | null;
  rating_count: number;
  from_cents: number | null;
  service_names: string;
  pros: { id: string; public_name: string | null; color_hex: string }[];
}

async function liveSalons(): Promise<ExploreSalon[] | null> {
  const supabase = await createClient();
  // La base arma el catálogo completo en una sola respuesta: solo salones publicados y columnas públicas.
  const { data, error } = await supabase.rpc("explore_salons");
  if (error) return null;
  return ((data ?? []) as unknown as CatalogRow[]).map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    businessTypes: s.business_types,
    zone: s.zone,
    cover: coverFor(s.id),
    ...(showRating(s.rating_count) ? { rating: Number(s.rating_avg), reviews: s.rating_count } : {}),
    coverUrl: mediaUrl(s.cover_path),
    pros: s.pros.map((p) => {
      const [first, ...rest] = (p.public_name ?? "").split(" ");
      return { id: p.id, firstName: first, lastName: rest.join(" "), colorHex: p.color_hex };
    }),
    fromCents: s.from_cents,
    searchText: `${s.name} ${s.service_names}`,
  }));
}

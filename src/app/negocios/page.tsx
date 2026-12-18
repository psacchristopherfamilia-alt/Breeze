import type { Metadata } from "next";
import { BusinessLanding } from "@/components/negocios/BusinessLanding";
import { plansFromRows, FALLBACK_PLANS } from "@/lib/plans";
import { canonical } from "@/lib/seo";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import en from "@/i18n/messages/en.json";

export const metadata: Metadata = {
  title: { absolute: en.bizLanding.meta.title },
  description: en.bizLanding.meta.description,
  alternates: canonical("/negocios"),
  openGraph: { title: en.bizLanding.meta.title, description: en.bizLanding.meta.description, url: "/negocios" },
};

/** Landing de venta para dueños de barberías, salones y spas. El acceso al panel sigue en la barra y el pie. */
export default async function NegociosPage() {
  let plans = FALLBACK_PLANS;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("plans")
      .select("code, name, min_pros, max_pros, monthly_price_cents, annual_price_cents, extra_branch_price_cents, message_quota, features")
      .eq("is_active", true)
      .order("sort_order");
    plans = plansFromRows(data);
  }

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Breeze",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description: en.bizLanding.meta.description,
    offers: plans.map((p) => ({ "@type": "Offer", name: p.name, price: (p.monthlyCents / 100).toFixed(2), priceCurrency: "USD" })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <BusinessLanding plans={plans} />
    </>
  );
}

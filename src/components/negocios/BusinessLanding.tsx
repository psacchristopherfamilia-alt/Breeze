"use client";
import { ArrowRight, CalendarCheck, CalendarClock, Check, Languages, LayoutGrid, MessageCircle, MonitorPlay, PhoneCall, ShieldCheck, Store, Wallet } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { LegalLinks } from "@/components/legal/LegalConsent";
import { useAppLocale } from "@/components/Providers";
import { LocaleSwitcher } from "@/components/ui/LocaleSwitcher";
import { Logo } from "@/components/ui/Logo";
import { track } from "@/lib/analytics";
import type { PublicPlan } from "@/lib/plans";
import { CommissionCompare } from "./CommissionCompare";
import { NoShowCalculator } from "./NoShowCalculator";
import { PricingCards } from "./PricingCards";

const WHATSAPP = "16493446098";
const SIGNUP = "/signup/salon";

const FEATURES = [
  { key: "agenda", Icon: LayoutGrid },
  { key: "online", Icon: CalendarCheck },
  { key: "reminders", Icon: CalendarClock },
  { key: "phone", Icon: PhoneCall },
  { key: "live", Icon: MonitorPlay },
  { key: "branches", Icon: Store },
] as const;

const TRUST = [
  { key: "languages", Icon: Languages },
  { key: "commission", Icon: Check },
  { key: "payment", Icon: Wallet },
  { key: "data", Icon: ShieldCheck },
] as const;

const FAQ = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8"] as const;

function Eyebrow({ children, invert = false }: { children: React.ReactNode; invert?: boolean }) {
  return <p className={`text-xs font-bold uppercase tracking-[0.14em] ${invert ? "text-glow" : "text-lagoon"}`}>{children}</p>;
}

/** Landing de venta de Breeze para dueños de barberías, salones y spas (comprador: quien paga el plan). */
export function BusinessLanding({ plans }: { plans: PublicPlan[] }) {
  const t = useTranslations("bizLanding");
  const { locale } = useAppLocale();
  const wa = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(t("waText"))}`;
  const img = (name: "agenda" | "live" | "salon") => `/negocios/${name}-${locale}.webp`;

  useEffect(() => {
    track("landing_viewed", locale);
    // Solo una vez por carga de página, aunque luego cambie el idioma.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cta = (where: string) => () => track("cta_clicked", locale, { cta: where });
  const waClick = (where: string) => () => track("whatsapp_clicked", locale, { cta: where });

  return (
    <div className="min-h-dvh bg-foam text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-2 focus:font-bold">
        {t("skip")}
      </a>

      <header className="sticky top-0 z-40 border-b border-breeze-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3">
          <Logo href="/negocios" />
          <nav aria-label={t("nav.menu")} className="ml-6 hidden gap-5 text-sm font-semibold text-ink/75 md:flex">
            <a href="#how" className="hover:text-ink">{t("nav.how")}</a>
            <a href="#calculator" className="hover:text-ink">{t("nav.calculator")}</a>
            <a href="#pricing" className="hover:text-ink">{t("nav.pricing")}</a>
            <a href="#faq" className="hover:text-ink">{t("nav.faq")}</a>
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <LocaleSwitcher />
            <Link href="/login?for=negocios&next=/dashboard" className="hidden text-sm font-bold text-ink/80 hover:text-ink sm:inline">
              {t("nav.signIn")}
            </Link>
            <Link href={SIGNUP} onClick={cta("nav_trial")} className="rounded-xl bg-lagoon px-3.5 py-2 text-sm font-bold text-white hover:bg-breeze-800">
              {t("nav.trial")}
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero: resultado concreto + interfaz real del producto */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-10 lg:grid-cols-[1fr_1.15fr] lg:pt-16">
          <div>
            <Eyebrow>{t("hero.eyebrow")}</Eyebrow>
            <h1 className="mt-3 text-4xl font-extrabold leading-[1.05] tracking-tight text-balance sm:text-5xl">{t("hero.title")}</h1>
            <p className="mt-5 max-w-xl text-lg text-ink/75">{t("hero.subtitle")}</p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href={SIGNUP} onClick={cta("hero_trial")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-lagoon px-5 font-bold text-white hover:bg-breeze-800">
                {t("hero.trial")} <ArrowRight className="size-4" />
              </Link>
              <a href={wa} target="_blank" rel="noopener noreferrer" onClick={waClick("hero")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 font-bold text-ink ring-1 ring-breeze-200 hover:ring-lagoon">
                <MessageCircle className="size-4 text-lagoon" /> {t("hero.whatsapp")}
              </a>
            </div>
            <p className="mt-4 text-sm text-ink/65">{t("hero.note")}</p>
            <Link href="/demo" onClick={() => track("demo_started", locale, { demo: "hero_link" })} className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-lagoon underline-offset-2 hover:underline">
              {t("hero.demo")} <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <div className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-breeze-900/10 ring-1 ring-breeze-100">
            <Image src={img("agenda")} alt={t("hero.imageAlt")} width={1600} height={1013} priority sizes="(min-width: 1024px) 620px, 100vw" className="h-auto w-full" />
          </div>
        </section>

        {/* Franja de confianza: solo hechos */}
        <section aria-label={t("trust.label")} className="border-y border-breeze-100 bg-white">
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-3 px-5 py-5 text-sm font-semibold text-ink/80 md:grid-cols-4">
            {TRUST.map(({ key, Icon }) => (
              <li key={key} className="flex items-center gap-2">
                <Icon className="size-4 shrink-0 text-lagoon" /> {t(`trust.${key}`)}
              </li>
            ))}
          </ul>
        </section>

        {/* Problema */}
        <section className="mx-auto max-w-6xl px-5 py-16">
          <Eyebrow>{t("problem.eyebrow")}</Eyebrow>
          <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight text-balance">{t("problem.title")}</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {(["p1", "p2", "p3"] as const).map((k) => (
              <article key={k} className="rounded-3xl bg-white p-6 ring-1 ring-breeze-100">
                <h3 className="text-lg font-extrabold">{t(`problem.${k}.title`)}</h3>
                <p className="mt-2 text-ink/75">{t(`problem.${k}.body`)}</p>
              </article>
            ))}
          </div>
          <p className="mt-6 max-w-3xl border-l-4 border-glow pl-4 text-ink/80">{t("problem.context")}</p>
        </section>

        {/* Cómo funciona: 3 pasos, cada uno con su pieza de la interfaz */}
        <section id="how" className="scroll-mt-20 bg-white py-16">
          <div className="mx-auto max-w-6xl px-5">
            <Eyebrow>{t("how.eyebrow")}</Eyebrow>
            <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight text-balance">{t("how.title")}</h2>
            <ol className="mt-10 grid gap-8 lg:grid-cols-3">
              {(
                [
                  ["s1", "agenda", 1600, 1013, "object-left-top"],
                  ["s2", "salon", 780, 1560, "object-top"],
                  ["s3", "live", 1600, 900, "object-left-top"],
                ] as const
              ).map(([k, name, w, h, pos], i) => (
                <li key={k} className="flex flex-col">
                  <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-foam ring-1 ring-breeze-100">
                    <Image src={img(name)} alt={t(`how.${k}.alt`)} width={w} height={h} sizes="(min-width: 1024px) 360px, 100vw" className={`h-full w-full object-cover ${pos}`} />
                  </div>
                  <p className="mt-5 text-sm font-extrabold text-lagoon">{i + 1}</p>
                  <h3 className="text-xl font-extrabold">{t(`how.${k}.title`)}</h3>
                  <p className="mt-2 text-ink/75">{t(`how.${k}.body`)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Funciones (máx. 6) */}
        <section className="mx-auto max-w-6xl px-5 py-16">
          <Eyebrow>{t("features.eyebrow")}</Eyebrow>
          <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight text-balance">{t("features.title")}</h2>
          <div className="mt-8 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ key, Icon }) => (
              <div key={key} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-breeze-50 text-lagoon ring-1 ring-breeze-100">
                  <Icon className="size-5" />
                </span>
                <div>
                  <h3 className="font-extrabold">{t(`features.${key}.title`)}</h3>
                  <p className="mt-1 text-sm text-ink/75">{t(`features.${key}.body`)}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Calculadora: el visitante prueba con sus números */}
        <section id="calculator" className="scroll-mt-20 bg-sand/60 py-16">
          <div className="mx-auto max-w-6xl px-5">
            <Eyebrow>{t("calc.eyebrow")}</Eyebrow>
            <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight text-balance">{t("calc.title")}</h2>
            <p className="mt-3 max-w-2xl text-ink/75">{t("calc.subtitle")}</p>
            <div className="mt-8">
              <NoShowCalculator plans={plans} />
            </div>
          </div>
        </section>

        {/* Comisión: directorio que cobra por cliente nuevo frente a precio fijo */}
        <section id="commission" className="mx-auto max-w-6xl scroll-mt-20 px-5 pt-16">
          <Eyebrow>{t("commission.eyebrow")}</Eyebrow>
          <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight text-balance">{t("commission.title")}</h2>
          <p className="mt-3 max-w-2xl text-ink/75">{t("commission.subtitle")}</p>
          <div className="mt-8">
            <CommissionCompare />
          </div>
        </section>

        {/* Prueba social: solo lo real */}
        <section className="mx-auto max-w-3xl px-5 py-16 text-center">
          <Eyebrow>{t("proof.eyebrow")}</Eyebrow>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-balance">{t("proof.title")}</h2>
          <p className="mt-3 text-ink/75">{t("proof.body")}</p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/demo" onClick={() => track("demo_started", locale, { demo: "proof_link" })} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 font-bold ring-1 ring-breeze-200 hover:ring-lagoon">
              {t("hero.demo")}
            </Link>
          </div>
        </section>

        {/* Precios: salen de la tabla `plans` */}
        <section id="pricing" className="scroll-mt-20 bg-marine py-16 text-white">
          <div className="mx-auto max-w-6xl px-5">
            <Eyebrow invert>{t("pricing.eyebrow")}</Eyebrow>
            <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight text-balance">{t("pricing.title")}</h2>
            <PricingCards plans={plans} nested onCta={(plan) => track("cta_clicked", locale, { cta: "pricing_trial", plan })} />
          </div>
        </section>

        {/* Preguntas frecuentes */}
        <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-16">
          <Eyebrow>{t("faq.eyebrow")}</Eyebrow>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-balance">{t("faq.title")}</h2>
          <div className="mt-8 divide-y divide-breeze-100 rounded-3xl bg-white ring-1 ring-breeze-100">
            {FAQ.map((k) => (
              <details key={k} className="group p-5">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-bold">
                  {t(`faq.${k}.q`)}
                  <span aria-hidden className="text-xl text-lagoon transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-ink/75">{t(`faq.${k}.a`)}</p>
              </details>
            ))}
          </div>
        </section>

        {/* CTA final */}
        <section className="px-5 pb-16">
          <div className="mx-auto max-w-6xl rounded-3xl bg-lagoon px-6 py-12 text-center text-white sm:px-12">
            <h2 className="text-3xl font-extrabold tracking-tight text-balance">{t("final.title")}</h2>
            <p className="mx-auto mt-3 max-w-xl text-white">{t("final.body")}</p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href={SIGNUP} onClick={cta("final_trial")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 font-bold text-lagoon hover:bg-foam">
                {t("final.trial")} <ArrowRight className="size-4" />
              </Link>
              <a href={wa} target="_blank" rel="noopener noreferrer" onClick={waClick("final")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 font-bold text-white ring-1 ring-white/60 hover:bg-white/10">
                <MessageCircle className="size-4" /> {t("final.whatsapp")}
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-breeze-100 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-ink/75 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <p>
              {t("footer.clients")}{" "}
              <Link href="/explore" className="font-bold text-lagoon hover:underline">{t("footer.clientsLink")} →</Link>
            </p>
            <p><Link href="/negocios/equipo" className="hover:text-ink hover:underline">{t("footer.team")}</Link></p>
            <p><Link href="/login?for=negocios&next=/dashboard" className="hover:text-ink hover:underline">{t("footer.signIn")}</Link></p>
          </div>
          <div className="space-y-2 md:text-right">
            <LegalLinks className="md:justify-end" />
            <p>
              <a href="https://www.saasifytci.com" className="font-semibold hover:text-ink hover:underline">{t("footer.product")}</a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

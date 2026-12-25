import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";
import { ConfirmForm } from "./ConfirmForm";

/** El enlace del correo trae el token en la dirección: que el navegador no la pase a ningún otro sitio. */
export const metadata: Metadata = { robots: NOINDEX, referrer: "no-referrer" };

export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[]; next?: string | string[] }> }) {
  const { token, next } = await searchParams;
  return <ConfirmForm token={typeof token === "string" ? token : ""} next={typeof next === "string" ? next : ""} />;
}

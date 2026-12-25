import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";
import { ResetForm } from "./ResetForm";

/** El enlace del correo trae el token en la dirección: que el navegador no la pase a ningún otro sitio. */
export const metadata: Metadata = { robots: NOINDEX, referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ResetForm token={typeof token === "string" ? token : ""} />;
}

import Link from "next/link";

/** Tarjeta de aviso con un solo botón (enlace gastado, contraseña cambiada…). */
export function Notice({ icon, title, body, href, action }: { icon: React.ReactNode; title: string; body: string; href: string; action: string }) {
  return (
    <section role="status" className="rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-breeze-100 animate-fade-up">
      {icon}
      <h1 className="mt-4 text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 text-ink/70">{body}</p>
      <Link href={href} className="mt-6 inline-flex w-full items-center justify-center rounded-2xl bg-lagoon px-5 py-3 font-bold text-white shadow transition hover:bg-breeze-800">{action}</Link>
    </section>
  );
}

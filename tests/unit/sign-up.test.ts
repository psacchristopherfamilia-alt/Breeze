import { describe, expect, it, vi } from "vitest";
import { confirmEmail, createAccount, existingEmail, MAX_SIGNUPS_PER_HOUR, resendConfirmation, type NewAccount } from "@/lib/auth/sign-up";

const NOW = Date.parse("2026-12-25T20:00:00Z");
const SALON: NewAccount = {
  email: "ana@salon.tc", password: "caribe-2027", locale: "es", next: "/dashboard?welcome=1",
  data: { full_name: "Ana Pérez", phone: "+16495551234", pending_salon: { orgName: "Coral" } },
};

function setup({ user, recent = 0, linkError, sendFails }: { user?: { confirmed?: boolean; mail?: object; meta?: object }; recent?: number; linkError?: object; sendFails?: boolean } = {}) {
  const generateLink = vi.fn(async (_p: object) => (linkError ? { data: { properties: null, user: null }, error: linkError } : { data: { properties: { hashed_token: "abc" }, user: { id: "u1" } }, error: null }));
  const updateUserById = vi.fn(async (_id: string, _a: Record<string, unknown>) => ({ data: {}, error: null }));
  const profileUpdate = vi.fn((_v: object) => ({ eq: async () => ({ error: null }) }));
  const admin = {
    from: () => ({
      select: (_c: string, o?: { head?: boolean }) =>
        o?.head
          ? { not: () => ({ gte: async () => ({ count: recent, error: null }) }) }
          : { eq: () => ({ maybeSingle: async () => ({ data: user ? { id: "u1", locale: "es" } : null, error: null }) }) },
      update: profileUpdate,
    }),
    auth: { admin: { generateLink, updateUserById, getUserById: async () => ({ data: { user: { id: "u1", email_confirmed_at: user?.confirmed ? "2026-11-01" : undefined, app_metadata: { signup_mail: user?.mail }, user_metadata: user?.meta ?? {} } }, error: null }) } },
  };
  const send = vi.fn(async (_to: string, _m: { subject: string; text: string }) => {
    if (sendFails) throw new Error("resend 500");
    return { id: "1" };
  });
  const deps = { admin: admin as never, email: { name: "x", channel: "email" as const, send: send as never }, origin: "https://breeze.test", now: NOW };
  return { deps, send, generateLink, updateUserById, profileUpdate };
}

describe("registro con correo propio", () => {
  it("crea la cuenta con los datos del salón y manda el enlace", async () => {
    const s = setup();
    expect(await createAccount(s.deps, SALON)).toBe("created");
    expect(s.generateLink).toHaveBeenCalledWith({ type: "signup", email: SALON.email, password: SALON.password, options: { data: SALON.data } });
    expect(s.send.mock.calls[0][1].text).toContain("https://breeze.test/confirm-email?token=abc&next=%2Fdashboard%3Fwelcome%3D1");
  });

  it("si ya tiene cuenta confirmada no cambia nada de ella: solo se le avisa por correo", async () => {
    const s = setup({ user: { confirmed: true } });
    expect(await createAccount(s.deps, SALON)).toBe("existing");
    expect(s.generateLink).not.toHaveBeenCalled();
    expect(s.profileUpdate).not.toHaveBeenCalled();
    expect(s.updateUserById.mock.calls.every(([, a]) => Object.keys(a).join() === "app_metadata")).toBe(true);
    expect(s.send.mock.calls[0][1].subject).toBe("Ya tienes una cuenta de Breeze");
  });

  it("si nunca confirmó, vale la contraseña y los datos del último intento", async () => {
    const s = setup({ user: {} });
    expect(await createAccount(s.deps, SALON)).toBe("resent");
    expect(s.updateUserById.mock.calls[0]).toEqual(["u1", { password: SALON.password, user_metadata: SALON.data }]);
  });

  it("repetir enseguida no manda otro correo ni cambia la contraseña pendiente", async () => {
    const s = setup({ user: { mail: { day: "2026-12-25", count: 1, last: NOW - 30_000 } } });
    expect(await createAccount(s.deps, SALON)).toBe("too_soon");
    expect(s.updateUserById).not.toHaveBeenCalled();
    expect(s.send).not.toHaveBeenCalled();
  });

  it("frena una avalancha de registros", async () => {
    const s = setup({ recent: MAX_SIGNUPS_PER_HOUR });
    await expect(createAccount(s.deps, SALON)).rejects.toMatchObject({ code: "over_request_rate_limit" });
    expect(s.generateLink).not.toHaveBeenCalled();
  });

  it("pasa el código de Supabase y, si el correo falla, no cuenta el envío (puede reintentar)", async () => {
    await expect(createAccount(setup({ linkError: { code: "weak_password", message: "x" } }).deps, SALON)).rejects.toMatchObject({ code: "weak_password" });
    const s = setup({ sendFails: true });
    await expect(createAccount(s.deps, SALON)).rejects.toThrow("resend 500");
    expect(s.updateUserById).not.toHaveBeenCalled();
  });

  it("al entrar sin confirmar manda otro enlace al sitio correcto, y nunca a una cuenta confirmada", async () => {
    const s = setup({ user: { meta: { pending_salon: {} } } });
    expect(await resendConfirmation(s.deps, SALON.email, "x", "/me")).toBe("resent");
    expect(s.send.mock.calls[0][1].text).toContain("next=%2Fdashboard");
    expect(await resendConfirmation(setup({ user: { confirmed: true } }).deps, SALON.email, "x", null)).toBe("skipped");
  });

  it("los correos salen en los dos idiomas, firmados y con el enlace", () => {
    for (const make of [confirmEmail, existingEmail]) {
      for (const l of ["en", "es"] as const) {
        const m = make(l, "https://breeze.test/x?a=1&b=2");
        expect(m.text).toContain("https://breeze.test/x?a=1&b=2");
        expect(m.text.endsWith("— Breeze")).toBe(true);
        expect(m.html).toContain('href="https://breeze.test/x?a=1&amp;b=2"');
      }
      expect(make("en", "x").subject).not.toBe(make("es", "x").subject);
    }
  });
});

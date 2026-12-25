import { describe, expect, it, vi } from "vitest";
import { MAIL_COOLDOWN_MS, MAIL_MAX_PER_DAY } from "@/lib/auth/account-mail";
import { resetEmail, sendPasswordReset } from "@/lib/auth/password-reset";
import { newPasswordSchema } from "@/lib/validation/auth";

const NOW = Date.parse("2026-12-25T20:00:00Z");
const TOKEN = "a".repeat(56);

function setup({ exists = true, last, count, day = "2026-12-25" }: { exists?: boolean; last?: number; count?: number; day?: string } = {}) {
  const user = { id: "u1", app_metadata: count === undefined && !last ? {} : { password_reset: { day, count, last } } };
  const generateLink = vi.fn(async () => ({ data: { properties: { hashed_token: TOKEN } }, error: null }));
  const updateUserById = vi.fn(async () => ({ data: {}, error: null }));
  const admin = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: exists ? { id: "u1" } : null, error: null }) }) }) }),
    auth: { admin: { getUserById: async () => ({ data: { user }, error: null }), generateLink, updateUserById } },
  };
  const send = vi.fn(async (_to: string, _m: { html: string; text: string }) => ({ id: "1" }));
  const run = () =>
    sendPasswordReset({ admin: admin as never, email: { name: "x", channel: "email", send: send as never }, origin: "https://breeze.test", now: NOW }, "ana@salon.tc", "es");
  return { run, send, generateLink, updateUserById };
}

describe("recuperar contraseña", () => {
  it("manda el enlace a la cuenta y apunta el envío", async () => {
    const s = setup();
    expect(await s.run()).toBe("sent");
    expect(s.send.mock.calls[0][0]).toBe("ana@salon.tc");
    expect(s.send.mock.calls[0][1].text).toContain(`https://breeze.test/reset-password?token=${TOKEN}`);
    expect(s.updateUserById).toHaveBeenCalledWith("u1", { app_metadata: { password_reset: { day: "2026-12-25", count: 1, last: NOW } } });
  });

  it("si no hay cuenta no manda nada", async () => {
    const s = setup({ exists: false });
    expect(await s.run()).toBe("no_account");
    expect(s.send).not.toHaveBeenCalled();
    expect(s.generateLink).not.toHaveBeenCalled();
  });

  it("no repite dentro de la espera ni pasa del máximo diario, y el día siguiente vuelve a contar", async () => {
    const soon = setup({ last: NOW - MAIL_COOLDOWN_MS + 1000 });
    expect(await soon.run()).toBe("too_soon");
    const full = setup({ count: MAIL_MAX_PER_DAY });
    expect(await full.run()).toBe("too_soon");
    expect(full.generateLink).not.toHaveBeenCalled(); // el enlace anterior sigue sirviendo
    expect(await setup({ count: MAIL_MAX_PER_DAY, day: "2026-12-24" }).run()).toBe("sent");
  });

  it("el correo sale en los dos idiomas, firmado y con el enlace", () => {
    for (const l of ["en", "es"] as const) {
      const m = resetEmail(l, "https://breeze.test/reset-password?token=x");
      expect(m.text.endsWith("— Breeze")).toBe(true);
      expect(m.html).toContain('href="https://breeze.test/reset-password?token=x"');
    }
    expect(resetEmail("en", "x").subject).not.toBe(resetEmail("es", "x").subject);
  });

  it("la contraseña nueva cumple las reglas y se repite igual", () => {
    expect(newPasswordSchema.safeParse({ password: "caribe2026", confirm: "caribe2026" }).success).toBe(true);
    expect(newPasswordSchema.safeParse({ password: "caribe2026", confirm: "otra" }).error?.issues[0]).toMatchObject({ path: ["confirm"], message: "passwordsDiffer" });
    expect(newPasswordSchema.safeParse({ password: "corta", confirm: "corta" }).error?.issues[0].message).toBe("passwordTooShort");
  });
});

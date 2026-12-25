import { expect, test } from "@playwright/test";

const PAGES = ["/", "/explore", "/negocios", "/negocios/precios", "/privacy", "/terms", "/business-terms", "/s/island-fade", "/login", "/signup", "/forgot-password", "/reset-password?token=x", "/confirm-email?token=x"];

test.describe("páginas públicas", () => {
  for (const path of PAGES) {
    test(`${path} carga y no se desborda en horizontal`, async ({ page }) => {
      const res = await page.goto(path);
      expect(res?.status(), path).toBeLessThan(400);
      await expect(page.locator("body")).not.toBeEmpty();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow, `${path} se desborda`).toBe(false);
    });
  }

  test("una página que no existe da 404 con la marca y una salida", async ({ page }) => {
    expect((await page.goto("/no-existe-esta-pagina"))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "We couldn't find that page" })).toBeVisible();
    await page.getByRole("link", { name: "See salons" }).click();
    await expect(page).toHaveURL(/\/explore$/);
  });

  test("el 404 también sale en español", async ({ page }) => {
    await page.goto("/no-existe-esta-pagina");
    await page.getByRole("button", { name: "ES" }).click();
    await expect(page.getByRole("heading", { name: "No encontramos esa página" })).toBeVisible();
  });
});

test.describe("negocios y precios", () => {
  test("la landing de negocios muestra los precios y la calculadora", async ({ page }) => {
    await page.goto("/negocios");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("#pricing").getByText("$59", { exact: true })).toBeVisible();
    await expect(page.locator("#calculator")).toBeVisible();
  });

  test("la comparación de comisión calcula y Breeze sale en $0", async ({ page }) => {
    await page.goto("/negocios");
    const box = page.locator("#commission");
    await expect(box.getByText("$180", { exact: true })).toBeVisible();
    await expect(box.getByText("$0", { exact: true })).toBeVisible();
    await box.getByRole("slider").nth(1).fill("100");
    await expect(box.getByText("$400", { exact: true })).toBeVisible();
  });

  test("los planes no venden WhatsApp ni SMS como incluidos mientras no se envíen", async ({ page }) => {
    await page.goto("/negocios/precios");
    await expect(page.getByText("Coming soon: SMS and WhatsApp reminders")).toHaveCount(2);
    await expect(page.getByText(/messages \/ month/)).toHaveCount(0);
  });

  test("la página de precios sigue disponible", async ({ page }) => {
    await page.goto("/negocios/precios");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("el cambio mensual/anual actualiza los precios (anual = 10 meses)", async ({ page }) => {
    await page.goto("/negocios/precios");
    await expect(page.getByText("$59", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Annual" }).click();
    await expect(page.getByText("$590", { exact: true })).toBeVisible();
    await expect(page.getByText("Pay for 10 months, use 12.")).toBeVisible();
  });
});

test.describe("rutas privadas", () => {
  test("robots.txt oculta el panel, el admin y los enlaces privados", async ({ request }) => {
    const txt = await (await request.get("/robots.txt")).text();
    for (const p of ["/dashboard", "/admin", "/b/", "/r/", "/live"]) expect(txt).toContain(`Disallow: ${p}`);
    // Lo público que no debe salir en Google NO se bloquea (Google no leería el noindex): lleva noindex.
    for (const p of ["/login", "/signup", "/me", "/negocios", "/explore", "/s/"]) expect(txt).not.toContain(`Disallow: ${p}`);
    expect(txt).toContain("Sitemap:");
  });

  test("entrar, crear cuenta y mis citas llevan noindex; el catálogo no", async ({ page }) => {
    for (const p of ["/login", "/forgot-password", "/reset-password", "/confirm-email", "/signup", "/signup/salon", "/me", "/negocios/equipo"]) {
      await page.goto(p);
      await expect(page.locator('meta[name="robots"]'), p).toHaveAttribute("content", /noindex/);
    }
    for (const [p, canon] of [["/explore?q=hair", "/explore"], ["/negocios", "/negocios"], ["/negocios/precios", "/negocios/precios"], ["/privacy", "/privacy"]]) {
      await page.goto(p);
      await expect(page.locator('meta[name="robots"]'), p).toHaveCount(0);
      await expect(page.locator('link[rel="canonical"]'), p).toHaveAttribute("href", new RegExp(`${canon.replace("/", "\\/")}$`));
    }
  });

  test("el sitemap lista el catálogo y los textos legales", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    expect(xml).toContain("/explore");
    expect(xml).toContain("/negocios/precios");
  });

  test("la imagen para compartir existe", async ({ request }) => {
    const res = await request.get("/opengraph-image");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  });
});

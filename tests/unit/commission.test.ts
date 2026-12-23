import { describe, expect, it } from "vitest";
import { monthlyCommission } from "@/lib/commission";
import { homePath } from "@/lib/home";

describe("comisión de un directorio", () => {
  it("cobra el 20 % de la primera visita", () => {
    expect(monthlyCommission(20, 45)).toBe(180);
  });
  it("respeta el mínimo de US$6 por cliente", () => {
    expect(monthlyCommission(10, 20)).toBe(60);
    expect(monthlyCommission(10, 30)).toBe(60);
  });
  it("sin clientes nuevos no cuesta nada", () => {
    expect(monthlyCommission(0, 100)).toBe(0);
    expect(monthlyCommission(-3, 100)).toBe(0);
  });
});

describe("portada", () => {
  it("sin salones abre la página de venta; con salones, la app del cliente", () => {
    expect(homePath(false)).toBe("/negocios");
    expect(homePath(true)).toBe("/explore");
  });
  it("si no se pudo consultar, no supone que está vacío", () => {
    expect(homePath(null)).toBe("/explore");
  });
});

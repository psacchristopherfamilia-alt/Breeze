/**
 * Portada según el catálogo: con salones, la app del cliente; sin ninguno todavía, la página de venta
 * (un buscador vacío no le sirve a nadie). Ante la duda (`null`), la app del cliente, como siempre.
 */
export function homePath(hasSalons: boolean | null): "/explore" | "/negocios" {
  return hasSalons === false ? "/negocios" : "/explore";
}

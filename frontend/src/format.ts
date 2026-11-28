const moneda = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const formatoPrecio = (p: number | null) => (p === null ? null : `${moneda.format(p)} USD`);
export const miles = (n: number) => new Intl.NumberFormat("es-MX").format(n);
export const porcentaje = (x: number, dec = 1) => `${(x * 100).toFixed(dec)}%`;

/** Las imágenes de Amazon admiten tamaños distintos mediante el sufijo de la URL (._AC_UL320_.). */
export function imagenEn(url: string, ancho: number): string {
  return url.includes("._AC_.") ? url.replace("._AC_.", `._AC_UL${ancho}_.`) : url;
}
export const srcSet = (url: string, anchos: number[]) =>
  anchos.map((a) => `${imagenEn(url, a)} ${a}w`).join(", ");

export function recortar(texto: string, max = 60): string {
  if (texto.length <= max) return texto;
  const corte = texto.slice(0, max);
  return corte.slice(0, Math.max(corte.lastIndexOf(" "), max * 0.6)).replace(/[\s,;:\-–]+$/, "") + "…";
}

export function fechaCorta(iso: string): string {
  const d = new Date(iso.replace(" ", "T"));
  return new Intl.DateTimeFormat("es-MX", { month: "short", year: "numeric", timeZone: "UTC" })
    .format(d)
    .replace(".", "");
}

// "Servidor" estático: atiende en el navegador las mismas rutas /api/* que la API FastAPI, con las
// respuestas exportadas por scripts/exportar_pages.py. Así la interfaz (api.ts y las páginas) se
// publica en GitHub Pages sin ningún cambio.

import type { Perfil, PerfilDetalle, Recomendacion } from "../api";
import { catalogo, json, productoDetalle, tambienDe } from "./datos";
import { recomendarContenido, recomendarNavegacion } from "./motor";

type Precalculado = {
  resumen: { lambda: number };
  modelo: unknown;
  perfiles: { perfiles: Perfil[]; total: number };
  categorias: Record<string, unknown>;
  vitrina: Record<string, { items: unknown[]; total: number }>;
};
const precalculado = () => json<Precalculado>("precalculado.json");
const perfil = (pos: number) =>
  json<{ detalle: PerfilDetalle; recs: Record<string, Recomendacion> }>(`perfiles/${pos}.json`);

class NoEncontrado extends Error {}
class Invalido extends Error {}

async function buscar(p: URLSearchParams) {
  // Primera página sin búsqueda ni categoría: respuesta exacta ya exportada (no espera al catálogo).
  if (!p.get("q")?.trim() && !p.get("categoria") && !Number(p.get("pagina") ?? 0)) {
    const limite = Number(p.get("limite") ?? 24) | 0;
    const v = (await precalculado()).vitrina[p.get("tipo") || ""];
    if (v && limite >= 1 && limite <= v.items.length)
      return { items: v.items.slice(0, limite), total: v.total, pagina: 0, limite, hay_mas: limite < v.total };
  }
  const c = await catalogo();
  const texto = (p.get("q") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const frase = texto.join(" ");
  const tipo = p.get("tipo") || "";
  const categoria = p.get("categoria") || "";
  const pagina = Math.max(0, Number(p.get("pagina") ?? 0) | 0);
  const limite = Math.min(60, Math.max(1, Number(p.get("limite") ?? 24) | 0));
  const tipoCod = tipo ? c.indiceTipo(tipo) : null;
  if (tipo && tipoCod === -1) throw new Invalido(`Tipo de mascota desconocido: ${tipo}`);
  const catCod = categoria ? c.categorias.findIndex((x) => x.clave === categoria) : null;
  const empiezan: number[] = [];
  const resto: number[] = [];
  for (const i of c.orden_popular) {
    if (!c.conImagen[i]) continue;
    if (tipoCod !== null && c.tipoCod[i] !== tipoCod) continue;
    if (catCod !== null && c.categoria[i] !== catCod) continue;
    const t = c.titulosMin[i];
    if (texto.length && !texto.every((x) => t.includes(x))) continue;
    (frase && t.startsWith(frase) ? empiezan : resto).push(i);
  }
  const todos = frase ? empiezan.concat(resto) : resto;
  const inicio = pagina * limite;
  return {
    items: todos.slice(inicio, inicio + limite).map((i) => c.producto(i)),
    total: todos.length,
    pagina,
    limite,
    hay_mas: (pagina + 1) * limite < todos.length,
  };
}

async function indiceValido(texto: string) {
  const c = await catalogo();
  const i = Number(texto);
  if (!Number.isInteger(i) || i < 0 || i >= c.n) throw new NoEncontrado("Producto no encontrado");
  return i;
}

async function atender(metodo: string, url: URL, cuerpo: unknown): Promise<unknown> {
  const ruta = url.pathname.replace(/\/+$/, "");
  const p = url.searchParams;
  let m: RegExpMatchArray | null;
  if (metodo === "GET") {
    if (ruta === "/api/salud") return { estado: "ok", version_modelo: "5core_v1", modo: "estatico" };
    if (ruta === "/api/resumen") return (await precalculado()).resumen;
    if (ruta === "/api/modelo") return (await precalculado()).modelo;
    if (ruta === "/api/categorias") {
      const r = (await precalculado()).categorias[p.get("tipo") || ""];
      if (!r) throw new Invalido(`Tipo de mascota desconocido: ${p.get("tipo")}`);
      return r;
    }
    if (ruta === "/api/productos") return buscar(p);
    if ((m = ruta.match(/^\/api\/productos\/(-?\d+)$/))) return productoDetalle(await indiceValido(m[1]));
    if ((m = ruta.match(/^\/api\/productos\/(-?\d+)\/similares$/))) {
      const k = Math.min(20, Math.max(1, Number(p.get("k") ?? 8) | 0));
      return recomendarContenido([await indiceValido(m[1])], k, null, false);
    }
    if ((m = ruta.match(/^\/api\/productos\/(-?\d+)\/tambien$/))) {
      const i = await indiceValido(m[1]);
      const k = Math.min(30, Math.max(1, Number(p.get("k") ?? 12) | 0));
      const c = await catalogo();
      return { items: (await tambienDe(i)).slice(0, k).map((j) => c.producto(j)) };
    }
    if (ruta === "/api/perfiles") {
      const r = (await precalculado()).perfiles;
      const tipo = p.get("tipo");
      const lista = tipo ? r.perfiles.filter((x) => x.tipo === tipo) : r.perfiles;
      return { perfiles: lista, total: lista.length };
    }
    if ((m = ruta.match(/^\/api\/perfiles\/(\d+)$/))) return (await perfilExistente(Number(m[1]))).detalle;
  }
  if (metodo === "POST") {
    const b = (cuerpo ?? {}) as { pos?: number; indices?: number[]; k?: number; tipo?: string | null };
    const k = Math.min(20, Math.max(1, Number(b.k ?? 10) | 0));
    if (ruta === "/api/recomendaciones/perfil") {
      const datos = await perfilExistente(Number(b.pos));
      const exacta = datos.recs[`${b.tipo || ""}|${k}`];
      if (exacta) return exacta;
      const amplia = datos.recs[`${b.tipo || ""}|20`];
      if (!amplia) throw new Invalido(`Tipo de mascota desconocido: ${b.tipo}`);
      return { ...amplia, items: amplia.items.slice(0, k) };
    }
    if (ruta === "/api/recomendaciones/navegacion") {
      const c = await catalogo();
      const indices = [...new Set((b.indices ?? []).map(Number))];
      if (!indices.length || indices.length > 20) throw new Invalido("Se necesitan entre 1 y 20 productos vistos");
      if (indices.some((i) => !Number.isInteger(i) || i < 0 || i >= c.n))
        throw new Invalido("Alguno de los productos vistos no existe en el catálogo");
      return recomendarNavegacion(indices, k, (await precalculado()).resumen.lambda);
    }
    if (ruta === "/api/recomendaciones/nuevo") {
      const c = await catalogo();
      const indices = [...new Set((b.indices ?? []).map(Number))];
      if (indices.some((i) => !Number.isInteger(i) || i < 0 || i >= c.n))
        throw new Invalido("Alguno de los productos elegidos no existe en el catálogo");
      if (b.tipo && c.indiceTipo(b.tipo) === -1) throw new Invalido(`Tipo de mascota desconocido: ${b.tipo}`);
      return recomendarContenido(indices.slice(0, 40), k, b.tipo);
    }
  }
  throw new NoEncontrado("Ruta de API desconocida");
}

async function perfilExistente(pos: number) {
  const lista = (await precalculado()).perfiles.perfiles;
  if (!lista.some((x) => x.pos === pos)) throw new NoEncontrado("Perfil no encontrado");
  return perfil(pos);
}

const fetchOriginal = window.fetch.bind(window);

window.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
  const texto = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
  const url = new URL(texto, window.location.origin);
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return fetchOriginal(entrada, init);

  const senal = init?.signal;
  if (senal?.aborted) throw new DOMException("Abortado", "AbortError");
  const metodo = (init?.method ?? "GET").toUpperCase();
  let cuerpo: unknown = null;
  if (typeof init?.body === "string") {
    try {
      cuerpo = JSON.parse(init.body);
    } catch {
      return new Response(JSON.stringify({ detail: "Cuerpo inválido" }), { status: 422 });
    }
  }
  try {
    const r = await atender(metodo, url, cuerpo);
    if (senal?.aborted) throw new DOMException("Abortado", "AbortError");
    return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (e) {
    if (e instanceof DOMException) throw e;
    const status = e instanceof NoEncontrado ? 404 : e instanceof Invalido ? 422 : 503;
    const detail = status === 503 ? "No pudimos cargar los datos del catálogo. Revisa tu conexión e inténtalo de nuevo." : (e as Error).message;
    return new Response(JSON.stringify({ detail }), { status, headers: { "Content-Type": "application/json" } });
  }
};

// Precarga el catálogo en cuanto el navegador quede libre: la tienda y el buscador lo necesitan.
const precargar = () => void catalogo().catch(() => undefined);
if ("requestIdleCallback" in window) (window as Window).requestIdleCallback(precargar, { timeout: 2500 });
else setTimeout(precargar, 1200);

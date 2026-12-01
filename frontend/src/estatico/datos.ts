// Datos exportados por scripts/exportar_pages.py (versión estática para GitHub Pages).
// Todo se descarga una sola vez y se comparte entre el "servidor" estático y el mapa.

import type { Producto } from "../api";

export const RUTA_DATOS = `${import.meta.env.BASE_URL}datos/`;

const memo = new Map<string, Promise<unknown>>();
function una<T>(clave: string, f: () => Promise<T>): Promise<T> {
  if (!memo.has(clave)) {
    const p = f();
    memo.set(clave, p);
    p.catch(() => memo.delete(clave)); // un fallo de red permite reintentar
  }
  return memo.get(clave) as Promise<T>;
}

async function bajar(ruta: string): Promise<Response> {
  const r = await fetch(RUTA_DATOS + ruta);
  if (!r.ok) throw new Error(`No se pudo cargar ${ruta} (${r.status})`);
  return r;
}
export const json = <T>(ruta: string) => una<T>(ruta, async () => (await bajar(ruta)).json() as Promise<T>);
export const binario = (ruta: string) => una(ruta, async () => (await bajar(ruta)).arrayBuffer());

// --- catálogo -------------------------------------------------------------------------------
type CatalogoCrudo = {
  n: number;
  prefijo_imagen: string;
  tipos: { clave: string; etiqueta: string }[];
  categorias: { clave: string; etiqueta: string }[];
  tiendas: string[];
  asin: string[];
  titulo: string[];
  tipo: number[];
  categoria: number[];
  tienda: number[];
  precio: (number | null)[];
  imagen: string[];
  popularidad: number[];
  orden_popular: number[];
};

export type Catalogo = CatalogoCrudo & {
  titulosMin: string[];
  tipoCod: Int8Array;
  conImagen: Uint8Array;
  producto: (i: number) => Producto;
  imagenUrl: (i: number) => string | null;
  indiceTipo: (clave: string) => number;
};

export const catalogo = () =>
  una("catalogo", async () => {
    const c = await json<CatalogoCrudo>("catalogo.json");
    const imagenUrl = (i: number) => {
      const im = c.imagen[i];
      if (!im) return null;
      return im.startsWith("!") ? im.slice(1) : c.prefijo_imagen + im;
    };
    const tipoCod = Int8Array.from(c.tipo);
    const conImagen = Uint8Array.from(c.imagen, (x) => (x ? 1 : 0));
    const producto = (i: number): Producto => {
      const t = c.tipo[i];
      const cat = c.categoria[i];
      return {
        indice: i,
        asin: c.asin[i],
        titulo: c.titulo[i],
        tipo: t >= 0 ? c.tipos[t].clave : "",
        tipo_etiqueta: t >= 0 ? c.tipos[t].etiqueta : "Otros",
        categoria: cat >= 0 ? c.categorias[cat].clave : "",
        categoria_etiqueta: cat >= 0 ? c.categorias[cat].etiqueta : "",
        tienda: c.tienda[i] >= 0 ? c.tiendas[c.tienda[i]] : "",
        precio: c.precio[i],
        imagen: imagenUrl(i),
      };
    };
    const claves = c.tipos.map((t) => t.clave);
    return {
      ...c,
      titulosMin: c.titulo.map((t) => t.toLowerCase()),
      tipoCod,
      conImagen,
      producto,
      imagenUrl,
      indiceTipo: (clave: string) => claves.indexOf(clave),
    } as Catalogo;
  });

export async function productoDetalle(i: number): Promise<Producto> {
  const [c, info] = await Promise.all([catalogo(), infoVecinos()]);
  const f = info.fragmento_resumenes;
  const resumenes = await json<string[]>(`resumenes/${Math.floor(i / f)}.json`);
  return { ...c.producto(i), resumen: resumenes[i % f] ?? "", url_amazon: `https://www.amazon.com/dp/${c.asin[i]}` };
}

// --- vecinos de contenido (TF-IDF) ------------------------------------------------------------
export type Vecinos = { indices: Uint32Array; sim: Float32Array; terminos: Uint16Array; aportes: Float32Array };
type InfoVecinos = { n: number; vecinos: number; terminos: number; fragmento: number; fragmento_resumenes: number };
export const infoVecinos = () => json<InfoVecinos>("vecinos/info.json");
export const vocabulario = () => json<string[]>("vocabulario.json");

const fragmento = (f: number) =>
  una(`vecinos-${f}`, async () => {
    const info = await infoVecinos();
    const buf = await binario(`vecinos/${f}.bin`);
    // uint32 índices · uint16 coseno · uint16 términos · uint16 aportes (coseno y aportes ×65535)
    const pares = buf.byteLength / (4 + 2 + info.terminos * 4);
    let o = 0;
    const indices = new Uint32Array(buf, o, pares);
    o += pares * 4;
    const sim = Float32Array.from(new Uint16Array(buf, o, pares), (x) => x / 65535);
    o += pares * 2;
    const terminos = new Uint16Array(buf, o, pares * info.terminos);
    o += pares * info.terminos * 2;
    const aportes = Float32Array.from(new Uint16Array(buf, o, pares * info.terminos), (x) => x / 65535);
    return { indices, sim, terminos, aportes } as Vecinos;
  });

export type Vecino = { j: number; sim: number; terminos: [number, number][] };

/** Los vecinos de texto de un producto, de mayor a menor coseno. */
export async function vecinosDe(i: number): Promise<Vecino[]> {
  const info = await infoVecinos();
  const v = await fragmento(Math.floor(i / info.fragmento));
  const base = (i % info.fragmento) * info.vecinos;
  const lista: Vecino[] = [];
  for (let a = 0; a < info.vecinos; a++) {
    const j = v.indices[base + a];
    if (j === 0xffffffff) break;
    const terminos: [number, number][] = [];
    for (let b = 0; b < info.terminos; b++) {
      const t = v.terminos[(base + a) * info.terminos + b];
      if (t !== 0xffff) terminos.push([t, v.aportes[(base + a) * info.terminos + b]]);
    }
    lista.push({ j, sim: v.sim[base + a], terminos });
  }
  return lista;
}

// --- mapa -------------------------------------------------------------------------------------
export type Region = { tipo: string; categoria: string; x: number; y: number; n: number; compacidad: number };
export const mapa = () =>
  una("mapa", async () => {
    const buf = await binario("mapa.bin");
    const n = buf.byteLength / 4;
    const xs = new Uint16Array(buf, 0, n);
    const ys = new Uint16Array(buf, n * 2, n);
    const pos = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      pos[i * 2] = xs[i] / 65535;
      pos[i * 2 + 1] = ys[i] / 65535;
    }
    return { n, pos };
  });
export const regiones = () => json<Region[]>("mapa_regiones.json");

// --- "también valoraron" (coocurrencia + ALS; ver api/navegacion.py) ----------------------------
const fragmentoTambien = (f: number) => una(`tambien-${f}`, async () => new Uint32Array(await binario(`tambien/${f}.bin`)));

export async function tambienDe(i: number): Promise<number[]> {
  const info = await infoVecinos();
  const v = await fragmentoTambien(Math.floor(i / info.fragmento));
  const base = (i % info.fragmento) * info.vecinos;
  const lista: number[] = [];
  for (let a = 0; a < info.vecinos; a++) {
    const j = v[base + a];
    if (j === 0xffffffff) break;
    lista.push(j);
  }
  return lista;
}

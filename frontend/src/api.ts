// Cliente de la API. Todo lo que muestra la interfaz viene de aquí (datos reales del recomendador).

export type Producto = {
  indice: number;
  asin: string;
  titulo: string;
  tipo: string;
  tipo_etiqueta: string;
  categoria: string;
  categoria_etiqueta: string;
  tienda: string;
  precio: number | null;
  imagen: string | null;
  resumen?: string;
  url_amazon?: string;
};

export type Motivo = "colaborativo" | "contenido" | "popularidad";

export type ItemRecomendacion = {
  posicion: number;
  producto: Producto;
  motivo: Motivo;
  explicacion: string;
  terminos: string[];
  parecido_a: Producto | null;
  peso_colaborativo: number | null;
};

export type Recomendacion = {
  estrategia: "hibrido" | "contenido" | "popularidad";
  estrategia_detalle: string;
  milisegundos: number;
  items: ItemRecomendacion[];
  base: Producto[];
};

export type Tipo = { clave: string; etiqueta: string; n: number };
export type Faceta = { clave: string; etiqueta: string; n: number };
export type Resumen = { n_productos: number; tipos: Tipo[]; lambda: number; n_perfiles: number };
export type Pagina = { items: Producto[]; total: number; pagina: number; limite: number; hay_mas: boolean };

export type Perfil = {
  pos: number;
  alias: string;
  nombre: string;
  n_valoraciones: number;
  n_positivas: number;
  tipo: string;
  tipo_etiqueta: string;
  proporcion_tipo: number;
  muestra: Producto[];
};
export type PerfilDetalle = Perfil & { historial: Producto[]; n_historial: number };

type Metricas = {
  "ndcg@10": number;
  "recall@10": number;
  hit_rate: number;
  cobertura_catalogo: number;
  ms_por_usuario_en_bloque_p95: number;
};
export type Modelo = {
  version: string;
  lambda: number;
  k: number;
  als: { factors: number; regularization: number; iterations: number; alpha: number } | null;
  contenido: { max_features: number; ngram_range: number[] } | null;
  n_productos: number;
  n_usuarios: number;
  cortes: {
    t1_fecha: string;
    t2_fecha: string;
    tamanos: Record<"entrenamiento" | "validacion" | "prueba", { interacciones: string; desde: string; hasta: string }>;
  } | null;
  prueba: {
    usuarios: number;
    hibrido: Metricas;
    popularidad: Metricas;
    intervalo: { diferencia: number; ic_inferior: number; ic_superior: number };
    mejora_relativa: number;
    latencia: { latencia_ms_p50: number; latencia_ms_p95: number };
    por_grupo: { grupo: string; usuarios: number; hibrido: number; popularidad: number }[];
    exclusiones: { positivos_usuario_nuevo: number; positivos_fuera_catalogo: number; positivos_periodo: number };
  } | null;
  validacion_lambda: { lambda: number; ndcg: number; cobertura: number }[];
};

// --- estado de carga global (alimenta la barra de progreso superior) --------------------------
const oyentes = new Set<() => void>();
let enCurso = 0;
const avisar = () => oyentes.forEach((o) => o());
export const suscribirCargas = (o: () => void) => {
  oyentes.add(o);
  return () => {
    oyentes.delete(o);
  };
};
export const cargasEnCurso = () => enCurso;

export class ApiError extends Error {
  status: number;
  constructor(mensaje: string, status: number) {
    super(mensaje);
    this.status = status;
  }
}

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  enCurso++;
  avisar();
  try {
    const r = await fetch(url, init);
    if (!r.ok) {
      let mensaje = "Algo salió mal. Inténtalo de nuevo.";
      try {
        const j = await r.json();
        if (typeof j.detail === "string") mensaje = j.detail;
      } catch {
        /* sin cuerpo JSON */
      }
      throw new ApiError(mensaje, r.status);
    }
    return (await r.json()) as T;
  } catch (e) {
    if (e instanceof ApiError || (e instanceof DOMException && e.name === "AbortError")) throw e;
    throw new ApiError("No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.", 0);
  } finally {
    enCurso--;
    avisar();
  }
}

// Caché en memoria de GET (5 min): volver atrás en la navegación no vuelve a pedir ni parpadea.
const cache = new Map<string, { t: number; v: unknown }>();
const VIGENCIA_MS = 5 * 60_000;

export function enCache<T>(ruta: string): T | undefined {
  const c = cache.get(ruta);
  return c && Date.now() - c.t < VIGENCIA_MS ? (c.v as T) : undefined;
}

async function get<T>(ruta: string, signal?: AbortSignal): Promise<T> {
  const previo = enCache<T>(ruta);
  if (previo !== undefined) return previo;
  const v = await pedir<T>(ruta, { signal });
  cache.set(ruta, { t: Date.now(), v });
  return v;
}

const post = <T>(ruta: string, cuerpo: unknown, signal?: AbortSignal) =>
  pedir<T>(ruta, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal,
  });

const qs = (p: Record<string, string | number | undefined | null>) => {
  const u = new URLSearchParams();
  Object.entries(p).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && u.set(k, String(v)));
  return u.toString();
};

export const rutaProductos = (p: { q?: string; tipo?: string; categoria?: string; pagina?: number; limite?: number }) =>
  `/api/productos?${qs(p)}`;

export const api = {
  resumen: (s?: AbortSignal) => get<Resumen>("/api/resumen", s),
  productos: (p: Parameters<typeof rutaProductos>[0], s?: AbortSignal) => get<Pagina>(rutaProductos(p), s),
  producto: (id: number, s?: AbortSignal) => get<Producto>(`/api/productos/${id}`, s),
  similares: (id: number, k = 8, s?: AbortSignal) => get<Recomendacion>(`/api/productos/${id}/similares?k=${k}`, s),
  categorias: (tipo?: string, s?: AbortSignal) =>
    get<{ categorias: Faceta[] }>(`/api/categorias?${qs({ tipo })}`, s).then((r) => r.categorias),
  perfiles: (s?: AbortSignal) => get<{ perfiles: Perfil[]; total: number }>("/api/perfiles", s).then((r) => r.perfiles),
  perfil: (pos: number, s?: AbortSignal) => get<PerfilDetalle>(`/api/perfiles/${pos}`, s),
  recomendarPerfil: (pos: number, k: number, tipo?: string, s?: AbortSignal) =>
    post<Recomendacion>("/api/recomendaciones/perfil", { pos, k, tipo: tipo || null }, s),
  recomendarNuevo: (indices: number[], k: number, tipo?: string, s?: AbortSignal) =>
    post<Recomendacion>("/api/recomendaciones/nuevo", { indices, k, tipo: tipo || null }, s),
  modelo: (s?: AbortSignal) => get<Modelo>("/api/modelo", s),
  tambien: (id: number, k = 12, s?: AbortSignal) =>
    get<{ items: Producto[] }>(`/api/productos/${id}/tambien?k=${k}`, s).then((r) => r.items),
  recomendarNavegacion: (indices: number[], k = 12, s?: AbortSignal) =>
    post<Recomendacion>("/api/recomendaciones/navegacion", { indices, k }, s),
};

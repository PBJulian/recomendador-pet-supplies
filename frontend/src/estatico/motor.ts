// Recomendación por contenido en el navegador (equivale a ServicioRecomendacion.recomendar_nuevo).
//
// En Python: perfil = normalize(Σ x_i) y puntaje(j) = perfil · x_j. Como las filas TF-IDF ya están
// normalizadas, el orden es el de Σ_i cos(i, j). Aquí se suma sobre los 30 vecinos precalculados de
// cada producto elegido: para un solo producto el resultado es exacto; para varios es una
// aproximación muy cercana (sólo se pierden productos que no están en el top 30 de ninguno).

import type { ItemRecomendacion, Recomendacion } from "../api";
import { catalogo, infoVecinos, productoDetalle, tambienDe, vecinosDe, vocabulario } from "./datos";

const POPULAR = "Entre los más valorados positivamente en entrenamiento.";

export async function recomendarContenido(elegidos: number[], k: number, tipo?: string | null, conBase = true): Promise<Recomendacion> {
  const c = await catalogo();
  const t0 = performance.now();
  const excluir = new Set(elegidos);
  const tipoCod = tipo ? c.indiceTipo(tipo) : null;
  const pasa = (j: number) => !excluir.has(j) && (tipoCod === null || c.tipoCod[j] === tipoCod);

  const puntaje = new Map<number, number>();
  const aportes = new Map<number, Map<number, number>>();
  const mejorOrigen = new Map<number, [number, number]>();
  if (elegidos.length) {
    const listas = await Promise.all(elegidos.map((i) => vecinosDe(i)));
    listas.forEach((lista, s) => {
      for (const v of lista) {
        if (!pasa(v.j)) continue;
        puntaje.set(v.j, (puntaje.get(v.j) ?? 0) + v.sim);
        const m = aportes.get(v.j) ?? new Map<number, number>();
        for (const [t, a] of v.terminos) m.set(t, (m.get(t) ?? 0) + a);
        aportes.set(v.j, m);
        const previo = mejorOrigen.get(v.j);
        if (!previo || v.sim > previo[1]) mejorOrigen.set(v.j, [elegidos[s], v.sim]);
      }
    });
  }
  const orden = [...puntaje.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([j]) => j);
  const porContenido = new Set(orden.slice(0, k));
  // Si con el filtro de mascota no alcanzan los vecinos de texto, se completa con los más populares.
  for (let a = 0; orden.length < k && a < c.orden_popular.length; a++) {
    const j = c.orden_popular[a];
    if (pasa(j) && !puntaje.has(j)) orden.push(j);
  }
  const recs = orden.slice(0, k);
  const vocab = porContenido.size ? await vocabulario() : [];
  const ms = performance.now() - t0;

  const detalles = await Promise.all(recs.map((j) => productoDetalle(j)));
  const items: ItemRecomendacion[] = recs.map((j, n) => {
    if (!porContenido.has(j))
      return { posicion: n + 1, producto: detalles[n], motivo: "popularidad", explicacion: POPULAR, terminos: [], parecido_a: null, peso_colaborativo: null };
    const terminos = [...(aportes.get(j) ?? new Map()).entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([t]) => vocab[t]);
    const origen = mejorOrigen.get(j);
    return {
      posicion: n + 1,
      producto: detalles[n],
      motivo: "contenido",
      explicacion: terminos.length ? `Comparte términos con tu historial: ${terminos.join(", ")}.` : "",
      terminos,
      parecido_a: origen ? c.producto(origen[0]) : null,
      peso_colaborativo: null,
    };
  });
  const conSeleccion = elegidos.length > 0;
  return {
    estrategia: conSeleccion ? "contenido" : "popularidad",
    estrategia_detalle: conSeleccion ? "contenido (selección inicial)" : "popularidad",
    milisegundos: Math.round(ms * 10) / 10,
    items,
    base: conBase ? elegidos.map((i) => c.producto(i)) : [],
  };
}

// --- Inspirado en lo que viste (misma lógica que api/navegacion.py) ------------------------------
export async function recomendarNavegacion(vistos: number[], k: number, lam: number): Promise<Recomendacion> {
  const c = await catalogo();
  const info = await infoVecinos();
  const [colab, texto] = await Promise.all([
    Promise.all(vistos.map((i) => tambienDe(i))),
    Promise.all(vistos.map(async (i) => (await vecinosDe(i)).map((v) => v.j))),
  ]);
  const t0 = performance.now();
  const excluir = new Set(vistos);
  const ordenar = (porVisto: number[][]) => {
    const puntaje = new Map<number, number>();
    const origen = new Map<number, [number, number]>();
    porVisto.forEach((lista, n) => {
      const reciente = 1 / (1 + 0.5 * n);
      lista.forEach((j, r) => {
        if (excluir.has(j) || !c.conImagen[j]) return;
        const aporte = reciente * (1 - r / info.vecinos);
        puntaje.set(j, (puntaje.get(j) ?? 0) + aporte);
        const o = origen.get(j);
        if (!o || aporte > o[1]) origen.set(j, [vistos[n], aporte]);
      });
    });
    return [...puntaje.keys()].sort((a, b) => puntaje.get(b)! - puntaje.get(a)! || a - b).map((j) => [j, origen.get(j)![0]] as const);
  };
  const ordenados = { colaborativo: ordenar(colab), contenido: ordenar(texto) };
  const cuota = { colaborativo: lam, contenido: 1 - lam };
  const usados = { colaborativo: 0, contenido: 0 };
  const pos = { colaborativo: 0, contenido: 0 };
  const motivos = ["colaborativo", "contenido"] as const;
  const filas: { j: number; motivo: (typeof motivos)[number]; origen: number }[] = [];
  const elegidos = new Set<number>();
  while (filas.length < k) {
    const disp = motivos.filter((m) => pos[m] < ordenados[m].length);
    if (!disp.length) break;
    const m = disp.reduce((a, b) => {
      const va = cuota[a] * (filas.length + 1) - usados[a];
      const vb = cuota[b] * (filas.length + 1) - usados[b];
      return vb > va || (vb === va && b === "colaborativo") ? b : a;
    });
    const [j, origen] = ordenados[m][pos[m]++];
    if (elegidos.has(j)) continue;
    elegidos.add(j);
    usados[m]++;
    filas.push({ j, motivo: m, origen });
  }
  const ms = performance.now() - t0;
  return {
    estrategia: "hibrido",
    estrategia_detalle: `navegación (λ = ${lam})`,
    milisegundos: Math.round(ms * 10) / 10,
    items: filas.map((f, n) => ({
      posicion: n + 1,
      producto: c.producto(f.j),
      motivo: f.motivo,
      explicacion: f.motivo === "colaborativo" ? "Lo valoraron clientes con gustos parecidos." : "Su descripción se parece a la de un producto que viste.",
      terminos: [],
      parecido_a: c.producto(f.origen),
      peso_colaborativo: null,
    })),
    base: vistos.map((i) => c.producto(i)),
  };
}

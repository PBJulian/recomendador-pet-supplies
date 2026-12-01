// Recomendación por contenido en el navegador (equivale a ServicioRecomendacion.recomendar_nuevo).
//
// En Python: perfil = normalize(Σ x_i) y puntaje(j) = perfil · x_j. Como las filas TF-IDF ya están
// normalizadas, el orden es el de Σ_i cos(i, j). Aquí se suma sobre los 30 vecinos precalculados de
// cada producto elegido: para un solo producto el resultado es exacto; para varios es una
// aproximación muy cercana (sólo se pierden productos que no están en el top 30 de ninguno).

import type { ItemRecomendacion, Recomendacion } from "../api";
import { catalogo, productoDetalle, vecinosDe, vocabulario } from "./datos";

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

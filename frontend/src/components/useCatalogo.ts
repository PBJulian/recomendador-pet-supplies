import { useEffect, useMemo, useState } from "react";
import { api, type Producto } from "../api";

export type Filtro = { q: string; tipo: string; categoria: string };
const LIMITE = 24;

/** Catálogo paginado ("Ver más"). Al cambiar el filtro vuelve a la primera página y conserva lo anterior mientras carga. */
export function useCatalogo(filtro: Filtro) {
  const clave = `${filtro.q}|${filtro.tipo}|${filtro.categoria}`;
  const [items, setItems] = useState<Producto[]>([]);
  const [total, setTotal] = useState<number | undefined>();
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<Error>();
  const [estado, setEstado] = useState({ clave, pagina: 0 });
  const [version, setVersion] = useState(0);
  const pagina = estado.clave === clave ? estado.pagina : 0;

  useEffect(() => {
    const c = new AbortController();
    setCargando(true);
    setError(undefined);
    api
      .productos({ q: filtro.q.trim(), tipo: filtro.tipo, categoria: filtro.categoria, pagina, limite: LIMITE }, c.signal)
      .then((r) => {
        setItems((prev) => (pagina === 0 ? r.items : [...prev, ...r.items.filter((n) => !prev.some((p) => p.indice === n.indice))]));
        setTotal(r.total);
        setHayMas(r.hay_mas);
        setCargando(false);
      })
      .catch((e: unknown) => {
        if (c.signal.aborted) return;
        setError(e instanceof Error ? e : new Error("Error desconocido"));
        setCargando(false);
      });
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, pagina, version]);

  return useMemo(
    () => ({
      items,
      total,
      hayMas,
      cargando,
      error,
      primeraCarga: cargando && pagina === 0 && items.length === 0,
      actualizando: cargando && pagina === 0 && items.length > 0,
      cargandoMas: cargando && pagina > 0,
      verMas: () => setEstado({ clave, pagina: pagina + 1 }),
      reintentar: () => setVersion((v) => v + 1),
    }),
    [items, total, hayMas, cargando, error, pagina, clave],
  );
}

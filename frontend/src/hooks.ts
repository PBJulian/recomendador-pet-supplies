import { type DependencyList, useCallback, useEffect, useState } from "react";
import { ApiError } from "./api";

export type Carga<T> = { data?: T; error?: Error; loading: boolean; recargar: () => void };

/** Ejecuta una petición al cambiar `deps`; cancela la anterior. `conservar` mantiene el dato previo mientras carga. */
export function useAsync<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  conservar = false,
): Carga<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError(undefined);
    if (!conservar) setData(undefined);
    fn(c.signal)
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (c.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
        setError(e instanceof Error ? e : new ApiError("Algo salió mal.", 0));
        setLoading(false);
      });
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, loading, recargar };
}

export function useDebounced<T>(valor: T, ms = 300): T {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}

export const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Garantiza una duración mínima para que la transición de carga se lea bien y no parpadee. */
export async function conDuracionMinima<T>(p: Promise<T>, ms = 550): Promise<T> {
  const [r] = await Promise.all([p, esperar(ms)]);
  return r;
}

export function useTitulo(titulo?: string) {
  useEffect(() => {
    document.title = titulo ? `${titulo} — Huella` : "Huella — Productos para tu mascota";
  }, [titulo]);
}

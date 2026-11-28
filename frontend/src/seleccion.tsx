import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Producto } from "./api";

export const MAX_SELECCION = 12;
const CLAVE = "huella.seleccion";

type Ctx = {
  items: Producto[];
  ids: Set<number>;
  lleno: boolean;
  alternar: (p: Producto) => void;
  quitar: (indice: number) => void;
  limpiar: () => void;
  reemplazar: (ps: Producto[]) => void;
};

const SeleccionContext = createContext<Ctx | null>(null);

function leer(): Producto[] {
  try {
    const crudo = sessionStorage.getItem(CLAVE);
    return crudo ? (JSON.parse(crudo) as Producto[]) : [];
  } catch {
    return [];
  }
}

export function SeleccionProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Producto[]>(leer);

  useEffect(() => {
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify(items));
    } catch {
      /* almacenamiento no disponible: la selección sólo vive en memoria */
    }
  }, [items]);

  const alternar = useCallback((p: Producto) => {
    setItems((actual) =>
      actual.some((x) => x.indice === p.indice)
        ? actual.filter((x) => x.indice !== p.indice)
        : actual.length >= MAX_SELECCION
          ? actual
          : [...actual, p],
    );
  }, []);
  const quitar = useCallback((i: number) => setItems((a) => a.filter((x) => x.indice !== i)), []);
  const limpiar = useCallback(() => setItems([]), []);
  const reemplazar = useCallback((ps: Producto[]) => setItems(ps.slice(0, MAX_SELECCION)), []);

  const valor = useMemo<Ctx>(
    () => ({
      items,
      ids: new Set(items.map((p) => p.indice)),
      lleno: items.length >= MAX_SELECCION,
      alternar,
      quitar,
      limpiar,
      reemplazar,
    }),
    [items, alternar, quitar, limpiar, reemplazar],
  );
  return <SeleccionContext.Provider value={valor}>{children}</SeleccionContext.Provider>;
}

export function useSeleccion(): Ctx {
  const c = useContext(SeleccionContext);
  if (!c) throw new Error("useSeleccion fuera de SeleccionProvider");
  return c;
}

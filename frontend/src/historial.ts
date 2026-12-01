// Productos vistos recientemente. Se guardan sólo en este navegador (localStorage), sin cuenta.
import { useSyncExternalStore } from "react";
import type { Producto } from "./api";

const CLAVE = "huella.vistos";
const MAXIMO = 20;
const oyentes = new Set<() => void>();
let cache: Producto[] | null = null;

function leer(): Producto[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as Producto[];
  } catch {
    cache = [];
  }
  return cache;
}
function escribir(lista: Producto[]) {
  cache = lista;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    /* sin almacenamiento: el historial vive sólo en memoria */
  }
  oyentes.forEach((o) => o());
}

/** Registra una visita (el más reciente va primero). Sin el resumen, para no ocupar espacio. */
export function registrarVisto(p: Producto) {
  const { resumen: _r, url_amazon: _u, ...ligero } = p;
  void _r;
  void _u;
  escribir([ligero, ...leer().filter((x) => x.indice !== p.indice)].slice(0, MAXIMO));
}
export const borrarVistos = () => escribir([]);
export const quitarVisto = (indice: number) => escribir(leer().filter((x) => x.indice !== indice));

const suscribir = (o: () => void) => {
  oyentes.add(o);
  const alCambiarOtraPestana = (e: StorageEvent) => {
    if (e.key === CLAVE) {
      cache = null;
      o();
    }
  };
  window.addEventListener("storage", alCambiarOtraPestana);
  return () => {
    oyentes.delete(o);
    window.removeEventListener("storage", alCambiarOtraPestana);
  };
};

export function useVistos(): Producto[] {
  return useSyncExternalStore(suscribir, leer, () => []);
}

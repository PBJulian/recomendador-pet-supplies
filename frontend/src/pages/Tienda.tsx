import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Chips } from "../components/Chips";
import { ProductTile } from "../components/ProductTile";
import { Reveal } from "../components/Reveal";
import { Titular } from "../components/Titular";
import { SearchField } from "../components/SearchField";
import { EstadoError, EstadoVacio, TilesEsqueleto } from "../components/States";
import { useCatalogo } from "../components/useCatalogo";
import { FiltroMascota } from "../components/Controles";
import { useAsync, useDebounced, useTitulo } from "../hooks";
import { miles } from "../format";

export default function Tienda() {
  useTitulo("Tienda");
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const tipo = params.get("tipo") ?? "";
  const categoria = params.get("cat") ?? "";

  const [texto, setTexto] = useState(q);
  const diferido = useDebounced(texto, 300);
  const actualizar = (cambios: Record<string, string>) =>
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        Object.entries(cambios).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k)));
        return n;
      },
      { replace: true },
    );
  useEffect(() => {
    if (diferido !== q) actualizar({ q: diferido });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diferido]);

  const catalogo = useCatalogo({ q, tipo, categoria });
  const facetas = useAsync((s) => api.categorias(tipo || undefined, s), [tipo]);
  const hayFiltros = Boolean(q || tipo || categoria);
  const quitarFiltros = () => {
    setTexto("");
    setParams({}, { replace: true });
  };

  return (
    <>
      <header className="cabecera-pagina contenedor">
        <Reveal y={16}>
          <Titular as="h1" className="h1-grande" cuando="carga" texto="Tienda" />
          <p className="lead" aria-live="polite">
            {catalogo.total === undefined
              ? "Cargando catálogo…"
              : hayFiltros
                ? `${miles(catalogo.total)} ${catalogo.total === 1 ? "resultado" : "resultados"}`
                : `${miles(catalogo.total)} productos, empezando por los más valorados.`}
          </p>
        </Reveal>
      </header>

      <div className="filtros">
        <div className="contenedor filtros__interior">
          <SearchField valor={texto} onChange={setTexto} etiqueta="Buscar en la tienda" placeholder="Busca por producto o marca, p. ej. cat litter" />
          <FiltroMascota valor={tipo} onChange={(t) => actualizar({ tipo: t, cat: "" })} />
          {facetas.data && facetas.data.length > 0 && (
            <Chips
              pequeno
              etiqueta="Categoría de producto"
              opciones={facetas.data}
              valor={categoria}
              onChange={(c) => actualizar({ cat: c })}
              etiquetaTodos="Todas las categorías"
            />
          )}
        </div>
      </div>

      <section className="contenedor seccion-tienda" aria-label="Productos">
        {catalogo.error && catalogo.items.length === 0 ? (
          <EstadoError mensaje={catalogo.error.message} onReintentar={catalogo.reintentar} />
        ) : catalogo.primeraCarga ? (
          <TilesEsqueleto n={12} />
        ) : catalogo.items.length === 0 ? (
          <EstadoVacio
            titulo={q ? `No encontramos «${q}»` : "No hay productos con estos filtros"}
            texto="Revisa la ortografía (los títulos están en inglés) o prueba con una búsqueda más corta."
            accion={
              <button type="button" className="btn btn--secundario" onClick={quitarFiltros}>
                Quitar filtros
              </button>
            }
          />
        ) : (
          <>
            <div className={`rejilla ${catalogo.actualizando ? "rejilla--actualizando" : ""}`}>
              {catalogo.items.map((p, i) => (
                <Reveal key={p.indice} delay={(i % 4) * 0.05} y={18}>
                  <ProductTile p={p} desde="/tienda" />
                </Reveal>
              ))}
            </div>
            {catalogo.error && <EstadoError mensaje={catalogo.error.message} onReintentar={catalogo.reintentar} />}
            {catalogo.hayMas && (
              <div className="ver-mas">
                <button type="button" className="btn btn--secundario" onClick={catalogo.verMas} disabled={catalogo.cargandoMas}>
                  {catalogo.cargandoMas ? "Cargando…" : "Ver más productos"}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}

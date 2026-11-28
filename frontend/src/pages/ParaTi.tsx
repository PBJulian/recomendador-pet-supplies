import { motion } from "motion/react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chips } from "../components/Chips";
import { Pestanas, FiltroMascota } from "../components/Controles";
import { ProductoSeleccionable } from "../components/ProductTile";
import { EASE, Reveal } from "../components/Reveal";
import { Titular } from "../components/Titular";
import { SearchField } from "../components/SearchField";
import { SelectionBar } from "../components/SelectionBar";
import { EstadoError, EstadoVacio, TilesEsqueleto } from "../components/States";
import { useCatalogo } from "../components/useCatalogo";
import { useDebounced, useTitulo } from "../hooks";
import { MAX_SELECCION, useSeleccion } from "../seleccion";
import { api } from "../api";
import { useAsync } from "../hooks";

export const PESTANAS_PARA_TI = [
  { a: "/para-ti", t: "Elegir productos", fin: true },
  { a: "/para-ti/perfiles", t: "Perfiles de ejemplo" },
];

export function CabeceraParaTi({ eyebrow, titulo, texto }: { eyebrow: string; titulo: string; texto: string }) {
  return (
    <header className="cabecera-pagina contenedor">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
        <p className="eyebrow">{eyebrow}</p>
        <Titular as="h1" className="h1-grande" cuando="carga" texto={titulo} />
        <p className="lead">{texto}</p>
      </motion.div>
      <Pestanas etiqueta="Cómo quieres empezar" opciones={PESTANAS_PARA_TI} />
    </header>
  );
}

/** Flujo de usuario nuevo: elegir productos que le interesan y recibir recomendaciones. */
export default function ParaTi() {
  useTitulo("Para ti");
  const navigate = useNavigate();
  const { items, ids, lleno, alternar } = useSeleccion();
  const [texto, setTexto] = useState("");
  const [tipo, setTipo] = useState("");
  const [categoria, setCategoria] = useState("");
  const q = useDebounced(texto, 300);
  const catalogo = useCatalogo({ q, tipo, categoria });
  const facetas = useAsync((s) => api.categorias(tipo || undefined, s), [tipo]);

  const continuar = () => navigate(`/para-ti/resultados?p=${items.map((p) => p.indice).join(",")}`);
  const buscando = q.trim().length > 0;

  return (
    <>
      <CabeceraParaTi
        eyebrow="Para ti"
        titulo="Cuéntanos qué le gusta a tu mascota."
        texto="Elige los productos que ya conoces o que te interesan. Con eso armamos tus recomendaciones: sin registro, sin cuenta."
      />

      <div className="filtros">
        <div className="contenedor filtros__interior">
          <SearchField id="buscar-seleccion" valor={texto} onChange={setTexto} etiqueta="Buscar productos para elegir" placeholder="Busca un producto, p. ej. dog chew toy" />
          <FiltroMascota
            valor={tipo}
            onChange={(t) => {
              setTipo(t);
              setCategoria("");
            }}
          />
          {facetas.data && facetas.data.length > 0 && (
            <Chips pequeno etiqueta="Categoría de producto" opciones={facetas.data} valor={categoria} onChange={setCategoria} etiquetaTodos="Todas las categorías" />
          )}
        </div>
      </div>

      <section className="contenedor seccion-tienda seccion-tienda--barra" aria-label="Productos para elegir">
        <Reveal y={10}>
          <p className="indicacion" aria-live="polite">
            {items.length === 0
              ? buscando
                ? "Toca un producto para elegirlo."
                : "Empieza por aquí: son de los más valorados. Toca para elegir, o busca los tuyos."
              : lleno
                ? `Elegiste el máximo de ${MAX_SELECCION} productos.`
                : "Toca de nuevo un producto para quitarlo."}
          </p>
        </Reveal>

        {catalogo.error && catalogo.items.length === 0 ? (
          <EstadoError mensaje={catalogo.error.message} onReintentar={catalogo.reintentar} />
        ) : catalogo.primeraCarga ? (
          <TilesEsqueleto n={12} />
        ) : catalogo.items.length === 0 ? (
          <EstadoVacio
            titulo={buscando ? `No encontramos «${q}»` : "No hay productos con estos filtros"}
            texto="Los títulos están en inglés. Prueba con una búsqueda más corta, como «cat litter» o «dog toy»."
            accion={
              <button
                type="button"
                className="btn btn--secundario"
                onClick={() => {
                  setTexto("");
                  setTipo("");
                  setCategoria("");
                }}
              >
                Quitar filtros
              </button>
            }
          />
        ) : (
          <>
            <div className={`rejilla ${catalogo.actualizando ? "rejilla--actualizando" : ""}`}>
              {catalogo.items.map((p) => (
                <ProductoSeleccionable key={p.indice} p={p} elegido={ids.has(p.indice)} bloqueado={lleno} onAlternar={alternar} />
              ))}
            </div>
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

      <SelectionBar onContinuar={continuar} />
    </>
  );
}

import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useRef } from "react";
import type { Recomendacion } from "../api";
import { conDuracionMinima, useAsync } from "../hooks";
import { FiltroMascota, Segmentado } from "./Controles";
import { type Contexto, ListaRecomendaciones, ResultadosEsqueleto } from "./Recommendations";
import { EstadoError, EstadoVacio } from "./States";

type Props = {
  pedir: (k: number, tipo: string, signal: AbortSignal) => Promise<Recomendacion>;
  /** Cambia cuando cambia la base de la recomendación (perfil o productos elegidos). */
  clave: string;
  contexto: Contexto;
  tipo: string;
  onTipo: (t: string) => void;
  k: number;
  onK: (k: number) => void;
  textoCarga: string;
  /** Contenido entre el título y los controles, disponible cuando ya hay resultados. */
  encabezado?: (rec: Recomendacion) => ReactNode;
};

/** Controles + resultados con transición. Al cambiar filtros conserva lo anterior atenuado mientras carga. */
export function VistaRecomendaciones({ pedir, clave, contexto, tipo, onTipo, k, onK, textoCarga, encabezado }: Props) {
  const yaHuboResultados = useRef(false);
  const { data, error, loading, recargar } = useAsync<Recomendacion>(
    (signal) => conDuracionMinima(pedir(k, tipo, signal), yaHuboResultados.current ? 250 : 650),
    [clave, k, tipo],
    true,
  );
  useEffect(() => {
    if (data) yaHuboResultados.current = true;
  }, [data]);

  return (
    <>
      {data && encabezado?.(data)}
      <div className="controles">
        <FiltroMascota valor={tipo} onChange={onTipo} />
        <Segmentado
          etiqueta="Cantidad de recomendaciones"
          valor={k}
          onChange={onK}
          opciones={[
            { clave: 5, etiqueta: "5" },
            { clave: 10, etiqueta: "10" },
          ]}
        />
      </div>
      <div className="resultados" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {error && !data ? (
            <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <EstadoError mensaje={error.message} onReintentar={recargar} />
            </motion.div>
          ) : !data ? (
            <motion.div key="carga" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
              <ResultadosEsqueleto texto={textoCarga} />
            </motion.div>
          ) : data.items.length === 0 ? (
            <motion.div key="vacio" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <EstadoVacio
                titulo="No encontramos productos con estos filtros"
                texto="Prueba con otro tipo de mascota o quita el filtro."
                accion={
                  <button type="button" className="btn btn--secundario" onClick={() => onTipo("")}>
                    Quitar filtro
                  </button>
                }
              />
            </motion.div>
          ) : (
            <motion.div
              key="datos"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: loading ? 0.4 : 1, y: 0 }}
              transition={{ duration: loading ? 0.2 : 0.6, ease: [0.22, 1, 0.36, 1] }}
            >
              {error && <EstadoError mensaje={error.message} onReintentar={recargar} />}
              <ListaRecomendaciones rec={data} contexto={contexto} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}

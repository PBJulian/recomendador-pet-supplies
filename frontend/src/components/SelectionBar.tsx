import { AnimatePresence, motion } from "motion/react";
import { MAX_SELECCION, useSeleccion } from "../seleccion";
import { imagenEn } from "../format";
import { IconoCerrar } from "./icons";
import { EASE } from "./Reveal";

/** Barra inferior flotante con lo elegido y la acción principal. */
export function SelectionBar({ onContinuar }: { onContinuar: () => void }) {
  const { items, quitar, limpiar, lleno } = useSeleccion();
  const visibles = items.slice(-5);
  return (
    <AnimatePresence>
      {items.length > 0 && (
        <motion.div
          className="barra-seleccion"
          role="region"
          aria-label="Tu selección"
          initial={{ y: 90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 90, opacity: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
        >
          <div className="barra-seleccion__miniaturas">
            <AnimatePresence initial={false} mode="popLayout">
              {visibles.map((p) => (
                <motion.button
                  layout
                  key={p.indice}
                  type="button"
                  className="miniatura"
                  onClick={() => quitar(p.indice)}
                  aria-label={`Quitar ${p.titulo}`}
                  title="Quitar"
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 480, damping: 32 }}
                >
                  {p.imagen && <img src={imagenEn(p.imagen, 96)} alt="" referrerPolicy="no-referrer" />}
                  <span className="miniatura__quitar">
                    <IconoCerrar size={12} />
                  </span>
                </motion.button>
              ))}
            </AnimatePresence>
            {items.length > visibles.length && <span className="miniatura__mas">+{items.length - visibles.length}</span>}
          </div>
          <div className="barra-seleccion__texto" aria-live="polite">
            <strong>
              {items.length} <span className="solo-escritorio">{items.length === 1 ? "producto " : "productos "}</span>
              {items.length === 1 ? "elegido" : "elegidos"}
            </strong>
            <span>
              {lleno
                ? `Llegaste al máximo de ${MAX_SELECCION}`
                : items.length < 3
                  ? "Con 3 o más, tu perfil queda más completo"
                  : "Listo cuando quieras"}
            </span>
          </div>
          <button type="button" className="btn btn--texto barra-seleccion__borrar" onClick={limpiar}>
            Borrar
          </button>
          <button type="button" className="btn btn--primario" onClick={onContinuar}>
            Ver recomendaciones
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

import { motion } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { cargasEnCurso, suscribirCargas } from "../api";

/** Línea fina superior: aparece sólo si una carga tarda más de ~150 ms. */
export function ProgressBar() {
  const activas = useSyncExternalStore(suscribirCargas, cargasEnCurso);
  const [fase, setFase] = useState<"quieta" | "cargando" | "fin">("quieta");

  useEffect(() => {
    if (activas > 0) {
      const t = setTimeout(() => setFase("cargando"), 150);
      return () => clearTimeout(t);
    }
    setFase((f) => (f === "cargando" ? "fin" : f));
    const t = setTimeout(() => setFase("quieta"), 450);
    return () => clearTimeout(t);
  }, [activas]);

  return (
    <div className="progreso" role="progressbar" aria-hidden={fase === "quieta"} aria-label="Cargando">
      <motion.div
        className="progreso__barra"
        initial={false}
        animate={
          fase === "cargando"
            ? { scaleX: [0, 0.32, 0.68, 0.9], opacity: 1, transition: { duration: 8, times: [0, 0.1, 0.45, 1], ease: "easeOut" } }
            : fase === "fin"
              ? { scaleX: 1, opacity: 0, transition: { scaleX: { duration: 0.25 }, opacity: { duration: 0.3, delay: 0.2 } } }
              : { scaleX: 0, opacity: 0, transition: { duration: 0 } }
        }
      />
    </div>
  );
}

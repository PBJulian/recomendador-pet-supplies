import { motion } from "motion/react";
import { useId } from "react";
import { NavLink } from "react-router-dom";
import { api } from "../api";
import { useAsync } from "../hooks";
import { Chips } from "./Chips";

/** Filtro por tipo de mascota con los tipos reales del catálogo. */
export function FiltroMascota({ valor, onChange, disponibles }: { valor: string; onChange: (t: string) => void; disponibles?: string[] }) {
  const { data } = useAsync((s) => api.resumen(s), []);
  const tipos = (data?.tipos ?? []).filter((t) => !disponibles || disponibles.includes(t.clave));
  return <Chips etiqueta="Tipo de mascota" opciones={tipos} valor={valor} onChange={onChange} etiquetaTodos="Todas las mascotas" />;
}

/** Control segmentado con indicador deslizante. */
export function Segmentado<T extends string | number>({
  opciones,
  valor,
  onChange,
  etiqueta,
}: {
  opciones: { clave: T; etiqueta: string }[];
  valor: T;
  onChange: (v: T) => void;
  etiqueta: string;
}) {
  const id = useId();
  return (
    <div className="segmentado" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={String(o.clave)} type="button" aria-pressed={valor === o.clave} onClick={() => onChange(o.clave)}>
          {valor === o.clave && (
            <motion.span layoutId={`seg-${id}`} className="segmentado__activo" transition={{ type: "spring", stiffness: 520, damping: 38 }} />
          )}
          <span className="segmentado__texto">{o.etiqueta}</span>
        </button>
      ))}
    </div>
  );
}

/** Pestañas de navegación (rutas) con el mismo estilo segmentado. */
export function Pestanas({ opciones, etiqueta }: { opciones: { a: string; t: string; fin?: boolean }[]; etiqueta: string }) {
  const id = useId();
  return (
    <nav className="segmentado" aria-label={etiqueta}>
      {opciones.map((o) => (
        <NavLink key={o.a} to={o.a} end={o.fin}>
          {({ isActive }) => (
            <>
              {isActive && (
                <motion.span layoutId={`pes-${id}`} className="segmentado__activo" transition={{ type: "spring", stiffness: 520, damping: 38 }} />
              )}
              <span className="segmentado__texto">{o.t}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

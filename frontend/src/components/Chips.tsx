type Opcion = { clave: string; etiqueta: string };
type Props = {
  opciones: Opcion[];
  valor: string;
  onChange: (clave: string) => void;
  etiquetaTodos?: string;
  etiqueta: string;
  pequeno?: boolean;
};

/** Filtro de selección única. La opción "" significa "todos". */
export function Chips({ opciones, valor, onChange, etiquetaTodos = "Todos", etiqueta, pequeno }: Props) {
  const todas = [{ clave: "", etiqueta: etiquetaTodos }, ...opciones];
  return (
    <div className={`chips ${pequeno ? "chips--pequeno" : ""}`} role="group" aria-label={etiqueta}>
      {todas.map((o) => (
        <button
          key={o.clave || "todos"}
          type="button"
          className="chip"
          aria-pressed={valor === o.clave}
          onClick={() => onChange(o.clave)}
        >
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}

import { IconoBuscar, IconoCerrar } from "./icons";

type Props = { valor: string; onChange: (v: string) => void; placeholder?: string; etiqueta: string; id?: string };

export function SearchField({ valor, onChange, placeholder = "Buscar productos", etiqueta, id = "buscar" }: Props) {
  return (
    <div className="busqueda" role="search">
      <label htmlFor={id} className="solo-lectores">
        {etiqueta}
      </label>
      <span className="busqueda__icono">
        <IconoBuscar />
      </span>
      <input
        id={id}
        type="search"
        inputMode="search"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        placeholder={placeholder}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
      />
      {valor && (
        <button type="button" className="busqueda__limpiar" onClick={() => onChange("")} aria-label="Borrar búsqueda">
          <IconoCerrar size={14} />
        </button>
      )}
    </div>
  );
}

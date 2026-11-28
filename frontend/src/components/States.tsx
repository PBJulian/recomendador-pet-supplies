import type { ReactNode } from "react";

type Props = { titulo: string; texto?: string; accion?: ReactNode };

export function EstadoVacio({ titulo, texto, accion }: Props) {
  return (
    <div className="estado" role="status">
      <h3>{titulo}</h3>
      {texto && <p>{texto}</p>}
      {accion}
    </div>
  );
}

export function EstadoError({ mensaje, onReintentar }: { mensaje: string; onReintentar?: () => void }) {
  return (
    <div className="estado" role="alert">
      <h3>No pudimos cargar esto</h3>
      <p>{mensaje}</p>
      {onReintentar && (
        <button type="button" className="btn btn--secundario" onClick={onReintentar}>
          Reintentar
        </button>
      )}
    </div>
  );
}

export function TilesEsqueleto({ n = 8, clase = "" }: { n?: number; clase?: string }) {
  return (
    <div className={`rejilla ${clase}`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="tile tile--esqueleto" style={{ animationDelay: `${(i % 4) * 90}ms` }}>
          <div className="imagen imagen--cargando" />
          <div className="esqueleto-linea" style={{ width: "86%" }} />
          <div className="esqueleto-linea" style={{ width: "52%" }} />
        </div>
      ))}
    </div>
  );
}

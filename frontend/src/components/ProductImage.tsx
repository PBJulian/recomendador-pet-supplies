import { useState } from "react";
import { srcSet, imagenEn } from "../format";

type Props = {
  imagen: string | null;
  titulo: string;
  etiqueta?: string;
  /** Anchos a pedir (px); el navegador elige según `sizes`. */
  anchos?: number[];
  sizes?: string;
  prioridad?: boolean;
  className?: string;
};

/** Imagen de producto sobre fondo cálido: carga con fundido, sin saltos de layout y con respaldo si falla. */
export function ProductImage({ imagen, titulo, etiqueta, anchos = [320, 640], sizes = "300px", prioridad, className = "" }: Props) {
  const [estado, setEstado] = useState<"cargando" | "lista" | "error">("cargando");
  const sinImagen = !imagen || estado === "error";
  return (
    <div className={`imagen ${estado === "cargando" && !sinImagen ? "imagen--cargando" : ""} ${className}`}>
      {sinImagen ? (
        <span className="imagen__vacia">{etiqueta || "Sin imagen"}</span>
      ) : (
        <img
          src={imagenEn(imagen, anchos[0])}
          srcSet={srcSet(imagen, anchos)}
          sizes={sizes}
          alt={titulo}
          loading={prioridad ? "eager" : "lazy"}
          decoding="async"
          // @ts-expect-error fetchpriority aún no está tipado en React 19
          fetchpriority={prioridad ? "high" : "auto"}
          referrerPolicy="no-referrer"
          onLoad={() => setEstado("lista")}
          onError={() => setEstado("error")}
        />
      )}
    </div>
  );
}

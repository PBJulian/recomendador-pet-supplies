import { motion } from "motion/react";
import { Link } from "react-router-dom";
import type { Producto } from "../api";
import { formatoPrecio } from "../format";
import { IconoCheck } from "./icons";
import { ProductImage } from "./ProductImage";

const SIZES = "(max-width: 560px) 46vw, (max-width: 1100px) 30vw, 260px";

function Meta({ p }: { p: Producto }) {
  const precio = formatoPrecio(p.precio);
  return (
    <span className="tile__meta">
      {[p.categoria_etiqueta || p.tipo_etiqueta, precio].filter(Boolean).join(" · ")}
    </span>
  );
}

/** Producto en la tienda: imagen protagonista, título y datos alineados. */
export function ProductTile({ p, desde }: { p: Producto; desde?: string }) {
  return (
    <Link to={`/producto/${p.indice}`} state={{ desde }} className="tile">
      <ProductImage imagen={p.imagen} titulo={p.titulo} etiqueta={p.tipo_etiqueta} sizes={SIZES} />
      <h3 className="tile__titulo">{p.titulo}</h3>
      <Meta p={p} />
    </Link>
  );
}

/** Producto seleccionable (flujo de usuario nuevo). */
export function ProductoSeleccionable({
  p,
  elegido,
  bloqueado,
  onAlternar,
}: {
  p: Producto;
  elegido: boolean;
  bloqueado: boolean;
  onAlternar: (p: Producto) => void;
}) {
  const inactivo = bloqueado && !elegido;
  return (
    <button
      type="button"
      className={`tile tile--elegible ${elegido ? "tile--elegido" : ""}`}
      aria-pressed={elegido}
      aria-disabled={inactivo}
      onClick={() => !inactivo && onAlternar(p)}
    >
      <span className="tile__marco">
        <ProductImage imagen={p.imagen} titulo={p.titulo} etiqueta={p.tipo_etiqueta} sizes={SIZES} />
        <motion.span
          className="tile__marca"
          initial={false}
          animate={elegido ? { scale: 1, opacity: 1 } : { scale: 0.6, opacity: 0 }}
          transition={{ type: "spring", stiffness: 520, damping: 30 }}
          aria-hidden="true"
        >
          <IconoCheck />
        </motion.span>
        <span className="tile__anillo" aria-hidden="true" />
      </span>
      <span className="tile__titulo">{p.titulo}</span>
      <Meta p={p} />
    </button>
  );
}

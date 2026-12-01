import { motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Producto } from "../api";
import { formatoPrecio } from "../format";
import { IconoFlecha, IconoFlechaIzq } from "./icons";
import { ProductImage } from "./ProductImage";
import { EASE } from "./Reveal";
import "./tienda-extra.css";

export type ItemFila = { p: Producto; nota?: ReactNode; etiqueta?: string };

/** Carril horizontal de productos con flechas (escritorio) y deslizamiento (móvil). */
export function FilaProductos({ items, cargando, compacta }: { items: ItemFila[]; cargando?: boolean; compacta?: boolean }) {
  const carril = useRef<HTMLUListElement>(null);
  const [lim, setLim] = useState({ izq: false, der: false });
  const medir = useCallback(() => {
    const c = carril.current;
    if (c) setLim({ izq: c.scrollLeft > 4, der: c.scrollLeft + c.clientWidth < c.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [medir, items.length]);
  const mover = (dir: 1 | -1) => carril.current?.scrollBy({ left: dir * carril.current.clientWidth * 0.85, behavior: "smooth" });

  return (
    <div className={`fila ${compacta ? "fila--compacta" : ""}`}>
      <ul className="fila__carril" ref={carril} onScroll={medir}>
        {cargando
          ? Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="fila__item" aria-hidden="true">
                <div className="imagen imagen--cargando fila__imagen" />
                <div className="esqueleto-linea" style={{ width: "40%", marginTop: 14 }} />
                <div className="esqueleto-linea" style={{ width: "90%" }} />
              </li>
            ))
          : items.map(({ p, nota, etiqueta }, i) => (
              <motion.li
                key={p.indice}
                className="fila__item"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "0px -5% 0px 0px" }}
                transition={{ duration: 0.4, ease: EASE, delay: Math.min(i, 5) * 0.04 }}
              >
                <Link to={`/producto/${p.indice}`} className="fila__enlace">
                  <span className="fila__marco">
                    <ProductImage imagen={p.imagen} titulo={p.titulo} etiqueta={p.tipo_etiqueta} anchos={[320, 480]} sizes={compacta ? "150px" : "220px"} />
                    {etiqueta && <span className="fila__etiqueta">{etiqueta}</span>}
                  </span>
                  <span className="fila__tipo">{p.categoria_etiqueta || p.tipo_etiqueta}</span>
                  <span className="fila__titulo">{p.titulo}</span>
                  {!compacta && <span className="fila__precio">{formatoPrecio(p.precio) ?? "Precio no disponible"}</span>}
                </Link>
                {nota}
              </motion.li>
            ))}
      </ul>
      {!cargando && (lim.izq || lim.der) && (
        <div className="fila__flechas">
          <button type="button" onClick={() => mover(-1)} disabled={!lim.izq} aria-label="Anteriores">
            <IconoFlechaIzq />
          </button>
          <button type="button" onClick={() => mover(1)} disabled={!lim.der} aria-label="Siguientes">
            <IconoFlecha size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

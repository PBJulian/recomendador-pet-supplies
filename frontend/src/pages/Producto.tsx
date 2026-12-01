import { motion } from "motion/react";
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { IconoExterno, IconoFlecha } from "../components/icons";
import { ProductImage } from "../components/ProductImage";
import { ProductTile } from "../components/ProductTile";
import { EASE, Reveal } from "../components/Reveal";
import { EstadoError, TilesEsqueleto } from "../components/States";
import { formatoPrecio } from "../format";
import { registrarVisto } from "../historial";
import { useAsync, useTitulo } from "../hooks";
import { TambienValoraron } from "../components/SeccionesTienda";

function Similares({ id }: { id: number }) {
  const { data, error, recargar } = useAsync((s) => api.similares(id, 8, s), [id]);
  return (
    <section className="seccion seccion--clara" id="similares" aria-labelledby="sim-t">
      <div className="contenedor">
        <Reveal>
          <p className="eyebrow">Descripción parecida</p>
          <h2 id="sim-t" className="h1">
            Productos similares.
          </h2>
          <p className="lead">Ordenados por parecido de texto con este producto: título, características y descripción.</p>
        </Reveal>
        {error ? (
          <EstadoError mensaje={error.message} onReintentar={recargar} />
        ) : !data ? (
          <TilesEsqueleto n={4} />
        ) : (
          <div className="rejilla">
            {data.items.map((it, i) => (
              <Reveal key={it.producto.indice} delay={(i % 4) * 0.06} y={18}>
                <ProductTile p={it.producto} />
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export default function ProductoPagina() {
  const id = Number(useParams().id);
  const { data: p, error, recargar } = useAsync((s) => api.producto(id, s), [id]);
  useTitulo(p?.titulo.slice(0, 60));
  useEffect(() => {
    if (p) registrarVisto(p);
  }, [p]);

  if (!Number.isInteger(id)) return <EstadoError mensaje="El enlace del producto no es válido." />;
  if (error)
    return (
      <div className="contenedor seccion-tienda">
        <EstadoError mensaje={error.message} onReintentar={recargar} />
      </div>
    );

  const precio = p && formatoPrecio(p.precio);
  return (
    <>
      <article className="producto contenedor" aria-busy={!p}>
        <nav className="migas" aria-label="Ubicación">
          <Link to="/tienda">Tienda</Link>
          {p?.tipo && (
            <>
              <IconoFlecha size={11} />
              <Link to={`/tienda?tipo=${encodeURIComponent(p.tipo)}`}>{p.tipo_etiqueta}</Link>
            </>
          )}
          {p?.tipo && p.categoria && (
            <>
              <IconoFlecha size={11} />
              <Link to={`/tienda?tipo=${encodeURIComponent(p.tipo)}&cat=${encodeURIComponent(p.categoria)}`}>{p.categoria_etiqueta}</Link>
            </>
          )}
        </nav>
        <div className="producto__cuerpo">
          <motion.div className="producto__imagen" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, ease: EASE }}>
            {p ? <ProductImage imagen={p.imagen} titulo={p.titulo} etiqueta={p.tipo_etiqueta} anchos={[480, 800, 1100]} sizes="(max-width: 820px) 92vw, 560px" prioridad /> : <div className="imagen imagen--cargando" />}
          </motion.div>
          <div className="producto__texto">
            {p ? (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE, delay: 0.05 }}>
                <p className="eyebrow">{[p.tipo_etiqueta, p.categoria_etiqueta].filter(Boolean).join(" · ")}</p>
                <h1 className="producto__titulo">{p.titulo}</h1>
                {p.tienda && <p className="meta">De {p.tienda}</p>}
                <p className="producto__precio">{precio ?? <span className="producto__sin-precio">Precio no disponible</span>}</p>
                {precio && <p className="nota">Precio según los datos de 2023; puede haber cambiado.</p>}
                {p.resumen && <p className="producto__resumen">{p.resumen}</p>}
                <div className="acciones">
                  <Link to={`/para-ti/resultados?p=${p.indice}`} className="btn btn--primario">
                    Recomiéndame algo así
                  </Link>
                  {p.url_amazon && (
                    <a className="enlace-flecha" href={p.url_amazon} target="_blank" rel="noreferrer">
                      Ver en Amazon <IconoExterno />
                    </a>
                  )}
                </div>
              </motion.div>
            ) : (
              <div aria-hidden="true">
                <div className="esqueleto-linea" style={{ width: "30%" }} />
                <div className="esqueleto-linea esqueleto-linea--alta" style={{ width: "92%" }} />
                <div className="esqueleto-linea esqueleto-linea--alta" style={{ width: "70%" }} />
                <div className="esqueleto-linea" style={{ width: "24%", marginTop: 28 }} />
                <div className="esqueleto-linea" style={{ width: "100%", marginTop: 28 }} />
                <div className="esqueleto-linea" style={{ width: "86%" }} />
              </div>
            )}
          </div>
        </div>
      </article>
      {p && <TambienValoraron id={id} />}
      {p && <Similares id={id} />}
    </>
  );
}

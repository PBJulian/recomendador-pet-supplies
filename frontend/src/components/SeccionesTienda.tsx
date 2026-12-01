// Secciones de tienda en línea (referencia: Amazon / Apple) alimentadas por el recomendador.
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { imagenEn, recortar } from "../format";
import { borrarVistos, quitarVisto, useVistos } from "../historial";
import { useAsync } from "../hooks";
import { FilaProductos } from "./FilaProductos";
import { IconoCerrar } from "./icons";
import { Reveal } from "./Reveal";

/** Ficha de producto: lo que valoraron los clientes a quienes también les gustó este producto. */
export function TambienValoraron({ id }: { id: number }) {
  const { data, error } = useAsync((s) => api.tambien(id, 12, s), [id]);
  if (error || (data && data.length === 0)) return null;
  return (
    <section className="seccion seccion-fila" aria-labelledby="tambien-t">
      <div className="contenedor">
        <Reveal>
          <p className="eyebrow">Clientes con gustos parecidos</p>
          <h2 id="tambien-t" className="h1">
            También valoraron.
          </h2>
          <p className="lead">
            Lo que más gustó a quienes también valoraron bien este producto, según 3.3 millones de valoraciones positivas y el modelo colaborativo de Huella.
          </p>
        </Reveal>
      </div>
      <div className="contenedor contenedor--fila">
        <FilaProductos items={(data ?? []).map((p) => ({ p }))} cargando={!data} />
      </div>
    </section>
  );
}

/** Inicio: recomendaciones a partir de lo que la persona ha abierto en la tienda. */
export function InspiradoEnLoQueViste() {
  const vistos = useVistos();
  const clave = vistos
    .slice(0, 8)
    .map((p) => p.indice)
    .join(",");
  const { data } = useAsync(
    (s) => (clave ? api.recomendarNavegacion(clave.split(",").map(Number), 12, s) : Promise.resolve(null)),
    [clave],
    true,
  );
  return (
    <AnimatePresence>
      {vistos.length > 0 && (
        <motion.section
          className="seccion seccion-fila seccion-fila--inicio"
          aria-labelledby="inspirado-t"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className="contenedor">
            <Reveal>
              <p className="eyebrow">Para ti, mientras navegas</p>
              <h2 id="inspirado-t" className="h1">
                Inspirado en lo que viste.
              </h2>
              <p className="lead">
                Sin cuenta y sin formularios: cada producto que abres afina esta lista. Siete de cada diez vienen de clientes con gustos parecidos y tres, de
                productos con descripción parecida.
              </p>
            </Reveal>
          </div>
          <div className="contenedor contenedor--fila">
            <FilaProductos
              cargando={!data}
              items={(data?.items ?? []).map((it) => ({
                p: it.producto,
                etiqueta: it.motivo === "colaborativo" ? "Clientes parecidos" : "Descripción parecida",
                nota: it.parecido_a && (
                  <Link to={`/producto/${it.parecido_a.indice}`} className="porque">
                    {it.parecido_a.imagen && <img src={imagenEn(it.parecido_a.imagen, 80)} alt="" referrerPolicy="no-referrer" loading="lazy" />}
                    <span>
                      Porque viste <b>{recortar(it.parecido_a.titulo, 34)}</b>
                    </span>
                  </Link>
                ),
              }))}
            />
          </div>
          <div className="contenedor vistos">
            <div className="vistos__cabecera">
              <h3 className="h3">Vistos recientemente</h3>
              <button type="button" className="btn btn--texto" onClick={borrarVistos}>
                Borrar historial
              </button>
            </div>
            <ul className="vistos__lista">
              <AnimatePresence initial={false}>
                {vistos.slice(0, 12).map((p) => (
                  <motion.li key={p.indice} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}>
                    <Link to={`/producto/${p.indice}`} title={p.titulo}>
                      {p.imagen ? <img src={imagenEn(p.imagen, 160)} alt={p.titulo} referrerPolicy="no-referrer" loading="lazy" /> : <span>{p.tipo_etiqueta}</span>}
                    </Link>
                    <button type="button" aria-label={`Quitar ${p.titulo} del historial`} onClick={() => quitarVisto(p.indice)}>
                      <IconoCerrar size={11} />
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            <p className="nota">Tu historial se guarda sólo en este navegador.</p>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

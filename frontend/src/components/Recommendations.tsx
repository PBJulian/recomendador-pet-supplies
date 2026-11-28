import { motion } from "motion/react";
import { Link } from "react-router-dom";
import type { ItemRecomendacion, Producto, Recomendacion } from "../api";
import { formatoPrecio, imagenEn, porcentaje, recortar } from "../format";
import { IconoExterno, IconoFlecha } from "./icons";
import { ProductImage } from "./ProductImage";
import { Reveal } from "./Reveal";

export type Contexto = "perfil" | "nuevo";

/** Texto para personas, construido a partir del motivo real que calcula el modelo. */
export function razon(item: ItemRecomendacion, contexto: Contexto, largo = 58): string {
  if (item.motivo === "colaborativo") return "Clientes con gustos parecidos a los tuyos lo valoran muy bien.";
  if (item.motivo === "contenido") {
    if (item.parecido_a) {
      const nombre = `«${recortar(item.parecido_a.titulo, largo)}»`;
      return contexto === "nuevo" ? `Se parece a ${nombre}, que elegiste.` : `Se parece a ${nombre}, de tu historial.`;
    }
    return "Es muy parecido a lo que ya te gusta.";
  }
  return "Es de los productos mejor valorados por la comunidad.";
}

function Terminos({ terminos }: { terminos: string[] }) {
  if (!terminos.length) return null;
  return (
    <p className="razon__terminos">
      <span>Coincide en</span>
      {terminos.slice(0, 3).map((t) => (
        <em key={t}>{t}</em>
      ))}
    </p>
  );
}

function PesoSenales({ peso }: { peso: number }) {
  return (
    <div className="senales" aria-label={`${porcentaje(peso, 0)} gustos de clientes parecidos, ${porcentaje(1 - peso, 0)} parecido a tu historial`}>
      <div className="senales__barra" aria-hidden="true">
        <motion.span
          initial={{ scaleX: 0 }}
          whileInView={{ scaleX: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
          style={{ width: `${peso * 100}%` }}
        />
      </div>
      <div className="senales__leyenda">
        <span>Clientes con gustos parecidos · {porcentaje(peso, 0)}</span>
        <span>Parecido a tu historial · {porcentaje(1 - peso, 0)}</span>
      </div>
    </div>
  );
}

function Parecido({ p }: { p: Producto }) {
  return (
    <Link to={`/producto/${p.indice}`} className="parecido">
      {p.imagen && <img src={imagenEn(p.imagen, 96)} alt="" referrerPolicy="no-referrer" loading="lazy" />}
      <span>{recortar(p.titulo, 70)}</span>
    </Link>
  );
}

export function MejorOpcion({ item, contexto }: { item: ItemRecomendacion; contexto: Contexto }) {
  const p = item.producto;
  const precio = formatoPrecio(p.precio);
  return (
    <section className="mejor" aria-labelledby="mejor-titulo">
      <Link to={`/producto/${p.indice}`} className="mejor__imagen" aria-label={`Ver ${p.titulo}`} tabIndex={-1}>
        <ProductImage
          imagen={p.imagen}
          titulo={p.titulo}
          etiqueta={p.tipo_etiqueta}
          anchos={[480, 800]}
          sizes="(max-width: 820px) 90vw, 540px"
          prioridad
        />
      </Link>
      <div className="mejor__texto">
        <p className="eyebrow">Tu mejor opción</p>
        <h2 id="mejor-titulo" className="mejor__titulo">
          {p.titulo}
        </h2>
        <p className="meta">
          {[p.tipo_etiqueta, p.categoria_etiqueta, precio].filter(Boolean).join(" · ")}
        </p>
        <div className="razon razon--destacada">
          <h3>Por qué te lo recomendamos</h3>
          <p className="razon__texto">{razon(item, contexto)}</p>
          {item.motivo === "contenido" && item.parecido_a && <Parecido p={item.parecido_a} />}
          <Terminos terminos={item.terminos} />
          {item.peso_colaborativo !== null && <PesoSenales peso={item.peso_colaborativo} />}
        </div>
        <div className="acciones">
          <Link to={`/producto/${p.indice}`} className="btn btn--primario">
            Ver producto
          </Link>
          {p.url_amazon && (
            <a className="enlace-flecha" href={p.url_amazon} target="_blank" rel="noreferrer">
              Ver en Amazon <IconoExterno />
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

function ItemRec({ item, contexto, indice }: { item: ItemRecomendacion; contexto: Contexto; indice: number }) {
  const p = item.producto;
  const precio = formatoPrecio(p.precio);
  return (
    <Reveal delay={(indice % 3) * 0.07} y={20}>
      <article className="rec">
        <Link to={`/producto/${p.indice}`} className="rec__enlace">
          <span className="rec__posicion" aria-label={`Posición ${item.posicion}`}>
            {String(item.posicion).padStart(2, "0")}
          </span>
          <ProductImage imagen={p.imagen} titulo={p.titulo} etiqueta={p.tipo_etiqueta} sizes="(max-width: 560px) 96px, (max-width: 1100px) 30vw, 340px" />
          <h3 className="tile__titulo">{p.titulo}</h3>
          <span className="tile__meta">{[p.categoria_etiqueta || p.tipo_etiqueta, precio].filter(Boolean).join(" · ")}</span>
        </Link>
        <div className="razon">
          <p className="razon__texto">{razon(item, contexto, 38)}</p>
          <Terminos terminos={item.terminos} />
        </div>
      </article>
    </Reveal>
  );
}

export function ListaRecomendaciones({ rec, contexto }: { rec: Recomendacion; contexto: Contexto }) {
  const [primero, ...resto] = rec.items;
  if (!primero) return null;
  return (
    <div>
      <MejorOpcion item={primero} contexto={contexto} />
      {resto.length > 0 && (
        <>
          <Reveal>
            <h2 className="h2 recs__titulo">También te recomendamos</h2>
          </Reveal>
          <div className="recs">
            {resto.map((it, i) => (
              <ItemRec key={it.producto.indice} item={it} contexto={contexto} indice={i} />
            ))}
          </div>
        </>
      )}
      <p className="recs__pie">
        Calculado en {Math.max(1, Math.round(rec.milisegundos))} ms.{" "}
        <Link to="/modelo" className="enlace-flecha">
          Cómo se eligen <IconoFlecha />
        </Link>
      </p>
    </div>
  );
}

export function ResultadosEsqueleto({ texto }: { texto: string }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <p className="analizando">
        <span className="analizando__barra" aria-hidden="true" />
        {texto}
      </p>
      <div className="mejor mejor--esqueleto" aria-hidden="true">
        <div className="imagen imagen--cargando" />
        <div className="mejor__texto">
          <div className="esqueleto-linea" style={{ width: "30%" }} />
          <div className="esqueleto-linea esqueleto-linea--alta" style={{ width: "90%" }} />
          <div className="esqueleto-linea esqueleto-linea--alta" style={{ width: "62%" }} />
          <div className="esqueleto-linea" style={{ width: "40%" }} />
          <div className="esqueleto-linea" style={{ width: "80%", marginTop: 24 }} />
        </div>
      </div>
      <div className="recs" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="rec rec--esqueleto" style={{ animationDelay: `${(i % 3) * 100}ms` }}>
            <div className="imagen imagen--cargando" />
            <div className="esqueleto-linea" style={{ width: "88%" }} />
            <div className="esqueleto-linea" style={{ width: "46%" }} />
          </div>
        ))}
      </div>
    </div>
  );
}

import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Producto } from "../api";
import { IconoFlecha, IconoFlechaIzq } from "../components/icons";
import { ProductImage } from "../components/ProductImage";
import { EASE, Reveal } from "../components/Reveal";
import { ScrollText } from "../components/ScrollText";
import { InspiradoEnLoQueViste } from "../components/SeccionesTienda";
import { Titular } from "../components/Titular";
import { formatoPrecio, miles } from "../format";
import { useAsync, useTitulo } from "../hooks";

const entrada = (delay: number) => ({
  initial: { opacity: 0, y: 26 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.5, ease: EASE, delay: delay * 0.5 },
});

type Vitrina = { n: number; tipos: { clave: string; etiqueta: string; n: number }[]; populares: Record<string, Producto[]> };

async function cargarVitrina(signal: AbortSignal): Promise<Vitrina> {
  const resumen = await api.resumen(signal);
  const pares = await Promise.all(
    resumen.tipos.map(async (t) => [t.clave, (await api.productos({ tipo: t.clave, limite: 4 }, signal)).items] as const),
  );
  return { n: resumen.n_productos, tipos: resumen.tipos, populares: Object.fromEntries(pares) };
}

function Galeria({ productos }: { productos: Producto[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const reducir = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const crece = useTransform(scrollYProgress, [0, 0.4], [0.9, 1]);
  const velocidades = [40, 90, 130, 80, 50];
  const ys = [
    useTransform(scrollYProgress, [0, 1], [velocidades[0], -velocidades[0]]),
    useTransform(scrollYProgress, [0, 1], [velocidades[1], -velocidades[1]]),
    useTransform(scrollYProgress, [0, 1], [velocidades[2], -velocidades[2]]),
    useTransform(scrollYProgress, [0, 1], [velocidades[3], -velocidades[3]]),
    useTransform(scrollYProgress, [0, 1], [velocidades[4], -velocidades[4]]),
  ];
  return (
    <motion.div ref={ref} className="galeria contenedor" style={{ scale: reducir ? 1 : crece }}>
      {productos.slice(0, 5).map((p, i) => (
        <motion.div
          key={p.indice}
          className={`galeria__item galeria__item--${i + 1}`}
          style={{ y: reducir ? 0 : ys[i] }}
        >
          <motion.div
            initial={{ opacity: 0, y: 70, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.6, ease: EASE, delay: 0.2 + Math.abs(i - 2) * 0.05 }}
          >
            <Link to={`/producto/${p.indice}`} aria-label={p.titulo}>
              <ProductImage imagen={p.imagen} titulo={p.titulo} etiqueta={p.tipo_etiqueta} anchos={[320, 640]} sizes="(max-width: 820px) 33vw, 260px" prioridad={i === 2} />
            </Link>
          </motion.div>
        </motion.div>
      ))}
    </motion.div>
  );
}

function PorMascota({ v }: { v: Vitrina }) {
  const [activo, setActivo] = useState(v.tipos[0]?.clave ?? "");
  const vista = v.populares[activo]?.[0];
  return (
    <section className="seccion" aria-labelledby="mascotas-t">
      <div className="contenedor">
        <Reveal>
          <p className="eyebrow">Explora</p>
          <Titular as="h2" id="mascotas-t" className="h1" texto="Para cada compañero." />
        </Reveal>
        <div className="mascotas">
          <ul className="mascotas__lista">
            {v.tipos.map((t, i) => (
              <li key={t.clave}>
                <Reveal delay={i * 0.05} y={16}>
                  <Link
                    to={`/tienda?tipo=${encodeURIComponent(t.clave)}`}
                    className="fila-tipo"
                    onMouseEnter={() => setActivo(t.clave)}
                    onFocus={() => setActivo(t.clave)}
                  >
                    <span className="fila-tipo__nombre">{t.etiqueta}</span>
                    <span className="fila-tipo__n">{miles(t.n)} productos</span>
                    <span className="fila-tipo__flecha">
                      <IconoFlecha size={18} />
                    </span>
                  </Link>
                </Reveal>
              </li>
            ))}
          </ul>
          <div className="mascotas__vista" aria-hidden="true">
            <AnimatePresence mode="wait">
              {vista && (
                <motion.div
                  key={activo}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  <ProductImage imagen={vista.imagen} titulo="" anchos={[480, 800]} sizes="460px" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}

function MasValorados({ productos }: { productos: Producto[] }) {
  const carril = useRef<HTMLUListElement>(null);
  const [limites, setLimites] = useState({ izq: false, der: true });
  const medir = useCallback(() => {
    const c = carril.current;
    if (c) setLimites({ izq: c.scrollLeft > 4, der: c.scrollLeft + c.clientWidth < c.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [medir, productos.length]);
  const mover = (dir: 1 | -1) => {
    const c = carril.current;
    if (c) c.scrollBy({ left: dir * c.clientWidth * 0.8, behavior: "smooth" });
  };
  return (
    <section className="seccion seccion--clara" aria-labelledby="valorados-t">
      <div className="contenedor">
        <Reveal>
          <p className="eyebrow">En la tienda</p>
        </Reveal>
        <Titular as="h2" id="valorados-t" className="h1" texto="Los más valorados." />
      </div>
      <ul className="carrusel lineup" ref={carril} onScroll={medir} tabIndex={-1}>
        {productos.map((p, i) => {
          const precio = formatoPrecio(p.precio);
          return (
            <li key={p.indice} className="lineup__item">
              <Reveal delay={Math.min(i, 3) * 0.08} y={36}>
                <Link to={`/producto/${p.indice}`} className="lineup__imagen" tabIndex={-1} aria-hidden="true">
                  <ProductImage imagen={p.imagen} titulo="" etiqueta={p.tipo_etiqueta} sizes="360px" />
                </Link>
                <div className="lineup__texto">
                  <p className="lineup__tipo">{p.tipo_etiqueta}</p>
                  <h3 className="lineup__titulo">{p.titulo}</h3>
                  <p className="lineup__precio">{precio ?? "Precio no disponible"}</p>
                  <div className="lineup__acciones">
                    <Link to={`/producto/${p.indice}`} className="btn btn--primario btn--chico">
                      Más información
                    </Link>
                    <a className="enlace-flecha" href={`https://www.amazon.com/dp/${p.asin}`} target="_blank" rel="noreferrer">
                      Ver en Amazon <IconoFlecha size={12} />
                    </a>
                  </div>
                </div>
              </Reveal>
            </li>
          );
        })}
      </ul>
      <div className="contenedor carrusel__flechas">
        <button type="button" onClick={() => mover(-1)} disabled={!limites.izq} aria-label="Anteriores">
          <IconoFlechaIzq />
        </button>
        <button type="button" onClick={() => mover(1)} disabled={!limites.der} aria-label="Siguientes">
          <IconoFlecha size={16} />
        </button>
      </div>
    </section>
  );
}

const PASOS = [
  { t: "Elige lo que te gusta", d: "Marca algunos productos que ya conoces, o prueba con el perfil de otro cliente. Sin registro y sin formularios." },
  { t: "Buscamos patrones", d: "Comparamos tus gustos con los de miles de clientes y con la descripción de cada producto del catálogo." },
  { t: "Te explicamos el porqué", d: "Recibes tus recomendaciones y, junto a cada una, la razón real por la que aparece." },
];

export default function Home() {
  useTitulo();
  const { data, error } = useAsync(cargarVitrina, []);
  const hero = data ? ["Dogs", "Cats", "Fish & Aquatic Pets", "Birds", "Small Animals"].map((t) => data.populares[t]?.[0]).filter(Boolean) : [];
  const valorados = data ? Object.values(data.populares).flatMap((l) => l.slice(0, 2)).slice(0, 10) : [];

  return (
    <>
      <section className="hero">
        <div className="contenedor hero__texto">
          <motion.p className="eyebrow" {...entrada(0.05)}>
            Recomendaciones para tu mascota
          </motion.p>
          <Titular as="h1" className="display" cuando="carga" retraso={0.1} texto="Encuentra lo que tu mascota va a amar." suave="Y entiende por qué." />
          <motion.p className="lead" {...entrada(0.22)}>
            {data ? `Entre ${miles(data.n)} productos` : "Entre decenas de miles de productos"}, Huella aprende de miles de clientes y de lo que tú
            eliges para mostrarte lo que de verdad va contigo.
          </motion.p>
          <motion.div className="acciones acciones--centro" {...entrada(0.3)}>
            <Link to="/para-ti" className="btn btn--primario btn--grande">
              Obtener recomendaciones
            </Link>
            <Link to="/tienda" className="enlace-flecha enlace-flecha--grande">
              Explorar la tienda <IconoFlecha />
            </Link>
          </motion.div>
        </div>
        {hero.length >= 3 ? (
          <Galeria productos={hero} />
        ) : (
          <div className="galeria contenedor galeria--vacia" aria-hidden={!error}>
            {error && <p className="meta">No pudimos cargar el catálogo. Inténtalo de nuevo en un momento.</p>}
          </div>
        )}
      </section>

      <InspiradoEnLoQueViste />

      <section className="seccion" aria-labelledby="como-t">
        <div className="contenedor">
          <Reveal>
            <p className="eyebrow">Cómo funciona</p>
            <ScrollText id="como-t" className="h1 titular-ancho" texto="Tres pasos. Sin registro. Con la razón de cada recomendación." />
          </Reveal>
          <ol className="pasos">
            {PASOS.map((p, i) => (
              <li key={p.t} className="paso">
                <Reveal delay={i * 0.1}>
                  <span className="paso__n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className="h3">{p.t}</h3>
                  <p>{p.d}</p>
                </Reveal>
              </li>
            ))}
          </ol>
          <Reveal>
            <Link to="/modelo" className="enlace-flecha enlace-flecha--grande">
              Conoce el modelo y sus resultados <IconoFlecha />
            </Link>
          </Reveal>
        </div>
      </section>

      {data && <PorMascota v={data} />}
      {valorados.length > 0 && <MasValorados productos={valorados} />}

      <section className="cierre" aria-labelledby="cierre-t">
        <div className="contenedor">
          <Reveal>
            <Titular as="h2" id="cierre-t" className="display display--medio" texto="Empieza con un producto." />
            <p className="lead lead--claro">Elige uno que ya conozcas y te mostramos qué más le podría gustar a tu mascota.</p>
            <div className="acciones acciones--centro">
              <Link to="/para-ti" className="btn btn--claro btn--grande">
                Elegir mis productos
              </Link>
              <Link to="/para-ti/perfiles" className="enlace-flecha enlace-flecha--claro enlace-flecha--grande">
                Probar con un perfil <IconoFlecha />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}

// Búsqueda instantánea desde cualquier página (referencia: el buscador de apple.com).
// Abre con el icono de la barra, con "/" o con ⌘K / Ctrl+K.
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, type Producto } from "../api";
import { formatoPrecio, imagenEn, miles } from "../format";
import { useVistos } from "../historial";
import { useAsync, useDebounced } from "../hooks";
import { sinAcentos, traducir } from "../traduccion";
import { IconoBuscar, IconoCerrar, IconoFlecha } from "./icons";
import { EASE } from "./Reveal";
import "./tienda-extra.css";

type Entrada = { clave: string; ruta: string; tipo: "producto" | "categoria" | "enlace"; p?: Producto; texto: string; detalle?: string };

const RAPIDOS: { t: string; ruta: string }[] = [
  { t: "Juguetes para perro", ruta: "/tienda?tipo=Dogs&cat=Toys" },
  { t: "Arena para gato", ruta: "/tienda?tipo=Cats&cat=Litter+%26+Housebreaking" },
  { t: "Filtros de acuario", ruta: "/tienda?tipo=Fish+%26+Aquatic+Pets&cat=Aquarium+Pumps+%26+Filters" },
  { t: "Premios y snacks para perro", ruta: "/tienda?tipo=Dogs&cat=Treats" },
  { t: "Recomendaciones para ti", ruta: "/para-ti" },
  { t: "Mapa del catálogo", ruta: "/mapa" },
];

async function cargarCategorias(s: AbortSignal) {
  const r = await api.resumen(s);
  const listas = await Promise.all(r.tipos.map(async (t) => ({ t, cats: await api.categorias(t.clave, s) })));
  return listas.flatMap(({ t, cats }) =>
    cats.map((c) => ({ tipo: t.clave, tipoEt: t.etiqueta, cat: c.clave, catEt: c.etiqueta, n: c.n, busqueda: sinAcentos(`${c.etiqueta} ${t.etiqueta}`) })),
  );
}

function Resaltado({ texto, terminos }: { texto: string; terminos: string[] }) {
  if (!terminos.length) return <>{texto}</>;
  const re = new RegExp(`(${terminos.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  return (
    <>
      {texto.split(re).map((parte, i) => (i % 2 ? <b key={i}>{parte}</b> : <Fragment key={i}>{parte}</Fragment>))}
    </>
  );
}

export function BuscadorGlobal({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const [q, setQ] = useState("");
  const [activo, setActivo] = useState(-1);
  const entrada = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const vistos = useVistos();
  const diferido = useDebounced(q.trim(), 140);
  const traducida = diferido ? traducir(diferido) : null;
  const consulta = traducida ?? diferido;

  const categorias = useAsync(cargarCategorias, [abierto && "si"]);
  const productos = useAsync(
    (s) => (consulta.length > 1 ? api.productos({ q: consulta, limite: 6 }, s) : Promise.resolve(null)),
    [consulta],
    true,
  );

  useEffect(() => onCerrar(), [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!abierto) return;
    setQ("");
    setActivo(-1);
    document.documentElement.classList.add("sin-scroll");
    const t = setTimeout(() => entrada.current?.focus(), 60);
    return () => {
      clearTimeout(t);
      document.documentElement.classList.remove("sin-scroll");
    };
  }, [abierto]);

  const entradas: Entrada[] = useMemo(() => {
    if (!diferido) {
      return [
        ...vistos.slice(0, 4).map((p) => ({ clave: `v${p.indice}`, ruta: `/producto/${p.indice}`, tipo: "producto" as const, p, texto: p.titulo })),
        ...RAPIDOS.map((r) => ({ clave: r.ruta, ruta: r.ruta, tipo: "enlace" as const, texto: r.t })),
      ];
    }
    const palabras = sinAcentos(diferido).split(/\s+/).filter(Boolean);
    const cats = (categorias.data ?? [])
      .filter((c) => palabras.every((w) => c.busqueda.includes(w)))
      .sort((a, b) => b.n - a.n)
      .slice(0, 4)
      .map((c) => ({
        clave: `c${c.tipo}${c.cat}`,
        ruta: `/tienda?tipo=${encodeURIComponent(c.tipo)}&cat=${encodeURIComponent(c.cat)}`,
        tipo: "categoria" as const,
        texto: c.catEt,
        detalle: `${c.tipoEt} · ${miles(c.n)} productos`,
      }));
    const prods = (productos.data?.items ?? []).map((p) => ({
      clave: `p${p.indice}`,
      ruta: `/producto/${p.indice}`,
      tipo: "producto" as const,
      p,
      texto: p.titulo,
    }));
    return [...prods, ...cats];
  }, [diferido, vistos, categorias.data, productos.data]);

  useEffect(() => setActivo(-1), [diferido]);

  const irATienda = () => consulta && navigate(`/tienda?q=${encodeURIComponent(consulta)}`);
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActivo((a) => Math.min(entradas.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActivo((a) => Math.max(-1, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activo >= 0 && entradas[activo]) navigate(entradas[activo].ruta);
      else irATienda();
    } else if (e.key === "Escape") onCerrar();
  };

  const terminos = consulta.split(/\s+/).filter((t) => t.length > 1);
  const total = productos.data?.total;
  const grupo = (tipo: Entrada["tipo"]) => entradas.map((e, i) => ({ e, i })).filter(({ e }) => e.tipo === tipo);
  const fila = ({ e, i }: { e: Entrada; i: number }) => (
    <li key={e.clave}>
      <button
        type="button"
        className={`buscador__fila ${activo === i ? "buscador__fila--activa" : ""}`}
        onMouseEnter={() => setActivo(i)}
        onClick={() => navigate(e.ruta)}
      >
        {e.p ? (
          <span className="buscador__mini">{e.p.imagen && <img src={imagenEn(e.p.imagen, 96)} alt="" referrerPolicy="no-referrer" />}</span>
        ) : (
          <span className="buscador__icono-fila">
            <IconoFlecha size={12} />
          </span>
        )}
        <span className="buscador__texto">
          <span className="buscador__titulo">{e.p ? <Resaltado texto={e.texto} terminos={terminos} /> : e.texto}</span>
          {e.p ? (
            <small>{[e.p.categoria_etiqueta || e.p.tipo_etiqueta, formatoPrecio(e.p.precio)].filter(Boolean).join(" · ")}</small>
          ) : (
            e.detalle && <small>{e.detalle}</small>
          )}
        </span>
      </button>
    </li>
  );

  return (
    <AnimatePresence>
      {abierto && (
        <>
          <motion.div className="buscador__fondo" onClick={onCerrar} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
          <motion.div
            className="buscador"
            role="dialog"
            aria-modal="true"
            aria-label="Buscar en Huella"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10, transition: { duration: 0.15 } }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            <div className="contenedor buscador__interior">
              <div className="buscador__campo">
                <IconoBuscar size={22} />
                <input
                  ref={entrada}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={teclas}
                  placeholder="Buscar en Huella"
                  aria-label="Buscar en Huella"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="buscador-lista"
                />
                <button type="button" className="buscador__cerrar" onClick={onCerrar} aria-label="Cerrar búsqueda">
                  <IconoCerrar size={16} />
                </button>
              </div>

              <div className="buscador__resultados" id="buscador-lista">
                {!diferido ? (
                  <div className="buscador__columnas">
                    {grupo("producto").length > 0 && (
                      <div>
                        <p className="buscador__grupo">Vistos recientemente</p>
                        <ul>{grupo("producto").map(fila)}</ul>
                      </div>
                    )}
                    <div>
                      <p className="buscador__grupo">Enlaces rápidos</p>
                      <ul>{grupo("enlace").map(fila)}</ul>
                    </div>
                  </div>
                ) : (
                  <>
                    {traducida && (
                      <p className="buscador__aviso">
                        El catálogo está en inglés: buscamos <b>«{traducida}»</b>.
                      </p>
                    )}
                    <div className="buscador__columnas buscador__columnas--resultados">
                      <div>
                        <p className="buscador__grupo">Productos</p>
                        {grupo("producto").length ? (
                          <ul>{grupo("producto").map(fila)}</ul>
                        ) : (
                          <p className="buscador__vacio">{productos.loading ? "Buscando…" : "Sin productos con esas palabras."}</p>
                        )}
                      </div>
                      {grupo("categoria").length > 0 && (
                        <div>
                          <p className="buscador__grupo">Categorías</p>
                          <ul>{grupo("categoria").map(fila)}</ul>
                        </div>
                      )}
                    </div>
                    {total !== undefined && total > 0 && (
                      <button type="button" className="enlace-flecha buscador__todos" onClick={irATienda}>
                        Ver los {miles(total)} resultados en la tienda <IconoFlecha />
                      </button>
                    )}
                  </>
                )}
              </div>
              <p className="buscador__teclas" aria-hidden="true">
                <kbd>↑</kbd>
                <kbd>↓</kbd> para moverte · <kbd>↵</kbd> para abrir · <kbd>esc</kbd> para cerrar
              </p>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/** Atajos de teclado globales para abrir el buscador. */
export function useAtajoBuscar(abrir: () => void) {
  useEffect(() => {
    const al = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const escribiendo = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !escribiendo)) {
        e.preventDefault();
        abrir();
      }
    };
    window.addEventListener("keydown", al);
    return () => window.removeEventListener("keydown", al);
  }, [abrir]);
}

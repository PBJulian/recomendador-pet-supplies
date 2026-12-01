import { AnimatePresence, motion } from "motion/react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type Perfil, type Recomendacion } from "../api";
import { COLORES_TIPO, Galaxia, type Arco, type Escena } from "../components/mapa/Galaxia";
import { EASE } from "../components/Reveal";
import { catalogo, mapa, regiones, vecinosDe, vocabulario, type Catalogo } from "../estatico/datos";
import { formatoPrecio, imagenEn, miles, recortar } from "../format";
import { useTitulo } from "../hooks";
import { MAX_SELECCION, useSeleccion } from "../seleccion";
import "./mapa.css";

const COLOR_HISTORIAL = "#F2C6A0";
const COLOR_COLAB = "#7FC4FF";
const COLOR_CONTENIDO = "#FFD479";

type Modo = "explorar" | "perfiles" | "seleccion";
type Hover = { i: number; x: number; y: number } | null;

export default function Mapa() {
  useTitulo("Mapa del catálogo");
  const lienzo = useRef<HTMLCanvasElement>(null);
  const capa = useRef<HTMLCanvasElement>(null);
  const galaxia = useRef<Galaxia | null>(null);
  const [cat, setCat] = useState<Catalogo>();
  const [error, setError] = useState<string>();
  const [hover, setHover] = useState<Hover>(null);
  const [modo, setModo] = useState<Modo>("explorar");
  const [ocultos, setOcultos] = useState<Set<number>>(new Set());
  const [elegido, setElegido] = useState<number | null>(null);
  const [escena, setEscena] = useState<Escena | null>(null);
  const modoRef = useRef(modo);
  modoRef.current = modo;
  const sel = useSeleccion();
  const selRef = useRef(sel);
  selRef.current = sel;

  // Carga de datos y arranque del motor.
  useEffect(() => {
    let vivo = true;
    Promise.all([mapa(), catalogo(), regiones()])
      .then(([m, c, regs]) => {
        if (!vivo || !lienzo.current || !capa.current) return;
        try {
          const g = new Galaxia(lienzo.current, capa.current, { pos: m.pos, tipo: c.tipoCod, popularidad: c.popularidad });
          const etiquetaCat = new Map(c.categorias.map((x) => [x.clave, x.etiqueta]));
          g.ponerEtiquetas(
            regs
              .filter((r) => r.compacidad >= 0.55)
              .sort((a, b) => b.n - a.n)
              .map((r) => ({ x: r.x, y: r.y, texto: etiquetaCat.get(r.categoria) ?? r.categoria, color: COLORES_TIPO[Math.max(0, c.indiceTipo(r.tipo))] })),
          );
          g.onHover = (i, x, y) => setHover(i === null ? null : { i, x, y });
          g.onClick = (i) => {
            if (i === null) return;
            if (modoRef.current === "seleccion") {
              const s = selRef.current;
              if (!s.ids.has(i) && s.lleno) return;
              s.alternar(c.producto(i));
            } else {
              setModo("explorar");
              setElegido(i);
            }
          };
          galaxia.current = g;
          setCat(c);
        } catch {
          setError("Tu navegador no tiene WebGL activado, y el mapa lo necesita para dibujar 98 121 puntos.");
        }
      })
      .catch(() => vivo && setError("No pudimos cargar el mapa. Revisa tu conexión e inténtalo de nuevo."));
    return () => {
      vivo = false;
      galaxia.current?.destruir();
      galaxia.current = null;
    };
  }, []);

  useEffect(() => {
    galaxia.current?.tiposVisibles(Array.from({ length: 8 }, (_, t) => !ocultos.has(t)));
  }, [ocultos, cat]);
  useEffect(() => {
    galaxia.current?.ponerEscena(escena);
  }, [escena]);
  useEffect(() => {
    galaxia.current?.elegir(modo === "explorar" ? elegido : null);
  }, [elegido, modo]);

  const conteos = useMemo(() => {
    if (!cat) return [];
    const n = new Array(8).fill(0);
    for (let i = 0; i < cat.n; i++) n[cat.tipoCod[i] < 0 ? 7 : cat.tipoCod[i]]++;
    return n as number[];
  }, [cat]);

  const alternarTipo = (t: number) =>
    setOcultos((prev) => {
      const visibles = Array.from({ length: 7 }, (_, k) => k).filter((k) => !prev.has(k));
      // primer clic: aísla ese tipo; después, alterna
      if (visibles.length === 7) return new Set([0, 1, 2, 3, 4, 5, 6, 7].filter((k) => k !== t));
      const n = new Set(prev);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n.size >= 8 ? new Set() : n;
    });

  return (
    <section className="mapa" aria-label="Mapa del catálogo">
      <div className="mapa__lienzo">
        <canvas ref={lienzo} aria-hidden="true" />
        <canvas ref={capa} className="mapa__capa" role="img" aria-label="Mapa interactivo de 98 121 productos agrupados por parecido" />
      </div>

      <motion.header className="mapa__cabecera" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.2 }}>
        <p className="eyebrow">Mapa del catálogo</p>
        <h1 className="mapa__titulo">
          {miles(98121)} productos. <span>Así los ve el modelo.</span>
        </h1>
        <p className="mapa__bajada">
          Cada punto es un producto. Quedan cerca cuando el modelo híbrido los considera parecidos: 70 % por lo que valoran las mismas personas, 30 % por
          su descripción.
        </p>
      </motion.header>

      {cat && (
        <div className="mapa__leyenda" role="group" aria-label="Tipos de mascota">
          {cat.tipos.map((t, k) => (
            <button key={t.clave} type="button" aria-pressed={!ocultos.has(k)} onClick={() => alternarTipo(k)}>
              <i style={{ background: COLORES_TIPO[k] }} />
              {t.etiqueta}
              <small>{miles(conteos[k] ?? 0)}</small>
            </button>
          ))}
          {ocultos.size > 0 && (
            <button type="button" className="mapa__todos" onClick={() => setOcultos(new Set())}>
              Ver todos
            </button>
          )}
        </div>
      )}

      {cat && (
        <div className="mapa__zoom">
          <button type="button" aria-label="Acercar" onClick={() => galaxia.current?.zoom(1.8)}>
            +
          </button>
          <button type="button" aria-label="Alejar" onClick={() => galaxia.current?.zoom(1 / 1.8)}>
            −
          </button>
          <button type="button" aria-label="Ver todo el mapa" onClick={() => galaxia.current?.encuadrar([])}>
            ⤢
          </button>
        </div>
      )}

      {cat && (
        <Panel
          cat={cat}
          modo={modo}
          setModo={setModo}
          elegido={elegido}
          setElegido={setElegido}
          setEscena={setEscena}
          galaxia={galaxia}
        />
      )}

      <AnimatePresence>
        {!cat && !error && (
          <motion.div className="mapa__carga" exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
            <span className="mapa__pulso" />
            Ubicando {miles(98121)} productos…
          </motion.div>
        )}
      </AnimatePresence>
      {error && <div className="mapa__carga mapa__carga--error">{error}</div>}

      {cat && hover && <Tooltip cat={cat} h={hover} />}
    </section>
  );
}

function Tooltip({ cat, h }: { cat: Catalogo; h: NonNullable<Hover> }) {
  const p = cat.producto(h.i);
  const derecha = h.x > window.innerWidth - 340;
  return (
    <div className="mapa__tooltip" style={{ left: derecha ? h.x - 296 : h.x + 18, top: Math.max(8, h.y - 40) }}>
      {p.imagen && <img src={imagenEn(p.imagen, 160)} alt="" referrerPolicy="no-referrer" />}
      <div>
        <strong>{recortar(p.titulo, 80)}</strong>
        <span>
          <i style={{ background: COLORES_TIPO[cat.tipoCod[h.i] < 0 ? 7 : cat.tipoCod[h.i]] }} />
          {[p.tipo_etiqueta, p.categoria_etiqueta].filter(Boolean).join(" · ")}
        </span>
        {formatoPrecio(p.precio) && <span>{formatoPrecio(p.precio)}</span>}
      </div>
    </div>
  );
}

// --- Panel lateral -----------------------------------------------------------------------------
type PanelProps = {
  cat: Catalogo;
  modo: Modo;
  setModo: (m: Modo) => void;
  elegido: number | null;
  setElegido: (i: number | null) => void;
  setEscena: (e: Escena | null) => void;
  galaxia: RefObject<Galaxia | null>;
};

function Panel(props: PanelProps) {
  const { modo, setModo } = props;
  const sel = useSeleccion();
  const pestañas: { m: Modo; t: string }[] = [
    { m: "explorar", t: "Explorar" },
    { m: "perfiles", t: "Clientes reales" },
    { m: "seleccion", t: `Tu selección${sel.items.length ? ` · ${sel.items.length}` : ""}` },
  ];
  return (
    <motion.aside className="mapa__panel" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.5 }}>
      <div className="mapa__pestanas" role="tablist">
        {pestañas.map((p) => (
          <button key={p.m} role="tab" aria-selected={modo === p.m} onClick={() => setModo(p.m)}>
            {modo === p.m && <motion.span layoutId="mapa-pes" className="mapa__pes-activa" transition={{ type: "spring", stiffness: 520, damping: 38 }} />}
            <span>{p.t}</span>
          </button>
        ))}
      </div>
      <div className="mapa__panel-cuerpo">
        {modo === "explorar" && <Explorar {...props} />}
        {modo === "perfiles" && <Perfiles {...props} />}
        {modo === "seleccion" && <Seleccion {...props} />}
      </div>
    </motion.aside>
  );
}

function Explorar({ cat, elegido, setElegido, setEscena, galaxia }: PanelProps) {
  const [q, setQ] = useState("");
  const [vecinos, setVecinos] = useState<{ j: number; sim: number; terminos: string[] }[]>([]);
  const sel = useSeleccion();

  const coincidencias = useMemo(() => {
    const tokens = q.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
    if (!tokens.length) return [];
    const r: number[] = [];
    for (let i = 0; i < cat.n; i++) if (tokens.every((t) => cat.titulosMin[i].includes(t))) r.push(i);
    return r;
  }, [q, cat]);

  useEffect(() => {
    if (elegido === null) return setVecinos([]);
    let vivo = true;
    Promise.all([vecinosDe(elegido), vocabulario()]).then(([vs, vocab]) => {
      if (!vivo) return;
      setVecinos(vs.slice(0, 8).map((v) => ({ j: v.j, sim: v.sim, terminos: v.terminos.slice(0, 3).map(([t]) => vocab[t]) })));
    });
    return () => {
      vivo = false;
    };
  }, [elegido]);

  // escena: coincidencias de búsqueda y/o vecinos del producto elegido
  useEffect(() => {
    const arcos: Arco[] = elegido === null ? [] : vecinos.map((v, n) => ({ desde: elegido, hasta: v.j, color: COLOR_CONTENIDO, retraso: n * 0.07 }));
    const destacados = vecinos.map((v, n) => ({ i: v.j, color: COLOR_CONTENIDO, retraso: 0.4 + n * 0.07 }));
    if (!arcos.length && !coincidencias.length) return setEscena(null);
    setEscena({ historial: [], destacados, arcos, coincidencias: coincidencias.slice(0, 6000) });
  }, [vecinos, elegido, coincidencias, setEscena]);

  useEffect(() => {
    if (!coincidencias.length) return;
    const t = setTimeout(() => galaxia.current?.encuadrar(coincidencias, 1000, 0.12), 350);
    return () => clearTimeout(t);
  }, [coincidencias, galaxia]);
  useEffect(() => {
    if (elegido !== null && vecinos.length) galaxia.current?.encuadrar([elegido, ...vecinos.map((v) => v.j)], 1000, 0.35);
  }, [vecinos, elegido, galaxia]);
  useEffect(() => () => setEscena(null), [setEscena]);

  const p = elegido !== null ? cat.producto(elegido) : null;
  const regionesHit = useMemo(() => {
    const n = new Array(8).fill(0);
    coincidencias.forEach((i) => n[cat.tipoCod[i] < 0 ? 7 : cat.tipoCod[i]]++);
    return n
      .map((x, k) => ({ k, x }))
      .filter((o) => o.x > 0)
      .sort((a, b) => b.x - a.x)
      .slice(0, 3);
  }, [coincidencias, cat]);

  return (
    <>
      <label className="mapa__buscar">
        <span className="solo-lectores">Buscar en el mapa</span>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setElegido(null);
          }}
          placeholder="Busca y mira dónde vive: catnip, leash, aquarium…"
        />
        {q && (
          <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ("")}>
            ×
          </button>
        )}
      </label>
      {q.trim().length > 1 && (
        <p className="mapa__dato">
          {coincidencias.length ? (
            <>
              <strong>{miles(coincidencias.length)}</strong> productos.{" "}
              {regionesHit.map((r, n) => (
                <span key={r.k}>
                  {n > 0 && " · "}
                  <i style={{ background: COLORES_TIPO[r.k] }} />
                  {r.k < 7 ? cat.tipos[r.k].etiqueta : "Otros"} {Math.round((r.x / coincidencias.length) * 100)} %
                </span>
              ))}
            </>
          ) : (
            "Ningún título contiene esas palabras (el catálogo está en inglés)."
          )}
        </p>
      )}

      {!p && !q && (
        <div className="mapa__guia">
          <p>
            <b>Arrastra</b> para moverte, <b>rueda o pellizco</b> para acercarte y <b>pasa el cursor</b> sobre los puntos.
          </p>
          <p>
            <b>Haz clic en un producto</b> y verás sus vecinos de texto, los mismos que usa el recomendador cuando alguien empieza sin historial.
          </p>
          <p className="mapa__nota">
            Fíjate en cómo los juguetes de perro y de gato quedan en islas distintas aunque sus descripciones se parezcan: eso lo aporta la parte colaborativa.
          </p>
        </div>
      )}

      {p && (
        <motion.div className="mapa__ficha" key={p.indice} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
          <div className="mapa__ficha-cab">
            {p.imagen && <img src={imagenEn(p.imagen, 240)} alt="" referrerPolicy="no-referrer" />}
            <div>
              <strong>{recortar(p.titulo, 90)}</strong>
              <span>{[p.tipo_etiqueta, p.categoria_etiqueta].filter(Boolean).join(" · ")}</span>
              {formatoPrecio(p.precio) && <span>{formatoPrecio(p.precio)}</span>}
            </div>
          </div>
          <div className="mapa__acciones">
            <Link to={`/producto/${p.indice}`} className="btn btn--primario btn--chico">
              Ver producto
            </Link>
            <button type="button" className="btn btn--chico mapa__btn-claro" disabled={!sel.ids.has(p.indice) && sel.lleno} onClick={() => sel.alternar(p)}>
              {sel.ids.has(p.indice) ? "Quitar de mi selección" : "Añadir a mi selección"}
            </button>
          </div>
          {vecinos.length > 0 && (
            <>
              <p className="mapa__subtitulo">
                <i style={{ background: COLOR_CONTENIDO }} /> Más parecidos por su descripción
              </p>
              <ol className="mapa__lista">
                {vecinos.map((v) => {
                  const x = cat.producto(v.j);
                  return (
                    <li key={v.j}>
                      <button type="button" onClick={() => setElegido(v.j)}>
                        {x.imagen && <img src={imagenEn(x.imagen, 80)} alt="" referrerPolicy="no-referrer" loading="lazy" />}
                        <span>
                          {recortar(x.titulo, 52)}
                          <small>
                            coseno {v.sim.toFixed(2)} · {v.terminos.join(", ")}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </motion.div>
      )}
    </>
  );
}

/** Arcos y puntos de una recomendación: contenido sale del producto parecido; colaborativo, del centro del historial. */
function escenaDe(rec: Recomendacion, historial: number[], g: Galaxia | null): Escena {
  let cx = 0;
  let cy = 0;
  historial.forEach((i) => {
    const [x, y] = g?.posicion(i) ?? [0.5, 0.5];
    cx += x / historial.length;
    cy += y / historial.length;
  });
  const arcos: Arco[] = [];
  const destacados = rec.items.map((it, n) => {
    const color = it.motivo === "colaborativo" ? COLOR_COLAB : it.motivo === "contenido" ? COLOR_CONTENIDO : "#ffffff";
    const desde = it.motivo === "contenido" && it.parecido_a ? it.parecido_a.indice : historial.length ? ([cx, cy] as [number, number]) : null;
    if (desde !== null) arcos.push({ desde, hasta: it.producto.indice, color, retraso: 0.5 + n * 0.12 });
    return { i: it.producto.indice, color, retraso: 1.1 + n * 0.12 };
  });
  return { historial, destacados, arcos, coincidencias: [] };
}

function Resumen({ rec }: { rec: Recomendacion }) {
  const n = { colaborativo: 0, contenido: 0, popularidad: 0 };
  rec.items.forEach((it) => n[it.motivo]++);
  return (
    <div className="mapa__claves">
      {n.colaborativo > 0 && (
        <span>
          <i style={{ background: COLOR_COLAB }} />
          <b>{n.colaborativo}</b> por personas con gustos parecidos
        </span>
      )}
      {n.contenido > 0 && (
        <span>
          <i style={{ background: COLOR_CONTENIDO }} />
          <b>{n.contenido}</b> por parecido de texto
        </span>
      )}
      {n.popularidad > 0 && (
        <span>
          <i style={{ background: "#fff" }} />
          <b>{n.popularidad}</b> por popularidad
        </span>
      )}
    </div>
  );
}

function ListaRecs({ rec, onElegir }: { rec: Recomendacion; onElegir?: (i: number) => void }) {
  return (
    <ol className="mapa__lista">
      {rec.items.map((it) => (
        <li key={it.producto.indice}>
          <Link to={`/producto/${it.producto.indice}`} onMouseEnter={() => onElegir?.(it.producto.indice)}>
            {it.producto.imagen && <img src={imagenEn(it.producto.imagen, 80)} alt="" referrerPolicy="no-referrer" loading="lazy" />}
            <span>
              {recortar(it.producto.titulo, 52)}
              <small>
                <i style={{ background: it.motivo === "colaborativo" ? COLOR_COLAB : it.motivo === "contenido" ? COLOR_CONTENIDO : "#fff" }} />
                {it.motivo === "colaborativo"
                  ? `colaborativo${it.peso_colaborativo !== null ? ` · ${Math.round(it.peso_colaborativo * 100)} %` : ""}`
                  : it.motivo === "contenido"
                    ? it.terminos.slice(0, 3).join(", ") || "contenido"
                    : "popularidad"}
              </small>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function Perfiles({ cat, setEscena, galaxia }: PanelProps) {
  const [perfiles, setPerfiles] = useState<Perfil[]>();
  const [pos, setPos] = useState<number | null>(null);
  const [rec, setRec] = useState<Recomendacion>();
  const [historial, setHistorial] = useState<number[]>([]);

  useEffect(() => {
    api.perfiles().then(setPerfiles).catch(() => setPerfiles([]));
  }, []);
  useEffect(() => {
    if (pos === null) return;
    const c = new AbortController();
    setRec(undefined);
    Promise.all([api.perfil(pos, c.signal), api.recomendarPerfil(pos, 10, undefined, c.signal)])
      .then(([d, r]) => {
        const h = d.historial.map((p) => p.indice);
        setHistorial(h);
        setRec(r);
        const ids = [...h, ...r.items.map((it) => it.producto.indice)];
        galaxia.current?.encuadrar(ids, 1300, 0.25);
        setEscena(escenaDe(r, h, galaxia.current));
      })
      .catch(() => undefined);
    return () => c.abort();
  }, [pos, cat, galaxia, setEscena]);
  useEffect(() => () => setEscena(null), [setEscena]);

  const perfil = perfiles?.find((p) => p.pos === pos);
  if (!perfiles) return <p className="mapa__nota">Cargando clientes…</p>;
  if (!perfil)
    return (
      <>
        <p className="mapa__intro">
          Personas reales del conjunto de datos (anónimas). Elige una y mira, sobre el mapa, de dónde salen sus recomendaciones híbridas.
        </p>
        <ul className="mapa__perfiles">
          {perfiles.map((p) => (
            <li key={p.pos}>
              <button type="button" onClick={() => setPos(p.pos)}>
                <span className="mapa__avatar">
                  {p.muestra.slice(0, 2).map((m) => m.imagen && <img key={m.indice} src={imagenEn(m.imagen, 80)} alt="" referrerPolicy="no-referrer" loading="lazy" />)}
                </span>
                <span>
                  {p.nombre}
                  <small>
                    {p.tipo_etiqueta} · {p.n_positivas} favoritos
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  return (
    <>
      <button
        type="button"
        className="mapa__volver"
        onClick={() => {
          setPos(null);
          setEscena(null);
          galaxia.current?.encuadrar([]);
        }}
      >
        ← Todos los clientes
      </button>
      <p className="mapa__subtitulo">
        {perfil.nombre} · {perfil.tipo_etiqueta}
      </p>
      <div className="mapa__claves">
        <span>
          <i style={{ background: COLOR_HISTORIAL }} />
          <b>{historial.length}</b> productos que valoró bien
        </span>
      </div>
      {rec ? (
        <>
          <Resumen rec={rec} />
          <p className="mapa__nota">
            Los arcos dorados salen del producto de su historial con texto más parecido; los azules, del centro de su historial: el modelo los encontró por
            lo que compraron personas parecidas, y por eso pueden caer lejos.
          </p>
          <ListaRecs rec={rec} />
          <Link to={`/para-ti/perfiles/${perfil.pos}`} className="enlace-flecha mapa__enlace">
            Ver el perfil completo ›
          </Link>
        </>
      ) : (
        <p className="mapa__nota">Calculando…</p>
      )}
    </>
  );
}

function Seleccion({ setEscena, galaxia }: PanelProps) {
  const sel = useSeleccion();
  const navigate = useNavigate();
  const [rec, setRec] = useState<Recomendacion>();
  const clave = sel.items.map((p) => p.indice).join(",");

  useEffect(() => {
    const ids = sel.items.map((p) => p.indice);
    if (!ids.length) {
      setRec(undefined);
      setEscena(null);
      return;
    }
    const c = new AbortController();
    api
      .recomendarNuevo(ids, 10, undefined, c.signal)
      .then((r) => {
        setRec(r);
        setEscena(escenaDe(r, ids, galaxia.current));
      })
      .catch(() => undefined);
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
  useEffect(() => {
    if (rec && sel.items.length) galaxia.current?.encuadrar([...sel.items.map((p) => p.indice), ...rec.items.map((it) => it.producto.indice)], 1100, 0.3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec]);
  useEffect(() => () => setEscena(null), [setEscena]);

  return (
    <>
      <p className="mapa__intro">
        <b>Haz clic en los puntos</b> para armar tu selección (hasta {MAX_SELECCION}). Las recomendaciones se recalculan al instante, aquí mismo en tu navegador.
      </p>
      {sel.items.length > 0 && (
        <ul className="mapa__fichitas">
          {sel.items.map((p) => (
            <li key={p.indice}>
              <button type="button" onClick={() => sel.quitar(p.indice)} title={`Quitar: ${p.titulo}`}>
                {p.imagen && <img src={imagenEn(p.imagen, 80)} alt="" referrerPolicy="no-referrer" />}
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {rec && sel.items.length > 0 && (
        <>
          <p className="mapa__dato">
            10 recomendaciones en <strong>{Math.max(1, Math.round(rec.milisegundos))} ms</strong>
          </p>
          <Resumen rec={rec} />
          <ListaRecs rec={rec} />
          <div className="mapa__acciones">
            <button type="button" className="btn btn--primario btn--chico" onClick={() => navigate(`/para-ti/resultados?p=${clave}`)}>
              Ver con explicaciones
            </button>
            <button type="button" className="btn btn--chico mapa__btn-claro" onClick={() => sel.limpiar()}>
              Vaciar
            </button>
          </div>
        </>
      )}
    </>
  );
}

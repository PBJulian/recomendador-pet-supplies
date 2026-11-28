import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Modelo } from "../api";
import { IconoFlecha } from "../components/icons";
import { EASE, Reveal } from "../components/Reveal";
import { ScrollText } from "../components/ScrollText";
import { Titular } from "../components/Titular";
import { EstadoError } from "../components/States";
import { fechaCorta, miles, porcentaje } from "../format";
import { useAsync, useTitulo } from "../hooks";

function Contador({ valor, formato }: { valor: number; formato: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visto = useInView(ref, { once: true, margin: "-10% 0px" });
  const reducir = useReducedMotion();
  const [n, setN] = useState(reducir ? valor : 0);
  useEffect(() => {
    if (!visto) return;
    if (reducir) {
      setN(valor);
      return;
    }
    const control = animate(0, valor, { duration: 0.8, ease: EASE, onUpdate: setN });
    return () => control.stop();
  }, [visto, valor, reducir]);
  return <span ref={ref}>{formato(n)}</span>;
}

function Barra({ partes }: { partes: { ancho: number; clase: string; etiqueta: string; sub: string }[] }) {
  return (
    <div className="linea-tiempo">
      <div className="linea-tiempo__barra" aria-hidden="true">
        {partes.map((p, i) => (
          <motion.span
            key={p.etiqueta}
            className={p.clase}
            style={{ width: `${p.ancho * 100}%`, transformOrigin: "left" }}
            initial={{ scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.45, ease: EASE, delay: 0.05 + i * 0.06 }}
          />
        ))}
      </div>
      <ul className="linea-tiempo__leyenda">
        {partes.map((p) => (
          <li key={p.etiqueta}>
            <strong>{p.etiqueta}</strong>
            <span>{p.sub}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Contenido({ m }: { m: Modelo }) {
  const prueba = m.prueba;
  const lam = m.lambda;
  const cortes = m.cortes;
  const tam = cortes?.tamanos;
  const total = tam ? Object.values(tam).reduce((s, t) => s + Number(t.interacciones), 0) : 0;

  return (
    <>
      <section className="seccion" aria-labelledby="senales-t">
        <div className="contenedor modelo__bloque">
          <Reveal>
            <p className="eyebrow">Dos señales, una recomendación</p>
            <ScrollText id="senales-t" className="h1 titular-ancho" texto="Aprende de otros clientes y entiende cada producto." />
          </Reveal>
          <div className="dos-columnas">
            <Reveal>
              <h3 className="h3">Clientes con gustos parecidos</h3>
              <p>
                Si quienes valoraron bien lo mismo que tú también quedaron encantados con otro producto, es un buen candidato para ti. Esta señal
                descubre sorpresas que no se parecen en nada a lo que ya conoces.
              </p>
            </Reveal>
            <Reveal delay={0.08}>
              <h3 className="h3">Productos parecidos a los que te gustan</h3>
              <p>
                Comparamos el título, las características y la descripción de cada producto con lo que elegiste. Funciona incluso con productos
                poco valorados y es la señal que usamos cuando todavía no tienes historial.
              </p>
            </Reveal>
          </div>
          <Reveal>
            <div className="reparto" aria-label={`${porcentaje(lam, 0)} clientes parecidos, ${porcentaje(1 - lam, 0)} productos parecidos`}>
              <div className="reparto__barra" aria-hidden="true">
                <motion.span className="reparto__a" style={{ width: `${lam * 100}%` }} initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1, ease: EASE }} />
                <motion.span className="reparto__b" style={{ width: `${(1 - lam) * 100}%` }} initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1, ease: EASE, delay: 0.15 }} />
              </div>
              <div className="reparto__leyenda">
                <span>
                  <strong>{porcentaje(lam, 0)}</strong> clientes parecidos
                </span>
                <span>
                  <strong>{porcentaje(1 - lam, 0)}</strong> productos parecidos
                </span>
              </div>
            </div>
            <p className="nota">Este reparto se eligió probando varias combinaciones con datos de validación, nunca con los de la prueba final.</p>
          </Reveal>
        </div>
      </section>

      {prueba && (
        <section className="seccion seccion--clara" aria-labelledby="resultados-t">
          <div className="contenedor modelo__bloque">
            <Reveal>
              <p className="eyebrow">Qué tan bien funciona</p>
              <Titular as="h2" id="resultados-t" className="h1 titular-ancho" texto="Casi el doble de aciertos que mostrarle a todos lo mismo." />
              <p className="lead">
                Lo medimos con {miles(prueba.usuarios)} clientes reales, comparando contra la opción más simple: recomendar siempre lo más popular.
              </p>
            </Reveal>
            <div className="cifras">
              <Reveal>
                <div className="cifra">
                  <p className="cifra__valor"><Contador valor={prueba.mejora_relativa * 100} formato={(n) => `+${n.toFixed(0)}%`} /></p>
                  <p className="cifra__etiqueta">más aciertos que lo más popular</p>
                  <p className="cifra__detalle">
                    NDCG@10 de {prueba.hibrido["ndcg@10"].toFixed(4)} frente a {prueba.popularidad["ndcg@10"].toFixed(4)}.
                  </p>
                </div>
              </Reveal>
              <Reveal delay={0.08}>
                <div className="cifra">
                  <p className="cifra__valor"><Contador valor={prueba.hibrido.cobertura_catalogo * 100} formato={(n) => `${n.toFixed(1)}%`} /></p>
                  <p className="cifra__etiqueta">del catálogo se recomienda</p>
                  <p className="cifra__detalle">Con lo más popular sólo aparece el {porcentaje(prueba.popularidad.cobertura_catalogo, 2)}: todos ven lo mismo.</p>
                </div>
              </Reveal>
              <Reveal delay={0.16}>
                <div className="cifra">
                  <p className="cifra__valor"><Contador valor={prueba.latencia.latencia_ms_p95} formato={(n) => `${n.toFixed(0)} ms`} /></p>
                  <p className="cifra__etiqueta">por recomendación</p>
                  <p className="cifra__detalle">En el 95% de los casos, o menos.</p>
                </div>
              </Reveal>
            </div>
            <Reveal>
              <p className="texto-largo">
                Los números absolutos parecen pequeños porque la tarea es difícil: acertar, entre {miles(m.n_productos)} productos, lo que una persona
                valorará bien en el siguiente año. Lo importante es la comparación. La diferencia tiene un intervalo de confianza del 95% de [
                {prueba.intervalo.ic_inferior.toFixed(4)}, {prueba.intervalo.ic_superior.toFixed(4)}] en NDCG@10, que no incluye el cero.
              </p>
            </Reveal>
          </div>
        </section>
      )}

      {tam && (
        <section className="seccion" aria-labelledby="medicion-t">
          <div className="contenedor modelo__bloque">
            <Reveal>
              <p className="eyebrow">Cómo lo medimos</p>
              <ScrollText id="medicion-t" className="h1 titular-ancho" texto="Entrenamos con el pasado. Evaluamos con el futuro." />
              <p className="lead">
                El periodo de prueba se usó una sola vez, con el modelo ya definido. Todo lo que se aprende (vocabulario, patrones, popularidad) sale
                únicamente del periodo de entrenamiento.
              </p>
            </Reveal>
            <Barra
              partes={[
                { ancho: Number(tam.entrenamiento.interacciones) / total, clase: "tl-a", etiqueta: "Entrenamiento", sub: `Hasta ${fechaCorta(cortes!.t1_fecha)}` },
                { ancho: Number(tam.validacion.interacciones) / total, clase: "tl-b", etiqueta: "Validación", sub: `Hasta ${fechaCorta(cortes!.t2_fecha)}` },
                { ancho: Number(tam.prueba.interacciones) / total, clase: "tl-c", etiqueta: "Prueba", sub: `Hasta ${fechaCorta(tam.prueba.hasta)}` },
              ]}
            />
          </div>
        </section>
      )}

      <section className="seccion seccion--clara" aria-labelledby="limites-t">
        <div className="contenedor modelo__bloque">
          <Reveal>
            <p className="eyebrow">Con honestidad</p>
            <h2 id="limites-t" className="h1">
              Lo que todavía no hace.
            </h2>
          </Reveal>
          <ul className="limites">
            {[
              ["Productos nuevos", "Sólo recomienda productos que ya tenían valoraciones al entrenar el modelo."],
              ["Clientes sin historial", "Se atienden con los productos que eliges, usando sólo similitud de texto. Esa variante no se evaluó por separado."],
              ["Las razones son similitudes", "Las explicaciones muestran en qué se parece un producto a tu historial o a otros clientes; no prueban por qué alguien prefiere algo."],
              ["Filtro por tipo de mascota", "Es una variante distinta de la que se evaluó, así que sus métricas no son comparables."],
              ["Datos de 2023", "El catálogo y las valoraciones son de Amazon Estados Unidos y llegan hasta septiembre de 2023. Precios y disponibilidad pueden haber cambiado."],
            ].map(([t, d], i) => (
              <li key={t}>
                <Reveal delay={i * 0.05} y={16} className="limites__fila">
                  <h3>{t}</h3>
                  <p>{d}</p>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="seccion seccion--corta" aria-labelledby="detalle-t">
        <div className="contenedor modelo__bloque">
          <h2 id="detalle-t" className="h2">
            Detalles técnicos
          </h2>
          <details className="detalles">
            <summary>Ver parámetros y métricas completas</summary>
            <div className="detalles__cuerpo">
              {prueba && (
                <div className="tabla-envoltura">
                  <table>
                    <caption>Periodo de prueba ({miles(prueba.usuarios)} usuarios, K = {m.k})</caption>
                    <thead>
                      <tr>
                        <th scope="col">Métrica</th>
                        <th scope="col">Modelo híbrido</th>
                        <th scope="col">Lo más popular</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        [
                          ["NDCG@10", "ndcg@10", 4],
                          ["Recall@10", "recall@10", 4],
                          ["Usuarios con al menos un acierto", "hit_rate", 4],
                          ["Cobertura del catálogo", "cobertura_catalogo", 4],
                        ] as const
                      ).map(([nombre, campo, dec]) => (
                        <tr key={campo}>
                          <th scope="row">{nombre}</th>
                          <td>{prueba.hibrido[campo].toFixed(dec)}</td>
                          <td>{prueba.popularidad[campo].toFixed(dec)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {prueba && (
                <div className="tabla-envoltura">
                  <table>
                    <caption>NDCG@10 según el historial del usuario</caption>
                    <thead>
                      <tr>
                        <th scope="col">Interacciones previas</th>
                        <th scope="col">Usuarios</th>
                        <th scope="col">Modelo híbrido</th>
                        <th scope="col">Lo más popular</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prueba.por_grupo.map((g) => (
                        <tr key={g.grupo}>
                          <th scope="row">{g.grupo}</th>
                          <td>{miles(g.usuarios)}</td>
                          <td>{g.hibrido.toFixed(4)}</td>
                          <td>{g.popularidad.toFixed(4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="nota">
                Componente colaborativo: ALS implícito, {m.als?.factors} factores, regularización {m.als?.regularization}, {m.als?.iterations} iteraciones.
                Componente de texto: TF-IDF con hasta {miles(m.contenido?.max_features ?? 0)} términos (unigramas y bigramas). λ = {m.lambda}. Catálogo de{" "}
                {miles(m.n_productos)} productos. Versión del modelo: {m.version}.
              </p>
            </div>
          </details>
        </div>
      </section>
    </>
  );
}

export default function ModeloPagina() {
  useTitulo("Cómo funciona");
  const { data, error, recargar } = useAsync((s) => api.modelo(s), []);
  return (
    <>
      <header className="cabecera-pagina contenedor cabecera-modelo">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
          <p className="eyebrow">Cómo funciona</p>
          <Titular as="h1" className="display display--medio" cuando="carga" texto="Recomendaciones que se pueden explicar." />
          <p className="lead">Cada producto llega con su razón. Aquí está, sin tecnicismos, cómo se decide y qué tan bien funciona.</p>
        </motion.div>
      </header>
      {error ? (
        <div className="contenedor">
          <EstadoError mensaje={error.message} onReintentar={recargar} />
        </div>
      ) : !data ? (
        <div className="contenedor" aria-hidden="true">
          <div className="esqueleto-linea esqueleto-linea--alta" style={{ width: "60%", marginTop: 80 }} />
          <div className="esqueleto-linea" style={{ width: "80%" }} />
          <div className="esqueleto-linea" style={{ width: "70%" }} />
        </div>
      ) : (
        <Contenido m={data} />
      )}
      <section className="cierre cierre--chico">
        <div className="contenedor">
          <Reveal>
            <h2 className="h1">Pruébalo tú.</h2>
            <div className="acciones acciones--centro">
              <Link to="/para-ti" className="btn btn--claro btn--grande">
                Obtener recomendaciones
              </Link>
              <Link to="/tienda" className="enlace-flecha enlace-flecha--claro enlace-flecha--grande">
                Explorar la tienda <IconoFlecha />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}

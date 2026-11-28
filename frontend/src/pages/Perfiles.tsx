import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Chips } from "../components/Chips";
import { IconoFlecha } from "../components/icons";
import { Reveal } from "../components/Reveal";
import { EstadoError, EstadoVacio } from "../components/States";
import { imagenEn } from "../format";
import { useAsync, useTitulo } from "../hooks";
import { CabeceraParaTi } from "./ParaTi";

/** Perfiles de ejemplo: clientes reales (anonimizados) con historial suficiente. */
export default function Perfiles() {
  useTitulo("Perfiles de ejemplo");
  const { data, error, recargar } = useAsync((s) => api.perfiles(s), []);
  const [tipo, setTipo] = useState("");
  const tipos = data
    ? Array.from(new Map(data.filter((p) => p.tipo).map((p) => [p.tipo, { clave: p.tipo, etiqueta: p.tipo_etiqueta }])).values())
    : [];
  const lista = (data ?? []).filter((p) => !tipo || p.tipo === tipo);

  return (
    <>
      <CabeceraParaTi
        eyebrow="Perfiles de ejemplo"
        titulo="Prueba con clientes reales."
        texto="Cada perfil es un cliente real del catálogo (anonimizado) con su historial de valoraciones. Elige uno y mira qué le recomendamos."
      />
      <section className="contenedor seccion-tienda" aria-label="Perfiles">
        {tipos.length > 1 && (
          <div className="controles controles--solo">
            <Chips etiqueta="Tipo de mascota predominante" opciones={tipos} valor={tipo} onChange={setTipo} etiquetaTodos="Todos" />
          </div>
        )}
        {error ? (
          <EstadoError mensaje={error.message} onReintentar={recargar} />
        ) : !data ? (
          <ul className="perfiles" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="perfil perfil--esqueleto">
                <div className="esqueleto-linea esqueleto-linea--alta" style={{ width: "22%" }} />
                <div className="esqueleto-linea" style={{ width: "40%" }} />
              </li>
            ))}
          </ul>
        ) : lista.length === 0 ? (
          <EstadoVacio titulo="No hay perfiles con este filtro" accion={<button type="button" className="btn btn--secundario" onClick={() => setTipo("")}>Ver todos</button>} />
        ) : (
          <ul className="perfiles">
            {lista.map((p, i) => (
              <li key={p.pos}>
                <Reveal delay={Math.min(i, 6) * 0.04} y={14}>
                  <Link to={`/para-ti/perfiles/${p.pos}`} className="perfil">
                    <div className="perfil__texto">
                      <h2 className="h3">{p.nombre}</h2>
                      <p className="meta">
                        {p.tipo ? `Sobre todo ${p.tipo_etiqueta.toLowerCase()}` : "Intereses variados"} · {p.n_positivas} productos valorados con 4 o 5 estrellas
                      </p>
                    </div>
                    <div className="perfil__muestra" aria-hidden="true">
                      {p.muestra.map((m) => (
                        <span key={m.indice} className="perfil__foto">
                          {m.imagen && <img src={imagenEn(m.imagen, 128)} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                        </span>
                      ))}
                    </div>
                    <span className="perfil__flecha">
                      <IconoFlecha size={18} />
                    </span>
                  </Link>
                </Reveal>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

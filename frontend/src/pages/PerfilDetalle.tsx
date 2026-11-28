import { motion } from "motion/react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { IconoFlechaIzq } from "../components/icons";
import { ProductTile } from "../components/ProductTile";
import { EASE } from "../components/Reveal";
import { EstadoError } from "../components/States";
import { VistaRecomendaciones } from "../components/VistaRecomendaciones";
import { useAsync, useTitulo } from "../hooks";

export default function PerfilDetalle() {
  const pos = Number(useParams().pos);
  const { data: perfil, error, recargar } = useAsync((s) => api.perfil(pos, s), [pos]);
  const [tipo, setTipo] = useState("");
  const [k, setK] = useState(10);
  useTitulo(perfil?.nombre);

  if (error)
    return (
      <div className="contenedor seccion-tienda">
        <EstadoError mensaje={error.message} onReintentar={recargar} />
      </div>
    );

  return (
    <div className="contenedor resultados-pagina">
      <motion.header className="cabecera-resultados" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
        <Link to="/para-ti/perfiles" className="enlace-atras">
          <IconoFlechaIzq /> Todos los perfiles
        </Link>
        <p className="eyebrow">Perfil de ejemplo</p>
        <h1 className="display display--medio">{perfil ? perfil.nombre : " "}</h1>
        {perfil && (
          <p className="lead">
            {perfil.tipo ? `Sobre todo ${perfil.tipo_etiqueta.toLowerCase()}. ` : ""}
            {perfil.n_positivas} productos valorados con 4 o 5 estrellas.
          </p>
        )}
      </motion.header>

      {perfil && (
        <section className="historial" aria-labelledby="hist-t">
          <h2 id="hist-t" className="h3">
            Lo que ya le gustó
          </h2>
          <ul className="carrusel carrusel--chico">
            {perfil.historial.map((p) => (
              <li key={p.indice} className="carrusel__item">
                <ProductTile p={p} />
              </li>
            ))}
          </ul>
          {perfil.n_historial > perfil.historial.length && (
            <p className="nota">Mostramos {perfil.historial.length} de {perfil.n_historial}, los más valorados por la comunidad.</p>
          )}
        </section>
      )}

      <VistaRecomendaciones
        clave={String(pos)}
        contexto="perfil"
        pedir={(kk, t, s) => api.recomendarPerfil(pos, kk, t, s)}
        tipo={tipo}
        onTipo={setTipo}
        k={k}
        onK={setK}
        textoCarga="Buscando lo que mejor le va…"
      />
    </div>
  );
}

import { motion } from "motion/react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api, type Recomendacion } from "../api";
import { IconoFlechaIzq } from "../components/icons";
import { EASE } from "../components/Reveal";
import { Titular } from "../components/Titular";
import { VistaRecomendaciones } from "../components/VistaRecomendaciones";
import { imagenEn, recortar } from "../format";
import { useTitulo } from "../hooks";
import { useSeleccion } from "../seleccion";

export default function Resultados() {
  useTitulo("Tus recomendaciones");
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { reemplazar } = useSeleccion();
  const indices = (params.get("p") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0)
    .slice(0, 12);
  const tipo = params.get("tipo") ?? "";
  const k = Number(params.get("k")) === 5 ? 5 : 10;
  const clave = indices.join(",");

  if (indices.length === 0) return <Navigate to="/para-ti" replace />;

  const cambiar = (cambios: Record<string, string>) =>
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        Object.entries(cambios).forEach(([c, v]) => (v ? n.set(c, v) : n.delete(c)));
        return n;
      },
      { replace: true },
    );

  const editar = (rec: Recomendacion) => {
    reemplazar(rec.base);
    navigate("/para-ti");
  };

  return (
    <div className="contenedor resultados-pagina">
      <motion.header className="cabecera-resultados" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
        <Link to="/para-ti" className="enlace-atras">
          <IconoFlechaIzq /> Cambiar mi selección
        </Link>
        <p className="eyebrow">Tus recomendaciones</p>
        <Titular as="h1" className="display display--medio" cuando="carga" retraso={0.1} texto="Elegidas para ti." />
      </motion.header>

      <VistaRecomendaciones
        clave={clave}
        contexto="nuevo"
        pedir={(kk, t, s) => api.recomendarNuevo(indices, kk, t, s)}
        tipo={tipo}
        onTipo={(t) => cambiar({ tipo: t })}
        k={k}
        onK={(v) => cambiar({ k: v === 10 ? "" : String(v) })}
        textoCarga="Analizando lo que elegiste…"
        encabezado={(rec) => (
          <div className="base">
            <p className="base__titulo">
              Según {rec.base.length === 1 ? "el producto que elegiste" : `los ${rec.base.length} productos que elegiste`}
            </p>
            <ul className="base__lista">
              {rec.base.map((p) => (
                <li key={p.indice}>
                  <Link to={`/producto/${p.indice}`} className="base__item">
                    {p.imagen && <img src={imagenEn(p.imagen, 96)} alt="" referrerPolicy="no-referrer" />}
                    <span>{recortar(p.titulo, 34)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn--texto" onClick={() => editar(rec)}>
              Editar selección
            </button>
          </div>
        )}
      />
    </div>
  );
}

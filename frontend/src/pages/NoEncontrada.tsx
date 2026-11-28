import { Link } from "react-router-dom";
import { useTitulo } from "../hooks";

export default function NoEncontrada() {
  useTitulo("Página no encontrada");
  return (
    <div className="contenedor estado estado--pagina">
      <p className="eyebrow">Error 404</p>
      <h1 className="h1-grande">No encontramos esta página.</h1>
      <p className="lead">Puede que el enlace haya cambiado.</p>
      <Link to="/" className="btn btn--primario">
        Volver al inicio
      </Link>
    </div>
  );
}

import { Link } from "react-router-dom";

export function Footer() {
  return (
    <footer className="pie">
      <div className="contenedor pie__interior">
        <div className="pie__fila">
          <Link to="/" className="marca" aria-label="Huella, inicio">
            huella
          </Link>
          <nav aria-label="Secundaria" className="pie__enlaces">
            <Link to="/tienda">Tienda</Link>
            <Link to="/para-ti">Recomendaciones</Link>
            <Link to="/para-ti/perfiles">Perfiles de ejemplo</Link>
            <Link to="/modelo">Cómo funciona</Link>
          </nav>
        </div>
        <p className="pie__nota">
          Prototipo académico de Datos Masivos II. Catálogo y valoraciones de{" "}
          <a href="https://amazon-reviews-2023.github.io/" target="_blank" rel="noreferrer">
            Amazon Reviews 2023
          </a>{" "}
          (McAuley Lab, categoría Pet Supplies). Nombres, marcas e imágenes pertenecen a sus propietarios; los precios
          son los de los datos y pueden haber cambiado.
        </p>
      </div>
    </footer>
  );
}

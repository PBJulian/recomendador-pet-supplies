import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { Footer } from "./components/Footer";
import { Nav } from "./components/Nav";
import { ProgressBar } from "./components/ProgressBar";
import { EASE } from "./components/Reveal";
import Home from "./pages/Home";
import NoEncontrada from "./pages/NoEncontrada";
import PerfilDetalle from "./pages/PerfilDetalle";
import Perfiles from "./pages/Perfiles";
import ParaTi from "./pages/ParaTi";
import ProductoPagina from "./pages/Producto";
import Resultados from "./pages/Resultados";
import Tienda from "./pages/Tienda";

const Modelo = lazy(() => import("./pages/Modelo"));
const Mapa = lazy(() => import("./pages/Mapa"));

export default function App() {
  const location = useLocation();
  return (
    <>
      <ProgressBar />
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <Nav />
      <main id="contenido" tabIndex={-1}>
        <AnimatePresence mode="wait" initial={false} onExitComplete={() => window.scrollTo({ top: 0, behavior: "instant" })}>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE } }}
            exit={{ opacity: 0, transition: { duration: 0.1, ease: [0.4, 0, 1, 1] } }}
          >
            <Suspense fallback={null}>
              <Routes location={location}>
                <Route path="/" element={<Home />} />
                <Route path="/tienda" element={<Tienda />} />
                <Route path="/producto/:id" element={<ProductoPagina />} />
                <Route path="/para-ti" element={<ParaTi />} />
                <Route path="/para-ti/resultados" element={<Resultados />} />
                <Route path="/para-ti/perfiles" element={<Perfiles />} />
                <Route path="/para-ti/perfiles/:pos" element={<PerfilDetalle />} />
                <Route path="/modelo" element={<Modelo />} />
                <Route path="/mapa" element={<Mapa />} />
                <Route path="*" element={<NoEncontrada />} />
              </Routes>
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer />
    </>
  );
}

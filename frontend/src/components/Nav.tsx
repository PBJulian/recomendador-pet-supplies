import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { BuscadorGlobal, useAtajoBuscar } from "./BuscadorGlobal";
import { IconoBuscar } from "./icons";
import { EASE } from "./Reveal";

const ENLACES = [
  { a: "/tienda", t: "Tienda" },
  { a: "/para-ti", t: "Para ti" },
  { a: "/mapa", t: "Mapa" },
  { a: "/modelo", t: "Cómo funciona" },
];

export function Nav() {
  const [abierto, setAbierto] = useState(false);
  const [bajado, setBajado] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const abrirBuscador = useCallback(() => {
    setAbierto(false);
    setBuscando(true);
  }, []);
  useAtajoBuscar(abrirBuscador);
  const { pathname } = useLocation();

  useEffect(() => setAbierto(false), [pathname]);
  useEffect(() => {
    const al = () => setBajado(window.scrollY > 6);
    al();
    window.addEventListener("scroll", al, { passive: true });
    return () => window.removeEventListener("scroll", al);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("sin-scroll", abierto);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("keydown", esc);
      document.documentElement.classList.remove("sin-scroll");
    };
  }, [abierto]);

  return (
    <>
    <header className={`nav ${bajado || abierto ? "nav--lineas" : ""}`}>
      <nav className="nav__interior contenedor" aria-label="Principal">
        <Link to="/" className="marca" aria-label="Huella, inicio">
          huella
        </Link>
        <ul className="nav__enlaces">
          {ENLACES.map((e) => (
            <li key={e.a}>
              <NavLink to={e.a} className={({ isActive }) => (isActive ? "activo" : "")}>
                {e.t}
              </NavLink>
            </li>
          ))}
        </ul>
        <button type="button" className="nav__buscar" onClick={abrirBuscador} aria-label="Buscar productos (atajo: /)">
          <IconoBuscar size={17} />
        </button>
        <Link to="/para-ti" className="btn btn--primario btn--chico nav__cta">
          Recomiéndame
        </Link>
        <button
          type="button"
          className={`nav__menu ${abierto ? "nav__menu--abierto" : ""}`}
          aria-expanded={abierto}
          aria-controls="menu-movil"
          aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
          onClick={() => setAbierto((a) => !a)}
        >
          <span />
          <span />
        </button>
      </nav>
    </header>
      <BuscadorGlobal abierto={buscando} onCerrar={() => setBuscando(false)} />
      <AnimatePresence>
        {abierto && (
          <motion.div
            id="menu-movil"
            className="menu-movil"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <ul>
              {[{ a: "/", t: "Inicio" }, ...ENLACES].map((e, i) => (
                <motion.li
                  key={e.a}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: EASE, delay: 0.05 + i * 0.06 }}
                >
                  <NavLink to={e.a} end={e.a === "/"}>
                    {e.t}
                  </NavLink>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

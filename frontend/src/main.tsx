import "@fontsource-variable/inter";
import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { SeleccionProvider } from "./seleccion";
import "./styles.css";

// En dispositivos Apple el texto usa SF Pro, que lleva su propio ajuste de interletraje.
if (/Mac|iPhone|iPad/.test(navigator.userAgent)) document.documentElement.classList.add("sf");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <MotionConfig reducedMotion="user">
        <SeleccionProvider>
          <App />
        </SeleccionProvider>
      </MotionConfig>
    </BrowserRouter>
  </StrictMode>,
);

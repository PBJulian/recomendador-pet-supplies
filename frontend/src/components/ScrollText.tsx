import { motion, type MotionValue, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

function Palabra({ texto, progreso, desde, hasta }: { texto: string; progreso: MotionValue<number>; desde: number; hasta: number }) {
  const opacity = useTransform(progreso, [desde, hasta], [0.16, 1]);
  return (
    <>
      <motion.span style={{ opacity }}>{texto}</motion.span>{" "}
    </>
  );
}

/** Texto que se "enciende" palabra a palabra conforme avanzas por la página. */
export function ScrollText({ texto, className = "", id }: { texto: string; className?: string; id?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const reducir = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.88", "end 0.5"] });
  const palabras = texto.split(" ");
  if (reducir) return <h2 id={id} className={`scrolltext ${className}`}>{texto}</h2>;
  return (
    <h2 ref={ref} id={id} className={`scrolltext ${className}`} aria-label={texto}>
      <span aria-hidden="true">
        {palabras.map((p, i) => (
          <Palabra key={i} texto={p} progreso={scrollYProgress} desde={i / palabras.length} hasta={Math.min(1, (i + 2.2) / palabras.length)} />
        ))}
      </span>
    </h2>
  );
}

import { motion, useReducedMotion } from "motion/react";
import type { ElementType } from "react";
import { EASE } from "./Reveal";

type Props = {
  as?: ElementType;
  texto: string;
  /** Segunda parte del titular en gris (estilo Apple). */
  suave?: string;
  className?: string;
  id?: string;
  /** "carga": al montar (hero). "scroll": al entrar en pantalla. */
  cuando?: "carga" | "scroll";
  retraso?: number;
};

/** Titular que se revela palabra por palabra, subiendo desde una máscara. */
export function Titular({ as: Tag = "h2", texto, suave, className, id, cuando = "scroll", retraso = 0 }: Props) {
  const reducir = useReducedMotion();
  const partes = [
    ...texto.split(" ").filter(Boolean).map((t) => ({ t, suave: false })),
    ...(suave ? suave.split(" ").filter(Boolean).map((t) => ({ t, suave: true })) : []),
  ];
  if (reducir)
    return (
      <Tag id={id} className={className}>
        {texto}
        {suave && <span className="pal--suave"> {suave}</span>}
      </Tag>
    );
  const anim =
    cuando === "carga"
      ? { animate: { y: 0 } }
      : { whileInView: { y: 0 }, viewport: { once: true, margin: "0px 0px -12% 0px" } };
  return (
    <Tag id={id} className={className} aria-label={suave ? `${texto} ${suave}` : texto}>
      {partes.map((p, i) => (
        <span key={i} aria-hidden="true">
          <span className="pal">
            <motion.span
              className={`pal__in ${p.suave ? "pal--suave" : ""}`}
              initial={{ y: "112%" }}
              {...anim}
              transition={{ duration: 0.55, ease: EASE, delay: Math.min(retraso, 0.05) + i * 0.025 }}
            >
              {p.t}
            </motion.span>
          </span>{" "}
        </span>
      ))}
    </Tag>
  );
}

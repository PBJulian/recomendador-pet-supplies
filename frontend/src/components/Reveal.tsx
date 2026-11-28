import { motion } from "motion/react";
import type { ReactNode } from "react";

export const EASE = [0.22, 1, 0.36, 1] as const;

type Props = { children: ReactNode; delay?: number; y?: number; className?: string; desenfoque?: boolean };

/** Entrada al hacer scroll: sube unos píxeles y aparece, una sola vez. */
export function Reveal({ children, delay = 0, y = 28, className, desenfoque }: Props) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, ...(desenfoque ? { filter: "blur(8px)" } : {}) }}
      whileInView={{ opacity: 1, y: 0, ...(desenfoque ? { filter: "blur(0px)" } : {}) }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.85, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

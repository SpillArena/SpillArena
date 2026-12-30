import { motion, useReducedMotion } from 'framer-motion'

/** The marker behind the chosen button in a group. Draw it in that button only; it slides when the choice moves. */
export default function SlidingThumb({ group, className }: { group: string; className: string }) {
  const reduceMotion = useReducedMotion()
  return <motion.span className={className} layoutId={group} aria-hidden="true"
    transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }} />
}

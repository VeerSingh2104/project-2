// Animation building blocks on top of Motion (motion.dev). Everything respects
// the OS "reduce motion" setting via <MotionConfig reducedMotion="user"> in App.
import { useEffect, useRef } from 'react'
import { animate, motion, useReducedMotion } from 'motion/react'
import { ease, itemVariants } from './motionPresets'

// Children appear one after another.
export function Stagger({ as = 'div', className, children, delay = 0, step = 0.06 }) {
  const Comp = motion[as]
  return (
    <Comp
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: step, delayChildren: delay } } }}
    >
      {children}
    </Comp>
  )
}

export function StaggerItem({ as = 'div', className, children, ...props }) {
  const Comp = motion[as]
  return (
    <Comp className={className} variants={itemVariants} {...props}>
      {children}
    </Comp>
  )
}

// A single block that fades and rises in.
export function FadeIn({ className, children, delay = 0, y = 12 }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease, delay }}
    >
      {children}
    </motion.div>
  )
}

// Counts from the previous value to the new one, e.g. 12 -> 7 after an issue.
// Writes to the DOM directly so a running count does not re-render React.
export function AnimatedNumber({ value, className }) {
  const ref = useRef(null)
  const from = useRef(0)
  const reduce = useReducedMotion()

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (reduce) {
      node.textContent = String(value)
      from.current = value
      return
    }
    const controls = animate(from.current, value, {
      duration: 0.8,
      ease,
      onUpdate: (v) => {
        node.textContent = String(Math.round(v))
      },
    })
    from.current = value
    return () => controls.stop()
  }, [value, reduce])

  return (
    <span ref={ref} className={className}>
      0
    </span>
  )
}

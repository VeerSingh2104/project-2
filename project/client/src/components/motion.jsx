// The app's motion vocabulary, in one place so every page moves alike:
// short (under a second), eased out, small distances. Everything respects
// the OS "reduce motion" setting via <MotionConfig reducedMotion="user"> in
// App; the CSS animations in index.css have their own media query.
import { useEffect, useRef } from 'react'
import { animate, motion, useInView, useReducedMotion } from 'motion/react'
import { ease } from './motionPresets'

const rise = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease } },
}

// A group whose children arrive one after another. `inView` waits until the
// group scrolls into sight (landing page); otherwise it plays on mount.
export function Stagger({ children, className, gap = 0.06, delay = 0, inView = false, as = 'div', ...props }) {
  const Tag = motion[as]
  const trigger = inView ? { whileInView: 'show', viewport: { once: true, margin: '-60px' } } : { animate: 'show' }
  return (
    <Tag
      className={className}
      initial="hidden"
      {...trigger}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } }}
      {...props}
    >
      {children}
    </Tag>
  )
}

export function StaggerItem({ children, className, as = 'div', ...props }) {
  const Tag = motion[as]
  return (
    <Tag className={className} variants={rise} {...props}>
      {children}
    </Tag>
  )
}

// One block that rises into place, on mount or when scrolled to.
export function Reveal({ children, className, delay = 0, inView = false, y = 14, as = 'div' }) {
  const Tag = motion[as]
  const to = { opacity: 1, y: 0 }
  const trigger = inView ? { whileInView: to, viewport: { once: true, margin: '-60px' } } : { animate: to }
  return (
    <Tag className={className} initial={{ opacity: 0, y }} {...trigger} transition={{ duration: 0.55, ease, delay }}>
      {children}
    </Tag>
  )
}

// A number that counts. With `countUp`, its first appearance counts up from
// 0 once it is on screen (headline figures, rendered only after their data
// is in, so they never count towards a wrong number). After that, a change
// rolls from the old value to the new one (12 -> 7 after an issue), so a
// movement made elsewhere is noticed. Writes to the DOM directly, so a
// running count does not re-render React.
export function AnimatedNumber({ value, className, countUp = false, duration = 1.1, format = String }) {
  const ref = useRef(null)
  const shown = useRef(null)
  const reduce = useReducedMotion()
  const visible = useInView(ref, { once: true })

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const first = shown.current === null
    if (reduce || (first && !countUp)) {
      node.textContent = format(value)
      shown.current = value
      return
    }
    if (first && !visible) return
    const from = first ? 0 : shown.current
    shown.current = value
    const controls = animate(from, value, {
      duration: first ? duration : 0.6,
      ease,
      onUpdate: (v) => {
        node.textContent = format(Math.round(v))
      },
    })
    return () => controls.stop()
  }, [value, reduce, countUp, visible, duration, format])

  return (
    <span ref={ref} className={className}>
      {countUp && !reduce ? format(0) : format(value)}
    </span>
  )
}

// A horizontal bar that grows to its width when it appears, then glides
// when the figure changes.
export function GrowBar({ percent, className = '', delay = 0 }) {
  return (
    <motion.div
      className={className}
      initial={{ width: 0 }}
      animate={{ width: `${percent}%` }}
      transition={{ duration: 0.9, ease, delay }}
    />
  )
}

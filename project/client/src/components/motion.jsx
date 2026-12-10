// Motion that answers a change. Everything respects the OS "reduce motion"
// setting via <MotionConfig reducedMotion="user"> in App.
import { useEffect, useRef } from 'react'
import { animate, useReducedMotion } from 'motion/react'
import { ease } from './motionPresets'

// A stock figure that rolls from its old value to its new one when stock
// moves (12 -> 7 after an issue), so the change is noticed. On first render
// it simply shows the number: nothing counts up just because a page opened.
// Writes to the DOM directly so a running count does not re-render React.
export function AnimatedNumber({ value, className }) {
  const ref = useRef(null)
  const shown = useRef(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (shown.current === null || reduce) {
      node.textContent = String(value)
      shown.current = value
      return
    }
    const controls = animate(shown.current, value, {
      duration: 0.6,
      ease,
      onUpdate: (v) => {
        node.textContent = String(Math.round(v))
      },
    })
    shown.current = value
    return () => controls.stop()
  }, [value, reduce])

  return (
    <span ref={ref} className={className}>
      {value}
    </span>
  )
}

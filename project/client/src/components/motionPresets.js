// Shared animation settings, kept apart from components so React Fast Refresh works.
export const ease = [0.22, 1, 0.36, 1] // "easeOutQuint": fast start, soft landing

export const itemVariants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease } },
}

/**
 * Runs a change that redraws the whole screen (another page, another theme) as a short crossfade.
 * `update` must draw before it returns, so wrap state in flushSync. Without support it just runs.
 */
export function crossfade(update: () => void) {
  if (!document.startViewTransition || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update()
    return
  }
  const transition = document.startViewTransition(update)
  // a newer crossfade skips this one; the update itself still runs
  transition.ready.catch(() => {})
}

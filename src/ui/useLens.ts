import { useEffect, useRef } from 'react'

/*
 * The bent edge of the liquid glass. An SVG displacement map, drawn to the exact size of the
 * element, pulls the backdrop inwards along the rim like a convex lens. Red bends a little further
 * than blue, so strong edges behind the glass get a thin colour fringe, as in real glass.
 * The curve and the proportions follow github.com/0kzh/glisse (MIT), which matched them to iOS.
 *
 * Only Chromium can run an SVG filter on a backdrop. Other browsers accept the syntax and then
 * drop the whole effect, blur included, so they must never get --lens. They keep the frosted
 * glass from src/ui/glass.css.
 */
type Brands = { userAgentData?: { brands: { brand: string }[] } }
const canRefract = () => !!(navigator as Navigator & Brands).userAgentData?.brands.some(({ brand }) => brand === 'Chromium')

const SVG = 'http://www.w3.org/2000/svg'
/** The bent rim is this share of the shorter side, at most MAX_RIM CSS pixels, and reaches twice its own width in. */
const RIM_SHARE = .3
const MAX_RIM = 36
const REACH = 2
/** How much further than green red bends, and how much less blue does. */
const DISPERSION = .06

const rimOf = (width: number, height: number) => Math.min(MAX_RIM, RIM_SHARE * Math.min(width, height))

/** Red holds the horizontal shift and green the vertical one; 128 means "leave this pixel". */
function lensMap(width: number, height: number, cornerRadius: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return ''
  const image = context.createImageData(width, height)
  const halfWidth = width / 2
  const halfHeight = height / 2
  const radius = Math.min(cornerRadius, halfWidth, halfHeight)
  const rim = rimOf(width, height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const px = x + .5 - halfWidth
    const py = y + .5 - halfHeight
    const qx = Math.abs(px) - halfWidth + radius
    const qy = Math.abs(py) - halfHeight + radius
    const cornerX = Math.max(qx, 0)
    const cornerY = Math.max(qy, 0)
    const corner = Math.hypot(cornerX, cornerY)
    const inside = radius - corner - Math.min(Math.max(qx, qy), 0)
    // a round bezel: hardly any bend where it meets the flat middle, steep at the very edge
    const depth = Math.min(1, Math.max(0, inside / rim))
    const bend = 1 - Math.sqrt((2 - depth) * depth)
    const [normalX, normalY] = corner > 0 ? [cornerX / corner, cornerY / corner] : qx > qy ? [1, 0] : [0, 1]
    const index = (y * width + x) * 4
    image.data[index] = 128 - 127 * bend * normalX * Math.sign(px)
    image.data[index + 1] = 128 - 127 * bend * normalY * Math.sign(py)
    image.data[index + 2] = 128
    image.data[index + 3] = 255
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

/** Attach the returned ref to an element with the `glass` class. */
export function useLens<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const element = ref.current
    if (!element || !canRefract()) return
    const id = `lens-${crypto.randomUUID()}`
    const svg = document.createElementNS(SVG, 'svg')
    svg.setAttribute('class', 'lens-defs')
    svg.setAttribute('aria-hidden', 'true')
    const filter = document.createElementNS(SVG, 'filter')
    const map = document.createElementNS(SVG, 'feImage')
    const set = (node: Element, attributes: Record<string, string | number>) =>
      Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)))
    set(filter, { id, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB', x: 0, y: 0 })
    set(map, { x: 0, y: 0, result: 'map', preserveAspectRatio: 'none' })
    filter.append(map)
    const bends: { displace: Element; spread: number }[] = []
    const addBend = (spread: number) => {
      const displace = document.createElementNS(SVG, 'feDisplacementMap')
      set(displace, { in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'G' })
      filter.append(displace)
      bends.push({ displace, spread })
    }
    // Each colour is bent on its own, then the three are laid back together. That is three passes for one,
    // so phones and tablets bend all colours alike.
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) addBend(1)
    else {
      [1 + DISPERSION, 1, 1 - DISPERSION].forEach((spread, channel) => {
        addBend(spread)
        const only = document.createElementNS(SVG, 'feColorMatrix')
        const row = (index: number) => [0, 1, 2, 3, 4].map(column => Number(index === channel && column === channel)).join(' ')
        set(only, { values: `${row(0)} ${row(1)} ${row(2)} 0 0 0 1 0`, result: `colour${channel}` })
        filter.append(only)
      })
      for (const [first, second, result] of [['colour0', 'colour1', 'pair'], ['pair', 'colour2', 'all']]) {
        const blend = document.createElementNS(SVG, 'feBlend')
        set(blend, { in: first, in2: second, mode: 'screen', result })
        filter.append(blend)
      }
    }
    svg.append(filter)
    document.body.append(svg)

    let drawn = ''
    const observer = new ResizeObserver(() => {
      const width = Math.round(element.offsetWidth)
      const height = Math.round(element.offsetHeight)
      const size = `${width}x${height}`
      if (!width || !height || size === drawn) return
      drawn = size
      set(filter, { width, height })
      bends.forEach(({ displace, spread }) => displace.setAttribute('scale', String(2 * REACH * rimOf(width, height) * spread)))
      set(map, { width, height, href: lensMap(width, height, parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0) })
      element.style.setProperty('--lens', `url("#${id}")`)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      element.style.removeProperty('--lens')
      svg.remove()
    }
  }, [])
  return ref
}

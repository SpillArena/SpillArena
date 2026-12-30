import { useEffect, useRef } from 'react'

/*
 * The bent edge of the liquid glass. An SVG displacement map, drawn to the exact size of the
 * element, pulls the backdrop inwards along the rim like a convex lens.
 *
 * Only Chromium can run an SVG filter on a backdrop. Other browsers accept the syntax and then
 * drop the whole effect, blur included, so they must never get --lens. They keep the frosted
 * glass from src/ui/glass.css.
 */
type Brands = { userAgentData?: { brands: { brand: string }[] } }
const canRefract = () => !!(navigator as Navigator & Brands).userAgentData?.brands.some(({ brand }) => brand === 'Chromium')

const SVG = 'http://www.w3.org/2000/svg'
/** Widest bent rim, and the furthest a pixel is moved, in CSS pixels. */
const RIM = 26
const BEND = 40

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
  const rim = Math.min(RIM, halfWidth, halfHeight)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const px = x + .5 - halfWidth
    const py = y + .5 - halfHeight
    const qx = Math.abs(px) - halfWidth + radius
    const qy = Math.abs(py) - halfHeight + radius
    const cornerX = Math.max(qx, 0)
    const cornerY = Math.max(qy, 0)
    const corner = Math.hypot(cornerX, cornerY)
    const inside = radius - corner - Math.min(Math.max(qx, qy), 0)
    const bend = Math.min(1, Math.max(0, 1 - inside / rim)) ** 2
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
    const displace = document.createElementNS(SVG, 'feDisplacementMap')
    const set = (node: Element, attributes: Record<string, string | number>) =>
      Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)))
    set(filter, { id, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB', x: 0, y: 0 })
    set(map, { x: 0, y: 0, result: 'map', preserveAspectRatio: 'none' })
    set(displace, { in: 'SourceGraphic', in2: 'map', scale: BEND * 2, xChannelSelector: 'R', yChannelSelector: 'G' })
    filter.append(map, displace)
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

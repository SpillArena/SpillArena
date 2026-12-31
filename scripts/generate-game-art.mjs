/**
 * Lager spillbannerne (1200×675, norsk og engelsk) og spillikonene (512×512).
 *
 *   npm run art
 *
 * Skriver til src/assets/games/ og lager src/data/game-art.ts, som kobler
 * filene til spillene. Endre tekst eller tegning HER og kjør på nytt; ikke rediger
 * SVG-ene for hånd.
 *
 * TEKSTEN ER STREKER, IKKE <text>. En SVG vist i <img> får ikke laste webfonter,
 * så <text> ville blitt tegnet med det nettleseren tilfeldigvis har. Her gjøres
 * hver bokstav om til en path med Fraunces og Space Grotesk, de samme fontene
 * som lobbyen, og bildet ser likt ut overalt.
 *
 * FORMSPRÅKET er brikkene fra logoen: avrundede kvadrater med en mørkere sokkel
 * under og en lys glans øverst. Hvert spill har sin egen farge; illustrasjonen
 * til høyre bygges av de samme brikkene. FleetBot bruker skipene fra spillet,
 * men beholder samme banneroppsett og typografi som de andre spillene.
 */

import opentype from 'opentype.js'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { geoGraticule10, geoOrthographic, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'src/assets/games')
const LANGS = ['no', 'en']

// ---------------------------------------------------------------- fonter

function loadFont(pkg, file) {
  const buffer = readFileSync(join(ROOT, 'node_modules/@fontsource', pkg, 'files', file))
  return opentype.parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength))
}

const FONTS = {
  serif: loadFont('fraunces', 'fraunces-latin-600-normal.woff'),
  serifItalic: loadFont('fraunces', 'fraunces-latin-600-italic.woff'),
  serifRegular: loadFont('fraunces', 'fraunces-latin-500-normal.woff'),
  sans: loadFont('space-grotesk', 'space-grotesk-latin-500-normal.woff'),
  sansSemi: loadFont('space-grotesk', 'space-grotesk-latin-600-normal.woff'),
  sansBold: loadFont('space-grotesk', 'space-grotesk-latin-700-normal.woff'),
}

/**
 * Kerning mellom to glyfer, i fontenheter. opentype.js gir NaN for noen par
 * (GPOS-oppslag den ikke støtter), og én NaN gjør resten av streken ugyldig -
 * teksten stopper midt i et ord.
 */
function kern(font, a, b) {
  const value = font.getKerningValue(a, b)
  return Number.isFinite(value) ? value : 0
}

/**
 * Path-data for én glyf, formatert her og ikke med `toPathData`: den gir NaN
 * for enkelte koordinater (avrundingsfeil i opentype.js 2), og nettleseren
 * slutter å tegne resten av streken ved første NaN.
 */
function pathData(path, decimals) {
  const f = 10 ** decimals
  const n = (v) => String(Math.round(v * f) / f)
  return path.commands.map((c) => {
    switch (c.type) {
      case 'M': case 'L': return `${c.type}${n(c.x)} ${n(c.y)}`
      case 'Q': return `Q${n(c.x1)} ${n(c.y1)} ${n(c.x)} ${n(c.y)}`
      case 'C': return `C${n(c.x1)} ${n(c.y1)} ${n(c.x2)} ${n(c.y2)} ${n(c.x)} ${n(c.y)}`
      default: return 'Z'
    }
  }).join('')
}

/** Bredden på en tekst i piksler, med kerning og ekstra sperring. */
function measure(str, font, size, tracking = 0) {
  const glyphs = font.stringToGlyphs(str)
  const scale = size / font.unitsPerEm
  let width = 0
  glyphs.forEach((glyph, i) => {
    width += glyph.advanceWidth * scale
    if (i < glyphs.length - 1) width += kern(font, glyph, glyphs[i + 1]) * scale + tracking
  })
  return width
}

/**
 * Tekst som én path. `anchor` er start, middle eller end. `middle: true`
 * plasserer y på midten av versalhøyden i stedet for på grunnlinja, det som
 * trengs for en bokstav midt i en brikke.
 */
function text(str, font, size, x, y, { fill = '#fff', tracking = 0, anchor = 'start', middle = false, opacity, decimals } = {}) {
  const width = measure(str, font, size, tracking)
  let cursor = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x
  const capHeight = (font.tables.os2?.sCapHeight || font.unitsPerEm * 0.7) / font.unitsPerEm * size
  const baseline = middle ? y + capHeight / 2 : y
  const scale = size / font.unitsPerEm
  const glyphs = font.stringToGlyphs(str)
  const places = decimals ?? (size >= 22 ? 0 : 1)
  let d = ''
  glyphs.forEach((glyph, i) => {
    d += pathData(glyph.getPath(cursor, baseline, size), places)
    cursor += glyph.advanceWidth * scale
    if (i < glyphs.length - 1) cursor += kern(font, glyph, glyphs[i + 1]) * scale + tracking
  })
  return `<path d="${d}" fill="${fill}"${opacity != null ? ` fill-opacity="${opacity}"` : ''}/>`
}

/** Største størrelse (opp til `max`) der teksten får plass i `width`. */
const fit = (str, font, width, max, tracking = 0) => Math.min(max, max * width / measure(str, font, max, tracking))

/** Bryter tekst i linjer som får plass i `width`. */
function wrap(str, font, size, width) {
  const lines = []
  let line = ''
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && measure(next, font, size) > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  if (lines.length !== 2) return lines
  // to linjer: velg bruddet som gjør dem mest like lange, så ingen linje blir
  // et enslig ord
  const words = str.split(' ')
  let best = lines
  let bestWidth = Math.max(...lines.map((l) => measure(l, font, size)))
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const widest = Math.max(...pair.map((l) => measure(l, font, size)))
    if (widest <= width && widest < bestWidth) [best, bestWidth] = [pair, widest]
  }
  return best
}

// ---------------------------------------------------------------- farger

const hex = (c) => c.replace('#', '').match(/../g).map((h) => parseInt(h, 16))
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
/** `a` blandet med `b`, der t = 0 er bare a. */
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t))
const shade = (c, t) => mix(c, '#000000', t)
const tint = (c, t) => mix(c, '#ffffff', t)

// ---------------------------------------------------------------- brikker

const r1 = (n) => Math.round(n * 10) / 10

/**
 * Én brikke slik logoen tegner dem: sokkel, flate og glans.
 * `depth` er hvor mye av sokkelen som stikker ut under.
 */
function tile(x, y, w, h, color, { r, depth, gloss = true, opacity, stroke } = {}) {
  const radius = r ?? Math.min(w, h) * 0.27
  const d = depth ?? Math.max(2, Math.min(w, h) * 0.1)
  const op = opacity != null ? ` opacity="${opacity}"` : ''
  let out = `<g${op}>`
  if (d > 0) out += `<rect x="${r1(x)}" y="${r1(y + d)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(radius)}" fill="${shade(color, 0.42)}"/>`
  out += `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(radius)}" fill="${color}"${stroke ? ` stroke="${stroke}"` : ''}/>`
  if (gloss) {
    out += `<rect x="${r1(x + w * 0.1)}" y="${r1(y + h * 0.07)}" width="${r1(w * 0.8)}" height="${r1(h * 0.3)}" rx="${r1(Math.min(radius, h * 0.15))}" fill="#fff" fill-opacity="0.22"/>`
  }
  return out + '</g>'
}

/** En flat, gjennomsiktig plass på et brett, der en brikke kan ligge. */
const slot = (x, y, s, fill = '#fff', opacity = 0.1) =>
  `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(s)}" height="${r1(s)}" rx="${r1(s * 0.27)}" fill="${fill}" fill-opacity="${opacity}"/>`

const g = (attrs, ...children) => `<g ${attrs}>${children.join('')}</g>`

/** Skygge under et kort: en mørk, myk kopi litt lenger ned. */
const cardShadow = (x, y, w, h, r, offset = 12, opacity = 0.22) =>
  `<rect x="${r1(x)}" y="${r1(y + offset)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(r)}" fill="#000" fill-opacity="${opacity}"/>`

// SpillArena-logoen i miniatyr: de 13 brikkene i S-en, i logoens farger
const LOGO_TILES = [
  [4, 0, '#f472b6'], [3, 0, '#e879f9'], [2, 0, '#c084fc'], [1, 0, '#a78bfa'], [0, 1, '#818cf8'],
  [1, 2, '#60a5fa'], [2, 2, '#38bdf8'], [3, 2, '#22d3ee'], [4, 3, '#2dd4bf'], [3, 4, '#4ade80'],
  [2, 4, '#bef264'], [1, 4, '#fbbf24'], [0, 4, '#f97316'],
]

function logoMark(x, y, size) {
  const pad = size * 0.14
  const cell = (size - pad * 2) / 5
  let out = `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r1(size * 0.24)}" fill="#1a1328"/>`
  for (const [cx, cy, color] of LOGO_TILES) {
    out += `<rect x="${r1(x + pad + cx * cell + cell * 0.08)}" y="${r1(y + pad + cy * cell + cell * 0.08)}" width="${r1(cell * 0.84)}" height="${r1(cell * 0.84)}" rx="${r1(cell * 0.24)}" fill="${color}"/>`
  }
  return out
}

// ---------------------------------------------------------------- spillene

/*
 * Hvert spill: farger, tekst på begge språk, og to tegninger, `art` til
 * banneret (et felt på 500×520) og `glyph` til ikonet (512×512).
 */
const GAMES = [
  {
    id: 1, file: 'FleetBot', title: ['Fleet', 'Bot'],
    bg: '#0c3753', deep: '#06121e', accent: '#ffb703', bot: true, pattern: 'none', scatter: 'naval',
    genre: { no: 'Strategi · bot / online', en: 'Strategy · bot / online' },
    tagline: { no: 'Finn flåten deres før de finner din.', en: 'Find their fleet before they find yours.' },
    // Exported by FleetBot's npm run art -- --spillarena ../../SpillArena.
    // Local copies keep this repository's art build independent of FleetBot.
    art: (lang) => fleetArt(lang),
    icon: () => readFileSync(join(ROOT, 'src/assets/games/art/fleetbot-icon.svg'), 'utf8'),
  },
  {
    id: 2, file: 'HangBot', title: ['Hang', 'Bot'],
    bg: '#20262e', deep: '#101419', accent: '#b9ee64', ink: '#f5f7f0', bot: true, pattern: 'none', scatter: 'letters',
    genre: { no: 'Ordspill · alene / venner', en: 'Word game · solo / friends' },
    tagline: { no: 'Gjett ordet før tegningen er ferdig.', en: 'Guess the word before the drawing is done.' },
    word: { no: ['S', 'P', '?', 'L', 'L'], en: ['W', 'O', '?', 'D', 'S'] },
    art: (lang, game) => hangArt(game.word[lang], game),
    glyph: (game) => hangGlyph(game),
  },
  {
    id: 3, file: 'ScribbleBot', title: ['Scribble', 'Bot'],
    bg: '#2d3050', deep: '#141728', accent: '#b79bff', ink: '#f4f2ff', bot: true, pattern: 'none', scatter: 'doodle',
    genre: { no: 'Tegnespill · alene / venner', en: 'Drawing game · solo / friends' },
    tagline: { no: 'Gjett tegningen før tiden renner ut.', en: 'Guess the doodle before the clock runs out.' },
    hint: { no: '_ _ _ _ b _ _', en: '_ _ _ _ b _ _ _' },
    guesses: { no: ['skip', 'seilbat', 'seilbåt'], en: ['ship', 'sailbot', 'sailboat'] },
    art: (lang, game) => scribbleArt(lang, game),
    glyph: (game) => scribbleGlyph(game),
  },
  {
    id: 4, file: 'AtlasMaster', title: ['Atlas', 'Master'],
    // Samme nattkart som spillet selv: marineblå grunn og limegrønn aksent.
    bg: '#0e5a63', deep: '#04242a', accent: '#c8ff3c', ink: '#effaf8', pattern: 'grid',
    genre: { no: 'Geografi', en: 'Geography' },
    tagline: { no: 'Land, hovedsteder og byer – på tid.', en: 'Countries, capitals and cities – against the clock.' },
    question: { no: 'Hvor er Norge?', en: 'Where is Norway?' },
    art: (lang, game) => atlasArt(game.question[lang], game),
    glyph: (game) => atlasGlyph(game),
  },
  {
    id: 5, file: 'ProportionPanic', title: ['Proportion', 'Panic'],
    bg: '#ea580c', deep: '#431407', accent: '#fef08a',
    genre: { no: 'Estimering', en: 'Estimation' },
    tagline: { no: 'Hvor stort er det egentlig? Stol på øyemålet.', en: 'How big is it really? Trust your eye.' },
    known: { no: '5,5 m', en: '5.5 m' },
    art: (lang, game) => proportionArt(lang, game),
    glyph: (game) => proportionGlyph(game),
  },
  {
    id: 6, file: 'PixelPanic', title: ['Pixel', 'Panic'],
    bg: '#c026d3', deep: '#4a044e', accent: '#fbcfe8',
    genre: { no: 'Bildequiz', en: 'Picture quiz' },
    tagline: { no: 'Gjett bildet før pikslene avslører det.', en: 'Name the picture before the pixels give it away.' },
    guess: { no: 'Fjellet Fuji?', en: 'Mount Fuji?' },
    button: { no: 'Gjett', en: 'Guess' },
    art: (lang, game) => pixelArt(game.guess[lang], game.button[lang], game),
    glyph: () => pixelFrame(76, 76, 360, 5, 8),
  },
  {
    id: 7, file: 'EraShuffle', title: ['Era', 'Shuffle'],
    // Samme nattblå flate og ravgule aksent som spillets forside etter redesignet.
    bg: '#2f4fd8', deep: '#0b1550', accent: '#ffc08a', ink: '#f6f7ff', pattern: 'rings',
    genre: { no: 'Historie', en: 'History' },
    tagline: { no: 'Fem øyeblikk. Én tidslinje. Ny hver dag.', en: 'Five moments. One timeline. New every day.' },
    cards: {
      no: [['VERDEN', 'Berlinmuren faller'], ['VITENSKAP', 'Månelandingen'], ['VITENSKAP', 'Smarttelefonen']],
      en: [['WORLD', 'The Berlin Wall falls'], ['SCIENCE', 'The Moon landing'], ['SCIENCE', 'The smartphone']],
    },
    art: (lang, game) => eraArt(game.cards[lang], game),
    glyph: (game) => eraGlyph(game),
  },
  {
    id: 8, file: 'MelodyRush', title: ['Melody', 'Rush'],
    bg: '#fbbf24', deep: '#b45309', accent: '#7c2d12', ink: '#2b1705', dots: '#2b1705',
    genre: { no: 'Musikkquiz', en: 'Music quiz' },
    tagline: { no: 'Kjenn igjen låten på et sekund.', en: 'Name the song in a single second.' },
    art: () => melodyArt(),
    glyph: () => melodyGlyph(),
  },
  {
    id: 9, file: 'Hitline', title: ['Hit', 'line'],
    bg: '#be123c', deep: '#4c0519', accent: '#fde68a', pattern: 'lines',
    bannerOffsetY: -18, // Gi Beta-merket plass under slagordet på små spillkort.
    genre: { no: 'Musikktidslinje', en: 'Music timeline' },
    tagline: { no: 'Kjenn igjen låten. Finn plassen i tiden.', en: 'Know the song. Find its place in time.' },
    art: () => hitlineArt(),
    glyph: () => hitlineGlyph(),
  },
  {
    id: 10, file: 'SipZone', title: ['Sip', 'Zone'],
    bg: '#153a30', deep: '#081f19', accent: '#ff825b', ink: '#f6f0dc',
    bannerOffsetY: -18,
    genre: { no: 'Festleker', en: 'Party games' },
    tagline: { no: 'Gode venner. Bare én runde til.', en: 'Good friends. Just one more round.' },
    art: (lang) => sipZoneArt(lang),
    glyph: () => sipZoneGlyph(),
  },
  {
    id: 11, file: 'Cracked', title: ['Cracked'],
    bg: '#6b1d2e', deep: '#2a0a12', accent: '#f2b544', ink: '#f6efe6', pattern: 'hatch',
    bannerOffsetY: -18,
    genre: { no: 'Daglig ordgåte', en: 'Daily word puzzle' },
    tagline: { no: 'Knekk dagens kodeord. Pilene viser vei.', en: 'Crack today’s code word. Follow the arrows.' },
    art: (lang) => crackedArt(lang),
    glyph: () => crackedGlyph(),
  },
  {
    id: 12, file: 'ChainRoll', title: ['Chain', 'Roll'],
    bg: '#7a5a8c', deep: '#4a3148', accent: '#ffc43d', ink: '#fff7ea', pattern: 'none',
    bannerOffsetY: -18,
    genre: { no: 'Kulebane', en: 'Marble run' },
    tagline: { no: 'Færrest brikker, eller flest poeng.', en: 'Fewest pieces, or most points.' },
    art: () => chainRollArt(),
    glyph: () => chainRollGlyph(),
  },
]

// ---- FleetBot: brettet og admiralen fra spillet, i botskjermen

/** Admiralen (eksportert fra FleetBot) med en snakkeboble over brettet. */
function fleetArt(lang) {
  const board = readFileSync(join(ROOT, 'src/assets/games/art/fleetbot-board.svg'), 'utf8')
  const captain = readFileSync(join(ROOT, 'src/assets/games/art/fleetbot-captain.svg'), 'utf8')
    .replace(/<svg ([^>]*?)width="236" height="236"/, '<svg x="-6" y="318" width="200" height="200" $1')
  const line = lang === 'no' ? 'Overgi dere?' : 'Surrender?'
  const w = measure(line, FONTS.sansBold, 21) + 44
  return board + captain
    + `<path d="M176 372l-28 34 34-12z" fill="#fffaf0"/><rect x="170" y="340" width="${r1(w)}" height="50" rx="25" fill="#fffaf0"/>`
    + text(line, FONTS.sansBold, 21, 170 + w / 2, 365, { fill: '#0c1e2e', anchor: 'middle', middle: true })
}

// ---- HangBot: håndtegnet galge, en liten bot og bokstavbrikker

/** Static counterpart of HangBot's current BotMascot: keep its face and proportions. */
function hangHead() {
  return `<path d="M120 46V25" stroke="#b9ee64" stroke-width="7" stroke-linecap="round"/>
<circle cx="120" cy="20" r="9" fill="#b9ee64"/>
<rect x="28" y="81" width="20" height="42" rx="9" fill="#b9ee64"/>
<rect x="192" y="81" width="20" height="42" rx="9" fill="#b9ee64"/>
<rect x="42" y="45" width="156" height="116" rx="37" fill="#2c353b" stroke="#b9ee64" stroke-width="3"/>
<rect x="57" y="63" width="126" height="74" rx="24" fill="#141c21"/>
<g stroke="#b9ee64" stroke-width="7" stroke-linecap="round" fill="none"><path d="M78 98q8-16 17 0M145 98q8-16 17 0"/><path d="M107 113q13 13 26 0" stroke-width="4"/></g>
<path d="M66 53h38" stroke="#fff" stroke-opacity=".18" stroke-width="3" stroke-linecap="round"/>`
}

function hangMascot() {
  return `<ellipse cx="120" cy="238" rx="65" ry="9" fill="#000" opacity=".24"/>`
    + hangHead()
    + `<path d="M91 160v12h58v-12" fill="#b9ee64" opacity=".7"/>
<rect x="72" y="171" width="96" height="48" rx="20" fill="#2c353b" stroke="#b9ee64" stroke-width="3"/>
<g stroke="#b9ee64" stroke-width="12" stroke-linecap="round" fill="none"><path d="M90 219v9m60-9v9"/><path d="M169 184q24 5 30-15M71 186q-20 8-26-2"/></g>
<path d="M115 185h10l-6 10h8l-13 13 4-12h-8z" fill="#b9ee64"/>`
}

/** Same hand-drawn paths as HangBot's Gallows; one stroke left, like the reference. */
function hangDrawing() {
  const frame = [
    'M10 208Q58 205 106 208.5',
    'M38 208Q35.5 112 38 18',
    'M38 18Q84 15.5 130 18.5',
    'M38 48Q51 33 65 20',
    'M130 18.5Q131.5 34 130 50',
  ]
  const body = [
    'M130 50C138.5 50 146 56.5 146 64.5C146 73 139 79.5 130 79.5C121 79.5 114 72.5 114 64.5C114 56 121.5 50 130 50',
    'M130 79.5Q127.5 108 130 136',
    'M130 93Q117 105 105 119',
    'M130 93Q143 105 155 118',
    'M130 136Q118 156 107 176',
  ]
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + frame.map((d) => `<path d="${d}" stroke="#81909a" stroke-width="3.5"/>`).join('')
    + body.map((d) => `<path d="${d}" stroke="#b9ee64" stroke-width="4.5"/>`).join('')
    + '</g>'
}

function hangArt(word, game) {
  let out = g('transform="translate(50 -8) scale(1.48)"', hangDrawing())
  // The mascot cheers from the side, leaving the drawing as the main illustration.
  out += g('transform="translate(330 151) scale(.55)"', hangMascot())
  const w = 84, gap = 14, start = (500 - (5 * w + 4 * gap)) / 2
  word.forEach((letter, i) => {
    const x = start + i * (w + gap), blank = letter === '?'
    out += tile(x, 346, w, 90, blank ? '#2c353b' : game.accent, { r: 20, depth: 7, gloss: !blank })
    if (blank) out += `<path d="M${x + 24} 406h36" stroke="${game.accent}" stroke-width="4" stroke-linecap="round"/>`
    else out += text(letter, FONTS.sansBold, 52, x + w / 2, 391, { fill: '#152006', anchor: 'middle', middle: true })
  })
  const rack = ['A', 'E', 'I', 'O', 'R', 'T', 'N']
  rack.forEach((letter, i) => {
    const x = 37 + i * 62, missed = i === 0 || i === 1, hit = word.includes(letter)
    out += tile(x, 476, 50, 44, missed ? '#533239' : hit ? game.accent : '#303840', { r: 12, depth: 4, gloss: false })
    out += text(letter, FONTS.sansBold, 19, x + 25, 498, { fill: missed ? '#f59391' : hit ? '#152006' : '#b1b8c2', anchor: 'middle', middle: true })
    if (missed) out += `<path d="M${x + 13} 506l24-16" stroke="#f59391" stroke-width="2" stroke-linecap="round"/>`
  })
  return out
}

function hangGlyph() {
  return g('transform="translate(85 30) scale(1.9)"', hangDrawing())
}

// ---- ScribbleBot: et lerret fra spillet, gjetninger i farger og maskoten med blyanten

/*
 * Tegningen på lerretet er ekte spillkunst: seilbåten fra ScribbleBot sin
 * shared/art.ts, eksportert med spillets egen strekrenderer. Maskoten er den
 * samme som i ScribbleBot sin logo. Fargene følger spillets lilla og marine.
 */
const SCRIBBLE = { ink: '#25304b', purple: '#9271d9', lilac: '#bda5f2', paper: '#ffffff', orange: '#ffad42', blush: '#f4a5b8' }

const sailboatDrawing = () => readFileSync(join(ROOT, 'src/assets/games/art/scribblebot-sailboat.svg'), 'utf8')
  .replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<!--[\s\S]*?-->/g, '')

/** ScribbleBot sin maskot (logoen), 140×140, med en blyant i hånda. */
function scribbleMascot(x, y, size) {
  const c = SCRIBBLE
  return g(`transform="translate(${x} ${y}) scale(${r1(size / 140 * 1000) / 1000})"`,
    `<ellipse cx="70" cy="134" rx="44" ry="6" fill="#000" opacity=".22"/>`,
    `<path d="M69 27V15" stroke="${c.ink}" stroke-width="5" stroke-linecap="round"/><circle cx="69" cy="12" r="7" fill="${c.orange}"/>`,
    `<rect x="22" y="31" width="96" height="82" rx="29" fill="${c.purple}"/>`,
    `<path d="M26 58V85M114 58V85" stroke="${c.lilac}" stroke-width="12" stroke-linecap="round"/>`,
    `<rect x="33" y="43" width="74" height="52" rx="19" fill="#f6f4ff"/>`,
    `<rect x="46" y="60" width="9" height="16" rx="4.5" fill="${c.ink}"/><rect x="85" y="60" width="9" height="16" rx="4.5" fill="${c.ink}"/>`,
    `<path d="M62 79Q70 87 79 79" fill="none" stroke="${c.ink}" stroke-width="3" stroke-linecap="round"/>`,
    `<circle cx="41" cy="78" r="4" fill="${c.blush}"/><circle cx="101" cy="78" r="4" fill="${c.blush}"/>`,
    `<path d="M42 114L32 128M98 114L108 128" stroke="${c.purple}" stroke-width="10" stroke-linecap="round"/>`,
    `<path d="M109 110L128 78" stroke="${c.orange}" stroke-width="10" stroke-linecap="round"/><path d="M129 75L133 67L134 79Z" fill="${c.ink}"/>`)
}

/** En malingsklatt bak lerretet. */
function paintSplat(x, y, size, color) {
  return g(`transform="translate(${x} ${y}) scale(${r1(size / 200 * 1000) / 1000})"`,
    `<path fill="${color}" d="M104 18c18 2 22 22 38 26s34-6 40 10-14 26-10 42 26 24 18 40-30 8-40 20-6 34-24 36-20-22-36-26-34 12-44-2 8-30 0-44-30-16-26-34 28-12 38-24 14-46 46-44Z"/>`,
    `<circle cx="178" cy="26" r="7" fill="${color}"/><circle cx="20" cy="174" r="9" fill="${color}"/>`)
}

/** Lerretet: topplinje med bot og klokke, ordhint, og tegningen. */
function scribbleCanvas(x, y, w, hint) {
  const c = SCRIBBLE, h = w * 0.86, head = 50
  const drawH = h - head - 40, drawW = drawH * 4 / 3
  let out = cardShadow(x, y, w, h, 22, 14, 0.3)
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="${c.paper}"/>`
  out += `<path d="M${x} ${y + 22}a22 22 0 0 1 22 -22h${w - 44}a22 22 0 0 1 22 22v${head - 22}h${-w}Z" fill="#eef0f7"/>`
  out += scribbleMascot(x + 14, y + 7, 36)
  out += text('ScribbleBot', FONTS.sansBold, 16, x + 58, y + head / 2, { fill: c.ink, middle: true })
  out += `<rect x="${x + w - 72}" y="${y + 11}" width="58" height="28" rx="10" fill="#fff"/>`
  out += text('42s', FONTS.sansBold, 15, x + w - 43, y + 25, { fill: c.ink, middle: true, anchor: 'middle' })
  out += text(hint, FONTS.sansBold, 22, x + w / 2, y + head + 24, { fill: c.ink, middle: true, anchor: 'middle', tracking: 6, opacity: 0.85 })
  out += `<svg x="${r1(x + (w - drawW) / 2)}" y="${r1(y + head + 36)}" width="${r1(drawW)}" height="${r1(drawH)}" viewBox="140 90 720 540">${sailboatDrawing()}</svg>`
  return out
}

/** En gjetning som en flis: rød = feil, oransje = nesten, grønn = riktig. */
function guessChip(x, y, label, kind) {
  const colors = { wrong: '#f45b69', close: '#ffad42', right: '#48b99a' }
  const color = colors[kind], w = measure(label, FONTS.sansBold, 19) + 74
  let out = tile(x - w, y, w, 46, color, { r: 15, depth: 5 })
  out += text(label, FONTS.sansBold, 19, x - w + 20, y + 24, { fill: kind === 'close' ? '#3b2405' : '#fff', middle: true })
  const ix = x - 30, iy = y + 23, stroke = kind === 'close' ? '#3b2405' : '#fff'
  out += kind === 'right'
    ? `<path d="M${ix - 8} ${iy}l6 6l11 -13" fill="none" stroke="${stroke}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`
    : kind === 'wrong'
      ? `<path d="M${ix - 7} ${iy - 7}l14 14M${ix + 7} ${iy - 7}l-14 14" stroke="${stroke}" stroke-width="4" stroke-linecap="round"/>`
      : `<circle cx="${ix}" cy="${iy}" r="7" fill="none" stroke="${stroke}" stroke-width="4"/>`
  return out
}

function scribbleArt(lang, game) {
  const g1 = game.guesses[lang]
  let out = paintSplat(-10, 10, 190, '#9271d9') + paintSplat(370, 70, 150, '#ffad42')
  out += g('transform="rotate(-3 250 230)"', scribbleCanvas(30, 40, 430, game.hint[lang]))
  out += guessChip(510, 352, g1[0], 'wrong') + guessChip(510, 410, g1[1], 'close') + guessChip(510, 468, g1[2], 'right')
  out += scribbleMascot(-20, 330, 170)
  return out
}

function scribbleGlyph() {
  let out = paintSplat(40, 40, 170, '#9271d9') + paintSplat(330, 300, 150, '#ffad42')
  out += g('transform="rotate(-5 230 220)"', cardShadow(70, 90, 330, 250, 26, 14, 0.3),
    `<rect x="70" y="90" width="330" height="250" rx="26" fill="#fff"/>`,
    `<svg x="85" y="102" width="300" height="225" viewBox="140 90 720 540">${sailboatDrawing()}</svg>`)
  out += scribbleMascot(250, 230, 230)
  return out
}

// ---- AtlasMaster: en ekte jordklode med Norge uthevet, en nål og et spørsmål

/*
 * Landene er Natural Earth i 1:50 mill. (world-atlas), projisert ortografisk
 * med d3-geo, samme projeksjon som et fotografi av jorda. Kloden er dreid så
 * Europa vender mot oss og Norge ligger øverst, der nåla står.
 */
const WORLD = (() => {
  const topology = JSON.parse(readFileSync(join(ROOT, 'node_modules/world-atlas/countries-50m.json'), 'utf8'))
  return feature(topology, topology.objects.countries).features
})()
const GLOBE_CENTER = [-14, -48]
const NORWAY_PIN = [18.9, 69.6]

/*
 * Landene får fargen til regionen de hører til i AtlasMaster, slik forsidekartet
 * der viser dem. Id-ene er de samme M49-kodene som world-atlas bruker, og
 * listene er kopiert fra AtlasMaster/src/components/menu/WorldMapPicker.tsx -
 * endres regionene der, må de endres her også. Rekkefølgen betyr noe: Russland
 * ligger i både Asia og Europa, og havner i den første som treffer.
 */
const ATLAS_REGIONS = [
  ['#1f9bb0', [28, 44, 52, 84, 124, 188, 192, 212, 214, 222, 308, 320, 332, 340, 388, 484, 558, 591, 659, 662, 670, 780, 840, 304, 660, 533, 60, 92, 136, 531, 500, 630, 652, 663, 666, 534, 796, 850]],
  ['#3f6fd6', [36, 242, 296, 520, 554, 583, 584, 585, 598, 882, 90, 776, 798, 548, 16, 184, 316, 540, 570, 580, 574, 258, 612, 772, 876]],
  ['#8394aa', [10]],
  ['#d07a1e', [4, 31, 50, 51, 64, 96, 104, 116, 144, 156, 158, 268, 356, 360, 364, 368, 376, 392, 398, 400, 408, 410, 414, 417, 418, 422, 458, 496, 512, 524, 586, 608, 626, 634, 643, 682, 704, 760, 762, 764, 784, 792, 795, 860, 887]],
  ['#3f9a45', [12, 24, 72, 108, 120, 132, 140, 148, 174, 178, 180, 204, 226, 231, 232, 262, 266, 270, 288, 324, 384, 404, 426, 430, 434, 450, 454, 466, 478, 480, 504, 508, 516, 562, 566, 624, 646, 678, 686, 690, 694, 706, 710, 716, 728, 729, 748, 768, 788, 800, 818, 834, 854, 894, 732]],
  ['#16a08e', [32, 68, 76, 152, 170, 218, 328, 600, 604, 740, 858, 862]],
  ['#7458e6', [8, 40, 56, 70, 100, 112, 191, 196, 203, 208, 233, 246, 250, 276, 300, 348, 352, 372, 380, 428, 440, 442, 470, 498, 499, 528, 578, 616, 620, 642, 643, 688, 703, 705, 724, 752, 756, 804, 807, 826]],
].map(([color, ids]) => [color, new Set(ids)])

/** Land utenfor en spillbar region, Verden i AtlasMaster. */
const ATLAS_OTHER = '#2a3550'

function landColor(country) {
  const code = Number(country.id)
  return ATLAS_REGIONS.find(([, ids]) => ids.has(code))?.[0] ?? ATLAS_OTHER
}

function pinMark(tipX, tipY, pr, fill, stroke) {
  const px = tipX, py = tipY - pr * 2.3
  return `<path d="M${r1(px)} ${r1(tipY)}C${r1(px - pr * 0.5)} ${r1(py + pr * 1.4)} ${r1(px - pr)} ${r1(py + pr * 0.8)} ${r1(px - pr)} ${r1(py)}A${r1(pr)} ${r1(pr)} 0 1 1 ${r1(px + pr)} ${r1(py)}C${r1(px + pr)} ${r1(py + pr * 0.8)} ${r1(px + pr * 0.5)} ${r1(py + pr * 1.4)} ${r1(px)} ${r1(tipY)}Z" fill="${fill}" stroke="${stroke}" stroke-width="${r1(pr * 0.12)}"/>`
    + `<circle cx="${r1(px)}" cy="${r1(py)}" r="${r1(pr * 0.38)}" fill="${stroke}"/>`
}

/**
 * Slipper punkter som ligger nærmere det forrige enn `tolerance` piksler, etter
 * projeksjonen. 1:50 mill. har detaljer ingen ser i et banner på 1200 piksler,
 * og uten dette ble kloden alene over en halv megabyte.
 */
function thin(stream, tolerance) {
  let ring = null
  return {
    point(x, y) {
      const last = ring[ring.length - 1]
      if (last && Math.hypot(x - last[0], y - last[1]) < tolerance) { ring.pending = [x, y]; return }
      ring.push([x, y]); ring.pending = null
    },
    lineStart() { ring = [] },
    lineEnd() {
      if (ring.pending) ring.push(ring.pending)
      // øyer mindre enn et par piksler blir bare støy: dropp hele ringen
      const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
      const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
      if (ring.length >= 2 && size >= tolerance * 1.5) {
        stream.lineStart()
        for (const [x, y] of ring) stream.point(x, y)
        stream.lineEnd()
      }
      ring = null
    },
    polygonStart() { stream.polygonStart() },
    polygonEnd() { stream.polygonEnd() },
    sphere() { stream.sphere?.() },
  }
}

function globe(cx, cy, radius, game, { pin = true } = {}) {
  const projection = geoOrthographic().scale(radius).translate([cx, cy]).rotate(GLOBE_CENTER).clipAngle(90).precision(0.5)
  const path = geoPath({ stream: (output) => projection.stream(thin(output, radius / 80)) }).digits(1)
  const ink = shade(game.deep, 0.4)

  // ett path-element per farge, ikke per land: samme bilde, en brøkdel av markupen
  const byColor = new Map()
  let norway = ''
  for (const country of WORLD) {
    const d = path(country)
    if (!d) continue
    if (country.properties.name === 'Norway') { norway = d; continue }
    const color = landColor(country)
    byColor.set(color, (byColor.get(color) ?? '') + d)
  }

  let out = `<defs>
<radialGradient id="ocean" cx="0.4" cy="0.35" r="0.75"><stop offset="0" stop-color="${mix(game.bg, '#1e3a8a', 0.55)}"/><stop offset="1" stop-color="${shade(game.deep, 0.35)}"/></radialGradient>
<radialGradient id="globe-light" cx="0.32" cy="0.26" r="0.7"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="globe-shade" cx="0.5" cy="0.5" r="0.5"><stop offset="0.72" stop-color="${ink}" stop-opacity="0"/><stop offset="1" stop-color="${ink}" stop-opacity="0.55"/></radialGradient>
</defs>`
  // skygge, atmosfære og hav
  out += `<circle cx="${cx}" cy="${r1(cy + radius * 0.06)}" r="${radius}" fill="#000" fill-opacity="0.25"/>`
  out += `<circle cx="${cx}" cy="${cy}" r="${r1(radius + 10)}" fill="none" stroke="${game.accent}" stroke-opacity="0.12" stroke-width="10"/>`
  out += `<circle cx="${cx}" cy="${cy}" r="${r1(radius + 3)}" fill="none" stroke="${game.accent}" stroke-opacity="0.35" stroke-width="4"/>`
  out += `<path d="${path({ type: 'Sphere' })}" fill="url(#ocean)"/>`
  out += `<path d="${path(geoGraticule10())}" fill="none" stroke="#fff" stroke-opacity="0.13" stroke-width="1"/>`
  // landene, med grensene som en tynn mørk strek
  for (const [color, d] of byColor) out += `<path d="${d}" fill="${color}" stroke="${ink}" stroke-opacity="0.45" stroke-width="0.7" stroke-linejoin="round"/>`
  // Norge lyser opp som det valgte stedet i en runde
  out += `<path d="${norway}" fill="${game.accent}" stroke="${ink}" stroke-opacity="0.6" stroke-width="0.9" stroke-linejoin="round"/>`
  // lys og mørk kant, så den ser rund ut
  out += `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="url(#globe-light)"/>`
  out += `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="url(#globe-shade)"/>`
  out += `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#fff" stroke-opacity="0.25" stroke-width="2"/>`
  if (pin) {
    const [x, y] = projection(NORWAY_PIN)
    out += pinMark(x, y, radius * 0.075, game.accent, ink)
  }
  return out
}

function atlasArt(question, game) {
  let out = globe(260, 230, 205, game)
  const size = 26, w = measure(question, FONTS.sansSemi, size) + 64
  const x = 260 - w / 2, y = 456
  out += cardShadow(x, y, w, 58, 29, 8, 0.2)
  out += `<rect x="${r1(x)}" y="${y}" width="${r1(w)}" height="58" rx="29" fill="#ffffff"/>`
  out += text(question, FONTS.sansSemi, size, 260, y + 29, { fill: shade(game.deep, 0.1), anchor: 'middle', middle: true })
  return out
}

/**
 * Ikonet er kompasset fra AtlasMasters eget app-ikon (AtlasMaster/public/favicon.svg),
 * forstørret fra 64- til 512-rutenettet, så spillet ser likt ut i lobbyen og på
 * hjemskjermen.
 */
function atlasGlyph(game) {
  const k = 7
  const c = game.accent
  return `<g transform="translate(${256 - 32 * k} ${256 - 32 * k}) scale(${k})">`
    + `<circle cx="32" cy="32" r="21" fill="none" stroke="${c}" stroke-width="2.6" opacity=".45"/>`
    + `<path d="M32 6v6M58 32h-6M32 58v-6M6 32h6" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`
    + `<path d="m32 13 7 19H25Z" fill="${c}"/>`
    + `<path d="m32 51 7-19H25Z" fill="#8a9bb8"/>`
    + `<circle cx="32" cy="32" r="3.2" fill="${game.deep}" stroke="${c}" stroke-width="2"/>`
    + `</g>`
}

// ---- ProportionPanic: en giraff og en seilbåt, en linjal mellom dem, og
// spørsmålet om hvor høy båten er

const GIRAFFE = { coat: '#fcd34d', spot: '#b45309', dark: '#431407' }

/**
 * En giraff som ser mot høyre, med bakken på y = 360 og hodet rundt y = 0.
 * Flekkene er avrundede brikker, samme form som i logoen, klippet til
 * kroppen og halsen.
 */
function giraffe(id) {
  const { coat, spot, dark } = GIRAFFE
  const body = `<rect x="20" y="168" width="150" height="78" rx="39"/>`
  const neck = `<path d="M118 206L174 178L204 32L178 22Z"/>`
  let spots = ''
  const places = [
    [34, 182, 22, 8], [64, 176, 26, -6], [98, 182, 24, 10], [132, 178, 22, -4], [46, 214, 24, -8],
    [80, 212, 22, 6], [114, 214, 26, -10], [148, 206, 20, 4], [150, 150, 20, 8], [158, 112, 18, -6],
    [168, 76, 16, 10], [176, 44, 14, -4], [134, 180, 18, 12],
  ]
  for (const [x, y, size, angle] of places) {
    spots += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r1(size * 0.3)}" fill="${spot}" transform="rotate(${angle} ${x + size / 2} ${y + size / 2})"/>`
  }
  let out = `<defs><clipPath id="${id}">${body}${neck}</clipPath></defs>`
  // halen, bak alt annet
  out += `<path d="M24 190Q4 214 10 250" fill="none" stroke="${coat}" stroke-width="5" stroke-linecap="round"/><ellipse cx="10" cy="256" rx="6" ry="10" fill="${dark}"/>`
  // beina: de bakerste litt mørkere, for dybde
  for (const [x, far] of [[44, true], [128, true], [30, false], [114, false]]) {
    const color = far ? shade(coat, 0.18) : coat
    out += `<rect x="${x}" y="222" width="16" height="132" rx="8" fill="${color}"/><rect x="${x - 1}" y="346" width="18" height="14" rx="5" fill="${dark}"/>`
    out += `<rect x="${x + 1}" y="282" width="14" height="10" rx="4" fill="${spot}" fill-opacity="0.55"/>`
  }
  out += `<g fill="${coat}">${body}${neck}</g>`
  out += `<g clip-path="url(#${id})">${spots}</g>`
  // manen langs baksiden av halsen
  out += `<path d="M174 30L124 196" stroke="${spot}" stroke-width="9" stroke-linecap="round" stroke-dasharray="1 13"/>`
  // hodet
  out += g('transform="rotate(-14 194 20)"',
    `<path d="M182 4L178 -18M196 2L196 -20" stroke="${coat}" stroke-width="6" stroke-linecap="round"/>`,
    `<circle cx="178" cy="-20" r="5.5" fill="${dark}"/><circle cx="196" cy="-22" r="5.5" fill="${dark}"/>`,
    `<ellipse cx="170" cy="12" rx="13" ry="6" fill="${shade(coat, 0.12)}" transform="rotate(-25 170 12)"/>`,
    `<rect x="166" y="2" width="70" height="34" rx="17" fill="${coat}"/>`,
    `<rect x="214" y="12" width="24" height="22" rx="11" fill="${tint(spot, 0.45)}"/>`,
    `<circle cx="196" cy="14" r="4" fill="${dark}"/><circle cx="197.5" cy="12.5" r="1.3" fill="#fff"/>`,
    `<circle cx="228" cy="20" r="2" fill="${dark}"/>`)
  return out
}

/** En seilbåt med vannlinja på y = 360 og mastetoppen på y = 40. */
function sailboat() {
  return `<path d="M100 40L128 48L100 56Z" fill="#fef08a"/>`
    + `<rect x="96" y="38" width="7" height="282" rx="3" fill="#f8fafc"/>`
    + `<path d="M92 56L92 300L10 300Z" fill="#fffaf0"/>`
    + `<path d="M92 112L46 300M92 190L28 300" stroke="#f1dfc4" stroke-width="2"/>`
    + `<path d="M108 74L108 300L188 300Z" fill="#fff" fill-opacity="0.82"/>`
    + `<path d="M6 304H100" stroke="#e2e8f0" stroke-width="6" stroke-linecap="round"/>`
    + `<path d="M0 316L204 316L178 358L26 358Z" fill="#1e3a8a"/>`
    + `<path d="M7 327L197 327" stroke="#fff" stroke-opacity="0.85" stroke-width="5"/>`
    + `<circle cx="60" cy="342" r="5" fill="#93c5fd"/><circle cx="84" cy="342" r="5" fill="#93c5fd"/>`
}

/**
 * Vann: en avrundet stripe som gresset under giraffen, med bølgetopper.
 * Overflaten er på y.
 */
function water(x, y, width) {
  const waves = Math.floor((width - 16) / 40)
  let crest = `M${x + 8} ${y + 6}`
  for (let k = 0; k < waves; k++) crest += 'q10 -10 20 0t20 0'
  const end = x + 8 + waves * 40
  return `<path d="${crest}V${y + 20}H${x + 8}Z" fill="#38bdf8"/>`
    + `<rect x="${x}" y="${y + 4}" width="${end - x + 8}" height="22" rx="11" fill="#38bdf8"/>`
    + `<path d="${crest}" fill="none" stroke="#e0f2fe" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`
}

function ruler(x, top, bottom, width, color, ink) {
  let out = `<rect x="${x}" y="${top}" width="${width}" height="${bottom - top}" rx="8" fill="${color}"/>`
  for (let y = bottom - 20, i = 1; y > top + 6; y -= 20, i++) {
    const long = i % 5 === 0
    out += `<path d="M${x} ${y}H${r1(x + (long ? width * 0.62 : width * 0.36))}" stroke="${ink}" stroke-width="${long ? 3 : 2}" stroke-linecap="round"/>`
  }
  return out
}

function measureChip(label, cx, cy, ink, fill = '#fff') {
  const w = measure(label, FONTS.serifItalic, 30) + 40
  return cardShadow(cx - w / 2, cy - 27, w, 54, 18, 7, 0.2)
    + `<rect x="${r1(cx - w / 2)}" y="${cy - 27}" width="${r1(w)}" height="54" rx="18" fill="${fill}"/>`
    + text(label, FONTS.serifItalic, 30, cx, cy, { fill: ink, anchor: 'middle', middle: true })
}

function proportionArt(lang, game) {
  const ink = shade(game.deep, 0.1)
  const ground = 455
  let out = ''
  // linjalen i midten, og stiplede linjer fra toppen av hver ting bort til den
  out += ruler(250, 60, ground, 30, '#fff7ed', shade(game.bg, 0.3))
  out += `<path d="M58 84H250M280 136H384" stroke="#fff" stroke-width="3" stroke-dasharray="6 7" stroke-opacity="0.9"/>`
  // giraffen ser mot venstre, bort fra linjalen
  out += `<rect x="0" y="${ground - 2}" width="246" height="14" rx="7" fill="#65a30d"/>`
  out += g(`transform="translate(246 ${ground - 360}) scale(-1 1)"`, giraffe('giraffe'))
  // båten på vannet
  out += water(284, ground - 10, 216)
  out += g(`transform="translate(290 ${ground - 356})"`, sailboat())
  out += measureChip(game.known[lang], 162, 46, ink)
  out += measureChip('? m', 430, 100, ink, game.accent)
  return out
}

function proportionGlyph(game) {
  const ground = 432
  return `<rect x="40" y="${ground - 2}" width="300" height="16" rx="8" fill="#65a30d"/>`
    + g(`transform="translate(312 ${ground - 360 * 0.96}) scale(-0.96 0.96)"`, giraffe('giraffe'))
    + ruler(372, 92, ground + 12, 44, '#fff7ed', shade(game.bg, 0.3))
}

// ---- PixelPanic: samme bilde i tre oppløsninger, et gjettefelt og tiden

/** Fargen i punktet (u, v) av et lite landskap med fjell, sol og eng. */
function scene(u, v) {
  const sun = Math.hypot(u - 0.74, v - 0.27) < 0.13
  const ridge = 0.32 + Math.abs(u - 0.42) * 1.15
  if (v > 0.8) return mix('#4ade80', '#15803d', (v - 0.8) / 0.2)
  if (v > ridge && u > -0.1 && u < 0.98) return v < 0.47 ? '#ffffff' : mix('#818cf8', '#4338ca', (v - 0.47) / 0.33)
  if (sun) return '#fde047'
  return mix('#7dd3fc', '#fbcfe8', v / 0.8)
}

function pixelFrame(x, y, size, n, gap) {
  const cell = (size - gap * (n + 1)) / n
  let out = cardShadow(x, y, size, size, size * 0.09, size * 0.04, 0.25)
  out += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r1(size * 0.09)}" fill="#1a1328"/>`
  for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
    const color = scene((col + 0.5) / n, (row + 0.5) / n)
    const px = x + gap + col * (cell + gap), py = y + gap + row * (cell + gap)
    out += n <= 8 ? tile(px, py, cell, cell, color, { depth: n <= 5 ? cell * 0.08 : 0, gloss: n <= 5 }) : `<rect x="${r1(px)}" y="${r1(py)}" width="${r1(cell + 0.6)}" height="${r1(cell + 0.6)}" fill="${color}"/>`
  }
  return out
}

function pixelArt(guess, button, game) {
  const ink = shade(game.deep, 0.1)
  let out = pixelFrame(0, 30, 150, 4, 6) + pixelFrame(175, 30, 150, 8, 3) + pixelFrame(350, 30, 150, 24, 0)
  ;['4×4', '8×8', '24×24'].forEach((label, i) => {
    out += text(label, FONTS.sansSemi, 17, 75 + i * 175, 215, { fill: '#fff', anchor: 'middle', opacity: 0.78 })
  })
  // gjettefeltet
  out += cardShadow(10, 268, 480, 78, 24, 8, 0.2)
  out += `<rect x="10" y="268" width="480" height="78" rx="24" fill="#fff"/>`
  out += text(guess, FONTS.serifItalic, 32, 40, 307, { fill: ink, middle: true })
  const bw = measure(button.toUpperCase(), FONTS.sansBold, 18, 2) + 44
  out += tile(474 - bw, 284, bw, 46, game.bg, { depth: 4 })
  out += text(button.toUpperCase(), FONTS.sansBold, 18, 474 - bw / 2, 307, { fill: '#fff', anchor: 'middle', middle: true, tracking: 2 })
  // tiden som er igjen
  for (let i = 0; i < 6; i++) out += tile(10 + i * 82, 400, 66, 22, i < 4 ? game.accent : '#ffffff', { opacity: i < 4 ? 1 : 0.22, depth: 4, gloss: false })
  return out
}

// ---- EraShuffle: tre vippede kort fra forsiden, og tidslinjen de skal inn på

const ERA_PAPER = [
  { bg: '#d8c9ff', ink: '#3a286e', tilt: -11, x: 0, y: 128, year: '1989', kind: 'wall' },
  { bg: '#ffdfb4', ink: '#6e3616', tilt: -2, x: 170, y: 76, year: '1969', kind: 'rocket' },
  { bg: '#bcebdc', ink: '#1b5549', tilt: 11, x: 340, y: 128, year: '2007', kind: 'phone' },
]

/** Små tegninger i kortenes strekstil, i et felt på 110×88. */
function eraIllustration(kind, color) {
  const open = `<g fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">`
  const halo = `<circle cx="55" cy="46" r="33" fill="${color}" fill-opacity="0.15" stroke="none"/>`
  if (kind === 'wall') return open + halo
    + `<path d="M24 68V34h22l-4 9 5 8-4 17ZM88 68V40H66l4 8-5 8 3 12Z" fill="${color}" fill-opacity="0.2"/>`
    + `<path d="M24 45h19M24 56h20M34 34v11M31 45v11M37 56v12M68 50h20M66 60h22M78 40v10M75 50v10M80 60v8M16 68h78"/>`
    + `<rect x="61" y="10" width="8" height="5" rx="1" transform="rotate(18 65 12)"/></g>`
  if (kind === 'rocket') return open + halo
    + `<path d="M28 9a9.5 9.5 0 1 0 6 15 8 8 0 0 1-6-15Z" fill="${color}" fill-opacity="0.3"/>`
    + `<g transform="rotate(35 55 46)"><path d="M50 62c0 6 2 10 5 15 3-5 5-9 5-15" fill="${color}" fill-opacity="0.3"/>`
    + `<path d="M55 12c6 5 9 13 9 24v22H46V36c0-11 3-19 9-24ZM46 44l-8 9v7h8M64 44l8 9v7h-8M46 48h18"/>`
    + `<circle cx="55" cy="32" r="4.5" fill="${color}" fill-opacity="0.3"/></g></g>`
  return open + halo + `<g transform="rotate(-8 55 44)"><rect x="38" y="10" width="34" height="66" rx="8"/>`
    + `<rect x="43" y="20" width="24" height="42" rx="2" fill="${color}" fill-opacity="0.2" stroke-width="2"/><path d="M51 15h8"/><circle cx="55" cy="69" r="3"/></g></g>`
}

function eraPaperCard(card, [category, label], game) {
  const w = 160, h = 250, x = card.x, y = card.y
  const cx = x + w / 2
  let out = cardShadow(x, y, w, h, 24, 14, 0.32)
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="24" fill="${card.bg}" stroke="#fff" stroke-opacity="0.45" stroke-width="2"/>`
  out += text(category, FONTS.sansBold, 12, cx, y + 34, { fill: card.ink, anchor: 'middle', tracking: 2.2, opacity: 0.8 })
  out += g(`transform="translate(${r1(cx - 55)} ${y + 46}) scale(1)"`, eraIllustration(card.kind, card.ink))
  out += text(card.year, FONTS.serif, 50, cx, y + 178, { fill: card.ink, anchor: 'middle' })
  const size = fit(label, FONTS.sansBold, w - 24, 16)
  out += text(label, FONTS.sansBold, size, cx, y + 222, { fill: card.ink, anchor: 'middle' })
  return g(`transform="rotate(${card.tilt} ${r1(cx)} ${y + h / 2})"`, out)
}

function eraArt(cards, game) {
  let out = ''
  for (const i of [0, 2, 1]) out += eraPaperCard(ERA_PAPER[i], cards[i], game)
  // tidslinjen: fem brikker, og den ene som mangler
  const y = 458
  out += `<path d="M30 ${y + 18}H470" stroke="#fff" stroke-opacity="0.3" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 12"/>`
  ;[0, 1, 2, 3, 4].forEach((i) => {
    const x = 36 + i * 90
    out += i === 2
      ? `<rect x="${x}" y="${y}" width="36" height="36" rx="10" fill="none" stroke="${game.accent}" stroke-width="3" stroke-dasharray="7 6"/>`
      : tile(x, y, 36, 36, i < 2 ? game.accent : '#5a6a94', { depth: 4, gloss: true })
  })
  return out
}

function eraGlyph(game) {
  let out = ''
  const cards = [
    { ...ERA_PAPER[0], x: 28, y: 170, tilt: -12 },
    { ...ERA_PAPER[2], x: 324, y: 170, tilt: 12 },
    { ...ERA_PAPER[1], x: 176, y: 96, tilt: -2 },
  ]
  for (const card of cards) {
    const w = 160, h = 250, cx = card.x + w / 2
    out += g(`transform="rotate(${card.tilt} ${r1(cx)} ${card.y + h / 2})"`,
      cardShadow(card.x, card.y, w, h, 24, 14, 0.32),
      `<rect x="${card.x}" y="${card.y}" width="${w}" height="${h}" rx="24" fill="${card.bg}" stroke="#fff" stroke-opacity="0.45" stroke-width="2"/>`,
      g(`transform="translate(${r1(cx - 55)} ${card.y + 40}) scale(1)"`, eraIllustration(card.kind, card.ink)),
      text(card.year, FONTS.serif, 54, cx, card.y + 196, { fill: card.ink, anchor: 'middle' }))
  }
  return out
}

// ---- MelodyRush: en plate, en equalizer av brikker og klippet du har hørt

function vinyl(cx, cy, radius, label) {
  let out = `<circle cx="${cx}" cy="${r1(cy + radius * 0.05)}" r="${radius}" fill="#000" fill-opacity="0.2"/>`
  out += `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="#1c1917"/>`
  for (const k of [0.92, 0.82, 0.72, 0.62, 0.52]) out += `<circle cx="${cx}" cy="${cy}" r="${r1(radius * k)}" fill="none" stroke="#fff" stroke-opacity="0.07" stroke-width="2"/>`
  out += `<path d="M${r1(cx - radius * 0.7)} ${r1(cy - radius * 0.45)}A${r1(radius * 0.84)} ${r1(radius * 0.84)} 0 0 1 ${r1(cx - radius * 0.1)} ${r1(cy - radius * 0.83)}" fill="none" stroke="#fff" stroke-opacity="0.22" stroke-width="${r1(radius * 0.05)}" stroke-linecap="round"/>`
  out += `<circle cx="${cx}" cy="${cy}" r="${r1(radius * 0.32)}" fill="${label}"/>`
  out += `<circle cx="${cx}" cy="${cy}" r="${r1(radius * 0.05)}" fill="#fbbf24"/>`
  return out
}

const EQ_COLORS = ['#f472b6', '#e879f9', '#c084fc', '#818cf8', '#38bdf8', '#2dd4bf', '#4ade80', '#a3e635']

function equalizer(x0, baseY, cell, gap, heights) {
  let out = ''
  heights.forEach((h, col) => {
    for (let k = 0; k < h; k++) out += tile(x0 + col * (cell + gap), baseY - (k + 1) * (cell + gap), cell, cell, EQ_COLORS[col % EQ_COLORS.length], { depth: cell * 0.12 })
  })
  return out
}

function melodyArt() {
  let out = vinyl(330, 215, 175, '#ea580c')
  out += equalizer(0, 448, 34, 6, [3, 5, 7, 4, 6, 8])
  // klippet: avspilling, og hvor mye du har hørt
  out += tile(0, 470, 52, 52, '#2b1705', { r: 26, depth: 0, gloss: false })
  out += `<path d="M20 483L37 496L20 509Z" fill="#fbbf24"/>`
  for (let i = 0; i < 6; i++) out += `<rect x="${70 + i * 72}" y="489" width="62" height="14" rx="7" fill="#2b1705" fill-opacity="${i < 2 ? 0.9 : 0.18}"/>`
  return out
}

function melodyGlyph() {
  return vinyl(300, 220, 150, '#ea580c') + equalizer(84, 430, 46, 8, [3, 5, 4])
}

// ---- Hitline: årsskala, utgitte låter og nålen for den ukjente sangen
function hitlineArt() {
  const cream = '#eef1f5', amber = '#ffb52e', red = '#ff563e'
  const yearX = year => 22 + (year - 1970) * 456 / 55
  let out = tile(0, 160, 500, 345, '#10142a', { r: 32, depth: 12, gloss: false })
  // Hvert merke svarer til ett år; tiårene er større og merket med hele årstall.
  for (let year = 1970; year <= 2025; year++) {
    const x = r1(yearX(year)), decade = year % 10 === 0
    out += `<path d="M${x} ${decade ? 429 : 442}V457" stroke="${amber}" stroke-opacity="${decade ? 1 : 0.35}" stroke-width="${decade ? 2 : 1}"/>`
    if (decade) out += text(String(year), FONTS.sansBold, 16, x, 483, { fill: amber, anchor: 'middle' })
  }
  const songs = [
    { year: 1976, title: 'Dancing Queen', artist: 'ABBA', color: amber, top: 186 },
    { year: 1985, title: 'Take on Me', artist: 'a-ha', color: '#ee7a9b', top: 293 },
    { year: 2013, title: 'Get Lucky', artist: 'Daft Punk', color: '#3fb8a8', top: 219 },
  ]
  for (const song of songs) {
    const x = r1(yearX(song.year))
    out += `<path d="M${x} ${song.top}V${song.top + 93}" stroke="${song.color}" stroke-width="2"/>`
    out += `<path d="M${x} ${song.top + 93}V424" stroke="${song.color}" stroke-opacity="0.3" stroke-width="1" stroke-dasharray="3 5"/>`
    out += text(String(song.year), FONTS.sansBold, 30, x + 11, song.top + 29, { fill: song.color })
    out += text(song.title, FONTS.sansBold, 17, x + 11, song.top + 56, { fill: cream })
    out += text(song.artist, FONTS.sans, 16, x + 11, song.top + 79, { fill: '#a3abc9' })
  }
  const needle = r1(yearX(1998))
  out += `<defs><linearGradient id="needle-glow"><stop stop-color="${red}" stop-opacity="0"/><stop offset="0.5" stop-color="${red}" stop-opacity="0.15"/><stop offset="1" stop-color="${red}" stop-opacity="0"/></linearGradient></defs>`
  out += `<rect x="${needle - 34}" y="119" width="68" height="348" fill="url(#needle-glow)"/>`
  out += `<path d="M${needle} 119V467" stroke="${red}" stroke-width="4" stroke-linecap="round"/>`
  out += tile(needle - 27, 65, 54, 54, red, { r: 27, depth: 4 })
  out += text('?', FONTS.sansBold, 33, needle, 92, { fill: cream, anchor: 'middle', middle: true })
  return out
}

function hitlineGlyph() {
  const amber = '#ffb52e'
  let out = '<rect x="48" y="64" width="416" height="384" rx="44" fill="#080c1b"/>'
  for (let i = 0; i <= 16; i++) out += `<path d="M${80 + i * 22} ${i % 4 === 0 ? 355 : 369}V394" stroke="${amber}" stroke-opacity="${i % 4 === 0 ? 1 : 0.4}" stroke-width="${i % 4 === 0 ? 4 : 2}"/>`
  for (const [x, top, color] of [[128, 257, amber], [202, 289, '#ee7a9b'], [366, 257, '#3fb8a8']]) {
    out += `<path d="M${x} ${top}V339" stroke="${color}" stroke-width="4"/>`
    out += `<path d="M${x + 13} ${top + 12}H${x + 52}" stroke="${color}" stroke-width="9" stroke-linecap="round"/>`
    out += `<path d="M${x + 13} ${top + 34}H${x + 56}M${x + 13} ${top + 51}H${x + 43}" stroke="#a3abc9" stroke-width="5" stroke-linecap="round"/>`
  }
  out += '<path d="M282 160V408" stroke="#ff563e" stroke-width="6" stroke-linecap="round"/>'
  out += '<circle cx="282" cy="136" r="31" fill="#ff563e"/>'
  out += text('?', FONTS.sansBold, 38, 282, 136, { fill: '#eef1f5', anchor: 'middle', middle: true })
  return out
}

// ---- SipZone: the green vors table, playing cards, a glass and a round party box.

function sipZoneCards() {
  const pine = '#153a30', paper = '#f6f0dc', coral = '#ff825b'
  const heart = (x, y, scale) => `<path transform="translate(${x} ${y}) scale(${scale})" d="M0 21C-9 12-34-2-34-21C-34-40-10-48 0-30C10-48 34-40 34-21C34-2 9 12 0 21Z" fill="#d65442"/>`
  let out = '<defs><pattern id="sip-card-pattern" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M10 0 20 10 10 20 0 10Z" fill="none" stroke="#f6f0dc" stroke-opacity=".55" stroke-width="1.5"/></pattern></defs>'
  out += g('transform="rotate(-16 160 260)"',
    cardShadow(62, 95, 190, 292, 16),
    `<rect x="62" y="95" width="190" height="292" rx="16" fill="${paper}"/>`,
    `<rect x="72" y="105" width="170" height="272" rx="9" fill="${coral}"/>`,
    '<rect x="79" y="112" width="156" height="258" rx="6" fill="url(#sip-card-pattern)"/>',
    `<circle cx="157" cy="241" r="38" fill="${paper}"/>`,
    text('S.', FONTS.serif, 49, 157, 241, {fill:pine,anchor:'middle',middle:true}))
  out += g('transform="rotate(12 288 294)"',
    cardShadow(193, 143, 190, 292, 16),
    `<rect x="193" y="143" width="190" height="292" rx="16" fill="${paper}"/>`,
    '<rect x="202" y="152" width="172" height="274" rx="9" fill="none" stroke="#153a3028"/>',
    text('A', FONTS.serif, 34, 208, 182, {fill:'#d65442'}),heart(219,204,.28),
    heart(288,294,1.35),
    g('transform="rotate(180 288 289)"',text('A',FONTS.serif,34,208,182,{fill:'#d65442'}),heart(219,204,.28)))
  return out
}

function sipZoneArt(lang) {
  const pine = '#153a30', paper = '#f6f0dc', coral = '#ff825b'
  let out = '<ellipse cx="265" cy="466" rx="230" ry="26" fill="#041c13" fill-opacity=".25"/>'
  out += sipZoneCards()
  out += g('transform="translate(342 10) rotate(12 55 90)"',
    `<ellipse cx="58" cy="184" rx="75" ry="20" fill="#eadc90"/>`,
    `<path d="M101 60H123Q145 60 145 85V117Q145 139 115 139H101" fill="none" stroke="${paper}" stroke-width="11"/>`,
    `<path d="M10 41H112L102 168Q58 184 18 168Z" fill="#e5ad49" stroke="${paper}" stroke-width="5"/>`,
    '<path d="M33 67 38 147M61 67 62 151M88 67 84 147" stroke="#f6f0dc" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/>',
    `<path d="M7 47Q-5 23 15 18Q18-2 38 8Q53-5 67 8Q88-1 94 15Q117 13 115 42L111 59Q98 67 85 54Q72 66 59 55Q46 66 33 54Q20 64 7 47Z" fill="${paper}"/>`)
  out += g('transform="rotate(-10 382 421)"',
    `<ellipse cx="382" cy="436" rx="83" ry="66" fill="#041c13"/>`,
    `<ellipse cx="382" cy="423" rx="83" ry="66" fill="${paper}"/>`,
    `<ellipse cx="382" cy="418" rx="77" ry="59" fill="${pine}" stroke="${coral}" stroke-width="3"/>`,
    text('SIP',FONTS.sansBold,32,382,413,{fill:paper,anchor:'middle'}),
    text('ZONE',FONTS.sansBold,25,382,441,{fill:coral,anchor:'middle'}),
    text(lang==='no'?'SEND VIDERE':'PASS IT ON',FONTS.sans,9,382,458,{fill:'#eadc90',anchor:'middle',tracking:1.3}))
  for (const [x,y,r] of [[29,397,12],[260,48,10],[485,302,9]]) out += `<path d="M${x-r} ${y}H${x+r}M${x} ${y-r}V${y+r}" stroke="#eadc90" stroke-width="3" stroke-linecap="round"/>`
  return out
}

function sipZoneGlyph() {
  return g('transform="translate(-2 -8) scale(1.06)"',sipZoneCards())
    + '<circle cx="377" cy="407" r="76" fill="#ff825b" stroke="#f6f0dc" stroke-width="5"/>'
    + '<path d="M377 364V450M334 407H420M347 377 407 437M347 437 407 377" stroke="#153a30" stroke-width="6" stroke-linecap="round"/>'
}

// ---- Cracked: the game's brass padlock, letter tiles and alphabet arrows.

function crackedGlyph() {
  const symbol = readFileSync(join(ROOT, 'src/assets/games/art/cracked-lock.svg'), 'utf8')
    .replace(/<svg[^>]*>|<\/svg>/g, '')
  return g('transform="translate(48 48) scale(6.5)"', symbol)
}

function crackedArt(lang) {
  const letters = lang === 'no' ? ['S', 'T', 'O', 'R', 'M'] : ['S', 'T', 'O', 'R', 'E']
  const colors = ['#2f9e5f', '#2f9e5f', '#f07f2e', '#262c38', '#262c38']
  let out = g('transform="translate(114 6) scale(.54)"', crackedGlyph())
  letters.forEach((letter, index) => {
    const x = 10 + index * 96
    out += tile(x, 322, 84, 84, colors[index], { r: 14 })
    out += text(letter, FONTS.sansBold, 38, x + 42, 364, { middle: true, anchor: 'middle', fill: '#fffaf0' })
    if (index >= 2) {
      const direction = index === 2 ? 'M3 -5 -2 0 3 5' : 'M-3 -5 2 0 -3 5'
      out += `<path d="${direction}" transform="translate(${x + 68} 337)" fill="none" stroke="#fffaf0" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`
    }
  })
  out += '<path d="M70 455H424M84 445 70 455 84 465M410 445 424 455 410 465" fill="none" stroke="#f2b544" stroke-opacity=".65" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
  out += text('A', FONTS.sansBold, 20, 42, 456, { middle: true, anchor: 'middle', fill: '#f2b544' })
  out += text(lang === 'no' ? 'Å' : 'Z', FONTS.sansBold, 20, 454, 456, { middle: true, anchor: 'middle', fill: '#f2b544' })
  return out
}

// ---- ChainRoll: the game's evening harbour map, with a ramp, a spring, a fan and the red marble.

function chainRollPieces() {
  const plank = (x1, y1, x2, y2, color) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color}" stroke-width="20" stroke-linecap="round"/>`
  return plank(40, 130, 230, 215, '#d99a55') + plank(285, 345, 440, 300, '#d99a55') + plank(170, 385, 260, 385, '#ffc43d')
    + '<path d="M190 396l24 10-24 10 24 10M222 396l24 10-24 10 24 10" fill="none" stroke="#e8eef5" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M250 218Q330 260 345 318" fill="none" stroke="#fff3d6" stroke-width="7" stroke-linecap="round" stroke-dasharray="1 24"/>'
    + '<circle cx="90" cy="105" r="36" fill="#e5383b"/><circle cx="77" cy="92" r="11" fill="#ffd9da"/>'
}

// A window into the harbour map, with the pieces placed along one run.
function chainRollArt() {
  const W = 500, H = 520, quay = 436
  const walls = ['#c8665a', '#e0a458', '#f1e3c6', '#5f8f8b', '#8a6f9e', '#d98a6c']
  const roofs = ['#5b3b4a', '#7a4a3a', '#3f4a66']
  const poly = (points, fill) => `<polygon points="${points}" fill="${fill}"/>`
  const rect = (x, y, w, h, fill, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`

  let scene = rect(0, 0, W, H, 'url(#cr-sky)')
  for (const [x, y, r, color] of [[392, 92, 26, '#e0a458'], [56, 250, 15, '#c8665a']]) {
    scene += `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/><ellipse cx="${x}" cy="${y}" rx="${r * 0.42}" ry="${r}" fill="#fff" fill-opacity="0.35"/>`
      + `<path d="M${x - r * 0.5} ${y + r * 0.85}L${x - 5} ${y + r * 1.6}M${x + r * 0.5} ${y + r * 0.85}L${x + 5} ${y + r * 1.6}" stroke="#5b3b4a" stroke-opacity="0.5"/>`
      + rect(x - 7, y + r * 1.55, 14, 10, '#7a4a3a')
  }
  // Bunting across the top.
  scene += '<path d="M0 22Q125 62 250 30T500 24" fill="none" stroke="#5b3b4a" stroke-opacity="0.45" stroke-width="2"/>'
  for (let n = 0; n < 13; n++) {
    const x = 16 + n * 39, y = [29, 37, 43, 43, 39, 33, 29, 23, 18, 16, 16, 19, 23][n]
    scene += poly(`${x - 9},${y} ${x + 9},${y} ${x},${y + 19}`, walls[n % walls.length])
  }
  // Far shore and water.
  for (let i = 0, x = 0; x < W; i++, x += 46) {
    const top = 318 - [18, 40, 8, 30, 52, 22][i % 6]
    scene += rect(x, top, 47, 340 - top, '#b9a3c4') + poly(`${x},${top} ${x + 23},${top - 20} ${x + 47},${top}`, '#b9a3c4')
  }
  scene += rect(0, 338, W, quay - 338, '#8fa9c4')
  // The front row of houses.
  for (let i = 0, x = -12; x < W; i++, x += 74) {
    const w = 66, h = [78, 104, 62, 118, 86, 70, 96][i % 7], eaves = quay - h
    scene += rect(x, eaves, w, h, walls[i % walls.length]) + poly(`${x - 5},${eaves + 2} ${x + w / 2},${eaves - 27} ${x + w + 5},${eaves + 2}`, roofs[i % roofs.length])
    for (let row = 0; row * 28 + 30 < h; row++) {
      for (let col = 0; col < 2; col++) scene += rect(x + 12 + col * 28, eaves + 11 + row * 28, 14, 16, (i + row * 3 + col) % 3 ? '#ffe7a8' : '#6b5274')
    }
  }
  // Quay.
  scene += rect(0, quay, W, H - quay, '#4a3148') + rect(0, quay, W, 18, '#b97a57')
  for (let x = 20; x < W; x += 46) scene += rect(x, quay, 3, 18, '#4a3148')

  const plank = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#d99a55" stroke-width="17" stroke-linecap="round"/><path d="M${x1} ${y1 - 4}L${x2} ${y2 - 4}" stroke="#f6cf9a" stroke-width="3" stroke-linecap="round"/>`
  // The run: down the first ramp, off the spring, up into the fan's wind.
  scene += '<path d="M218 196Q262 248 250 332Q300 214 372 238" fill="none" stroke="#0c2340" stroke-opacity="0.65" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 17"/>'
  scene += '<path d="M52 158V196L196 196" fill="none" stroke="#8a5a32" stroke-width="6" stroke-linecap="round"/>' + plank(34, 138, 222, 214)
  // Spring.
  scene += '<path d="M224 348l20 9-20 9 20 9M268 348l20 9-20 9 20 9" fill="none" stroke="#0c2340" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
    + rect(206, 384, 100, 9, '#0c2340', 3) + rect(204, 332, 104, 17, '#ffc43d', 8)
  // Fan and its wind.
  scene += g('transform="translate(352 352) rotate(-55)"',
    '<path d="M10-34Q90-52 180-52V52Q90 52 10 34Z" fill="url(#cr-wind)"/>',
    '<path d="M34-22q30-9 58 0t50 0q14-4 12-13q-10-8-16 1M26 4q34-10 66 0t66 0M38 27q26-8 50 0t40 0q12 4 8 12q-8 6-13-2" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
    rect(-20, -13, 20, 26, '#0c2340', 6),
    '<ellipse cx="6" cy="0" rx="7" ry="34" fill="#8fd6ff"/><ellipse cx="6" cy="0" rx="14" ry="44" fill="none" stroke="#0c2340" stroke-width="5"/><circle cx="6" cy="0" r="6" fill="#0c2340"/>')
  scene += '<circle cx="66" cy="112" r="30" fill="#e5383b"/><circle cx="56" cy="102" r="9" fill="#ffd9da"/><circle cx="78" cy="120" r="6" fill="#8f1d22"/>'

  return `<defs><clipPath id="cr-window"><rect width="${W}" height="${H}" rx="34"/></clipPath>
<linearGradient id="cr-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9c2ea"/><stop offset="0.45" stop-color="#f6c9c4"/><stop offset="0.75" stop-color="#ffe1b5"/></linearGradient>
<linearGradient id="cr-wind" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`
    + cardShadow(0, 0, W, H, 34) + g('clip-path="url(#cr-window)"', scene)
    + `<rect width="${W}" height="${H}" rx="34" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="3"/>`
}

function chainRollGlyph() {
  return g('transform="translate(12 20) scale(.95)"', chainRollPieces())
}

// ---------------------------------------------------------------- bilder

/** Bakgrunnsmønster: `dots` er standard, de andre gir spillene hver sin tekstur. */
function patternDef(kind = 'dots', color = '#ffffff') {
  const c = `stroke="${color}" stroke-opacity="0.1" stroke-width="2" fill="none"`
  switch (kind) {
    case 'none': return `<pattern id="dots" width="1" height="1" patternUnits="userSpaceOnUse"/>`
    case 'circuit': return `<pattern id="dots" width="120" height="120" patternUnits="userSpaceOnUse"><path d="M0 30H34L50 46H96M60 120V84L76 68H120M0 96H20" ${c}/><circle cx="96" cy="46" r="4" ${c}/><circle cx="20" cy="96" r="4" ${c}/><circle cx="60" cy="84" r="4" ${c}/></pattern>`
    case 'grid': return `<pattern id="dots" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M60 0H0V60" ${c}/></pattern>`
    case 'hatch': return `<pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M-4 32L32 -4M-4 4L4 -4M24 32L32 24" ${c}/></pattern>`
    case 'lines': return `<pattern id="dots" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M20 0V40" ${c}/></pattern>`
    case 'rings': return `<pattern id="dots" width="80" height="80" patternUnits="userSpaceOnUse"><circle cx="40" cy="40" r="26" ${c}/><circle cx="40" cy="40" r="10" ${c}/></pattern>`
    default: return `<pattern id="dots" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="18" cy="18" r="2" fill="${color}" fill-opacity="0.12"/></pattern>`
  }
}

function background(w, h, game, radius = 0) {
  const dots = game.dots ?? '#ffffff'
  return `<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${tint(game.bg, 0.06)}"/><stop offset="1" stop-color="${mix(game.bg, game.deep, 0.62)}"/></linearGradient>
<radialGradient id="glow" cx="0.72" cy="0.42" r="0.55"><stop offset="0" stop-color="#fff" stop-opacity="0.2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
${patternDef(game.pattern, dots)}
</defs>
<rect width="${w}" height="${h}" rx="${radius}" fill="url(#bg)"/>
<rect width="${w}" height="${h}" rx="${radius}" fill="url(#glow)"/>
<rect width="${w}" height="${h}" rx="${radius}" fill="url(#dots)"/>`
}

/**
 * Bot-seriens felles uttrykk: selve plakaten er et robothode. Antenne, ører og
 * en skjerm med skannelinjer rammer inn spillscenen, så FleetBot, HangBot og
 * ScribbleBot hører sammen og skiller seg fra resten av arenaen.
 */
function botHead(game, lang) {
  const a = game.accent, metal = mix(game.bg, '#ffffff', 0.1), cx = 890
  const screen = { x: 634, y: 74, w: 512, h: 532, r: 44 }
  return `<defs>
<clipPath id="bot-screen"><rect x="${screen.x}" y="${screen.y}" width="${screen.w}" height="${screen.h}" rx="${screen.r}"/></clipPath>
<pattern id="scan" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="2" fill="#000" fill-opacity="0.16"/></pattern>
<radialGradient id="screen-glow" cx="0.5" cy="0.35" r="0.8"><stop offset="0" stop-color="${mix(game.bg, '#ffffff', 0.08)}"/><stop offset="1" stop-color="${game.deep}"/></radialGradient>
</defs>
<ellipse cx="${cx}" cy="652" rx="270" ry="12" fill="#000" fill-opacity="0.28"/>
<path d="M${cx} 54V28" stroke="${a}" stroke-width="8" stroke-linecap="round"/><circle cx="${cx}" cy="22" r="13" fill="${a}"/><circle cx="${cx - 4}" cy="18" r="4" fill="#fff" fill-opacity="0.55"/>
<rect x="584" y="262" width="34" height="140" rx="16" fill="${a}"/><rect x="1162" y="262" width="34" height="140" rx="16" fill="${a}"/>
<rect x="612" y="52" width="556" height="588" rx="70" fill="${shade(metal, 0.42)}"/>
<rect x="612" y="52" width="556" height="576" rx="70" fill="${metal}" stroke="${a}" stroke-width="4"/>
<path d="M660 66H820" stroke="#fff" stroke-opacity="0.3" stroke-width="5" stroke-linecap="round"/>
<g fill="${a}"><circle cx="632" cy="612" r="4.5"/><circle cx="1148" cy="612" r="4.5"/></g>
<rect x="${screen.x}" y="${screen.y}" width="${screen.w}" height="${screen.h}" rx="${screen.r}" fill="url(#screen-glow)"/>
<g clip-path="url(#bot-screen)"><g transform="translate(640 78)">${game.art(lang, game)}</g>
<rect x="${screen.x}" y="${screen.y}" width="${screen.w}" height="${screen.h}" fill="url(#scan)"/></g>
<rect x="${screen.x}" y="${screen.y}" width="${screen.w}" height="${screen.h}" rx="${screen.r}" fill="none" stroke="#000" stroke-opacity="0.45" stroke-width="5"/>`
}

/** Små, gjentakelsesfrie motiver til bot-seriens bakgrunn. Hvert motiv er tegnet rundt (0, 0), ca. 40 px bredt. */
const SCATTER = {
  naval: [
    () => '<circle cy="-15" r="4.5"/><path d="M0 -10.5V16M-9 -3H9M-15 4Q-13 17 0 17Q13 17 15 4"/>',
    () => '<path d="M-24 0q8 -9 16 0t16 0t16 0"/>',
    () => '<circle r="5"/><circle r="13"/><circle r="22" stroke-dasharray="4 7"/>',
    () => '<path d="M-20 4H20L13 15H-13Z"/><path d="M-4 4V-12H8V4M0 -12V-20"/>',
    () => '<circle r="9"/><path d="M-17 0H-5M5 0H17M0 -17V-5M0 5V17"/>',
    () => '<path d="M0 -18L5 -5L18 0L5 5L0 18L-5 5L-18 0L-5 -5Z"/>',
  ],
  letters: [
    ...'AWSOEDRTNHGLKP'.split('').map((ch) => () => text(ch, FONTS.serif, 40, 0, 0, { fill: '#fff', anchor: 'middle', middle: true, opacity: 0.16 }).replace('<path ', '<path stroke="none" ')),
    () => text('?', FONTS.serif, 42, 0, 0, { fill: '#fff', anchor: 'middle', middle: true, opacity: 0.16 }).replace('<path ', '<path stroke="none" '),
    () => '<path d="M-16 20H16M-8 20V-20H10V-12"/><circle cx="10" cy="-6" r="5"/>',
    () => '<path d="M-24 0H-10M-5 0H9M14 0H28"/>',
    () => '<circle cy="-14" r="6"/><path d="M0 -8V8M0 -3L-9 4M0 -3L9 4M0 8L-7 20M0 8L7 20"/>',
  ],
  doodle: [
    () => '<g transform="rotate(-30)"><rect x="-27" y="-6" width="54" height="12" rx="2"/><path d="M27 -6L42 0L27 6M-18 -6V6"/></g>',
    () => '<g transform="rotate(-30)"><rect x="-27" y="-6" width="54" height="12" rx="2"/><path d="M27 -6L42 0L27 6M-18 -6V6"/></g>',
    () => '<g transform="rotate(40)"><rect x="-27" y="-6" width="54" height="12" rx="2"/><path d="M27 -6L42 0L27 6M-18 -6V6"/></g>',
    () => '<path d="M0 -10L2.8 -3L10 -3L4.2 1.6L6.2 9L0 4.6L-6.2 9L-4.2 1.6L-10 -3L-2.8 -3Z"/>',
    () => '<path d="M0 -12Q11 2 0 11Q-11 2 0 -12Z"/>',
    () => '<path d="M-21 0q7 -11 14 0t14 0t14 0"/>',
    () => '<g transform="rotate(25)"><rect x="-4" y="-22" width="8" height="30" rx="3"/><path d="M-4 8Q0 22 4 8M-4 -6H4"/></g>',
    () => '<circle r="10"/><circle r="4"/>',
    () => '<path d="M-8 0H8M0 -8V8"/>',
    () => '<path d="M-14 8Q-14 -12 0 -12Q14 -12 14 0Q14 12 0 12Q-8 12 -8 4Q-8 -4 0 -4"/>',
    () => '<path d="M-12 10L0 -12L12 10Z"/>',
  ],
}

/** Slumpmessig, men like hver gang: samme spill gir samme bakgrunn. Hopper over robothodet. */
function scatterBackground(game, W, H) {
  const motifs = SCATTER[game.scatter]
  if (!motifs) return ''
  let seed = game.id * 7919
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const placed = []
  let out = ''
  for (let n = 0; n < 700 && placed.length < 46; n++) {
    const x = rand() * W, y = rand() * H
    if (x > 560 && y > 10 && y < 665) continue // robothodet dekker dette
    if (x > 60 && x < 540 && y > 140 && y < 580 && rand() < 0.9) continue // luft rundt teksten
    if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < 82)) continue
    placed.push([x, y])
    const motif = motifs[Math.floor(rand() * motifs.length)]
    const rot = Math.round(rand() * 70 - 35), scale = r1(0.8 + rand() * 0.75), op = r1(0.07 + rand() * 0.07)
    out += `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${rot}) scale(${scale})" opacity="${op / 0.1}">${motif()}</g>`
  }
  return `<g fill="none" stroke="#fff" stroke-opacity="0.2" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${out}</g>`
}

function banner(game, lang) {
  const ink = game.ink ?? '#fffaf0'
  const W = 1200, H = 675, left = 72, maxW = 500
  const title = `${game.title.join('')}`
  const genre = game.genre[lang].toUpperCase()

  // Samme størrelse på tittellinjene: den lengste linja bestemmer.
  const size = Math.min(...game.title.map((line, index) => fit(line, index === 0 ? FONTS.serif : FONTS.serifItalic, maxW, 118)))
  const tagSize = 25
  const tagLines = wrap(game.tagline[lang], FONTS.sans, tagSize, 440)

  const chipW = measure(genre, FONTS.sansBold, 14, 2.4) + 40
  const blockH = 48 + 26 + size * 0.95 * game.title.length + 26 + tagLines.length * tagSize * 1.4
  let y = Math.max(150, (H - blockH) / 2 + 26) + (game.bannerOffsetY ?? 0)

  let body = ''
  body += `<rect x="${left}" y="${r1(y)}" width="${r1(chipW)}" height="40" rx="20" fill="none" stroke="${ink}" stroke-opacity="0.4" stroke-width="2"/>`
  body += text(genre, FONTS.sansBold, 14, left + 20, y + 20, { fill: ink, middle: true, tracking: 2.4 })
  y += 40 + 26 + size * 0.78
  body += text(game.title[0], FONTS.serif, size, left - size * 0.03, y, { fill: ink })
  if (game.title[1]) {
    y += size * 0.98
    body += text(game.title[1], FONTS.serifItalic, size, left - size * 0.02, y, { fill: game.accent })
  }
  y += 30 + tagSize
  for (const line of tagLines) {
    body += text(line, FONTS.sans, tagSize, left, y, { fill: ink, opacity: 0.86 })
    y += tagSize * 1.4
  }

  const mark = logoMark(left, 56, 34) + text('SPILLARENA', FONTS.sansBold, 13, left + 48, 73, { fill: ink, middle: true, tracking: 3, opacity: 0.8 })
  const label = `${title} – ${game.tagline[lang]}`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">
<title>${label}</title>
${background(W, H, game)}
${scatterBackground(game, W, H)}
${mark}
${body}
${game.bot ? botHead(game, lang) : `<g transform="translate(640 78)">${game.art(lang, game)}</g>`}
</svg>
`
}

function icon(game) {
  if (game.icon) return game.icon()
  const S = 512
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="${game.title.join('')}">
<title>${game.title.join('')}</title>
${background(S, S, game, 112)}
<rect x="3" y="3" width="${S - 6}" height="${S - 6}" rx="109" fill="none" stroke="#fff" stroke-opacity="0.1" stroke-width="6"/>
${game.glyph(game)}
</svg>
`
}

// ---------------------------------------------------------------- skriv

mkdirSync(join(OUT, 'icons'), { recursive: true })
const filterIndex = process.argv.indexOf('--game')
const onlyGame = filterIndex === -1 ? null : process.argv[filterIndex + 1]
if (filterIndex !== -1 && !GAMES.some((game) => game.file === onlyGame)) throw new Error('Unknown --game name')
const selected = onlyGame ? GAMES.filter((game) => game.file === onlyGame) : GAMES
const manifest = []
for (const game of selected) {
  for (const lang of LANGS) writeFileSync(join(OUT, `${game.file}.${lang}.svg`),
    banner(game, lang))
  writeFileSync(join(OUT, 'icons', `${game.file}.svg`), icon(game))
  manifest.push(game)
}

// The complete manifest stays current when regenerating only one game.
const imports = GAMES.flatMap((game) => [
  ...LANGS.map((lang) => `import ${game.file}${lang === 'no' ? 'No' : 'En'} from '../assets/games/${game.file}.${lang}.svg'`),
  `import ${game.file}Icon from '../assets/games/icons/${game.file}.svg'`,
])
const entries = GAMES.map((game) => `    ${game.id}: { banner: { no: ${game.file}No, en: ${game.file}En }, icon: ${game.file}Icon },`)

writeFileSync(join(ROOT, 'src/data/game-art.ts'), `// Laget av scripts/generate-game-art.mjs, kjør \`npm run art\` i stedet for å endre her.
${imports.join('\n')}

export type ArtLanguage = 'no' | 'en'

export type GameArt = {
    /** 1200×675, med tekst på hvert språk. */
    banner: Record<ArtLanguage, string>
    /** 512×512, uten tekst. */
    icon: string
}

/** Bildene til hvert spill, nøklet på spillets id i games.ts. */
export const gameArt: Record<number, GameArt> = {
${entries.join('\n')}
}
`)

console.log(`Skrev ${manifest.length * 3} bilder${onlyGame ? ` for ${onlyGame}` : ''} og src/data/game-art.ts`)

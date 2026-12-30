/**
 * Hvilke spill som får ha en profil på kontoen, og hvor stor den får være.
 *
 * Listen er en hviteliste, ikke dokumentasjon: uten den kunne en klient med en
 * feil — eller en ondsinnet kropp — skrevet ubegrenset mange rader på én konto
 * ved å finne på nye spillnavn. Nytt spill: legg det til her, ellers svarer
 * /api/profile/<navn> med 404.
 *
 * Navnet er det samme segmentet som routeren bruker i spillarena.no/<navn>.
 */
export const GAMES = ['atlasmaster', 'scribblebot', 'hangbot', 'proportionpanic', 'pixelpanic', 'fleetbot', 'erashuffle', 'melodyrush', 'hitline', 'sipzone', 'cracked', 'chainroll']

export const isGame = (id) => typeof id === 'string' && GAMES.includes(id)

/**
 * Games that must never show ads, and never run on a page that loaded ad code. Not a preference: a licence condition.
 *
 * - melodyrush, hitline: the music comes from the Deezer API. Deezer's developer terms restrict commercial use, and the
 *   permission asked for is for an ad-free quiz (MelodyRush/docs/MUSIC_SOURCE.md). Ads next to that music would break it.
 * - sipzone: drinking games fall under Google's publisher restrictions.
 *
 * What reads this: src/lib/adFreePages.ts (the game's guide and any path under its slug stay ad-free) and
 * src/party/PartyGameFrame.tsx (a party never opens one of these over a page with the ad tag). Each of these games also
 * blocks the ad tag in its own public/_headers and has a test for it, so the rule holds without the hub.
 * Taking a game off this list needs the licence holder's written yes first. See docs/OPERATIONS.md, "Ads".
 */
export const AD_FREE_GAMES = ['melodyrush', 'hitline', 'sipzone']

export const isAdFreeGame = (id) => typeof id === 'string' && AD_FREE_GAMES.includes(id)

/**
 * Party mode: the games that have a room for several players, and how many a room takes. A game that is not here is
 * solo only (AtlasMaster, PixelPanic, Cracked) and cannot be picked for a party. The limits are the ones the games'
 * own guides state; MelodyRush Versus is two-player only, but its Together mode takes eight, so the game decides inside.
 */
export const PARTY_LIMITS = {
  fleetbot: { min: 2, max: 2 },
  hangbot: { min: 2, max: 8 },
  scribblebot: { min: 2, max: 8 },
  proportionpanic: { min: 2, max: 8 },
  erashuffle: { min: 2, max: 8 },
  melodyrush: { min: 2, max: 8 },
  hitline: { min: 2, max: 8 },
  sipzone: { min: 2, max: 8 },
}

export const partyLimits = (id) => (typeof id === 'string' && Object.hasOwn(PARTY_LIMITS, id) ? PARTY_LIMITS[id] : null)

/*
 * Grensene under er ikke satt mot juks. Profilen er privat for kontoen selv, og
 * det finnes ingen tavle å jukse på her — poengsummer går til spillet sin egen
 * ledertavle, som verifiserer tegnet for seg. Grensene er mot en rad som vokser
 * i det uendelige.
 */
export const MAX_BODY_BYTES = 200_000
const MAX_KEYS = 2000
const MAX_KEY_LEN = 64
const MAX_ARRAY_LEN = 2000
const MAX_DEPTH = 8
const MAX_STRING_LEN = 512

/**
 * En strukturell grense, ikke en form.
 *
 * Tjeneren her kan ikke kjenne formen på hvert spill sin profil — den endrer
 * seg oftere enn en utrulling av forsiden er verdt, og feil vei å bomme er
 * alltid å avvise for mye. Det spillet mener er en gyldig profil, avgjør
 * spillet selv når det leser den tilbake. Det denne sjekken svarer på er bare:
 * kan dette dokumentet sprenge raden?
 *
 * Returnerer en feilkode, eller null når dokumentet er innenfor.
 */
export function validateDocument(value, depth = 0) {
  if (depth > MAX_DEPTH) return 'too_deep'

  if (value === null) return null
  switch (typeof value) {
    case 'boolean':
      return null
    case 'number':
      return Number.isFinite(value) ? null : 'bad_number'
    case 'string':
      return value.length <= MAX_STRING_LEN ? null : 'string_too_long'
    case 'object':
      break
    default:
      // undefined, function, symbol, bigint — kan uansett ikke komme ut av JSON.parse
      return 'bad_value'
  }

  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_LEN) return 'array_too_long'
    for (const item of value) {
      const invalid = validateDocument(item, depth + 1)
      if (invalid) return invalid
    }
    return null
  }

  const keys = Object.keys(value)
  if (keys.length > MAX_KEYS) return 'too_many_keys'
  for (const key of keys) {
    if (key.length > MAX_KEY_LEN) return 'key_too_long'
    const invalid = validateDocument(value[key], depth + 1)
    if (invalid) return invalid
  }
  return null
}

/*
 * What the front page can say to someone who has been here before: the games they opened last, and how far they
 * are with today's challenges. Pure functions over a `read`, so the consent rules stay with the caller.
 *
 * The daily keys belong to the games (same origin, same localStorage). Cracked/src/lib/storage.ts and
 * ProportionPanic/src/lib/storage.ts write them; an unreadable value just means "not played yet".
 */
type Read = (key: string) => string | null

export const RECENT_KEY = 'spillarena.recent-games'

function readObject(read: Read, key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(read(key) ?? 'null')
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

/* ---------------------------------------------------------- last opened -- */

export interface RecentGame { slug: string; at: number }

/** The stored value after `slug` was opened. One time per game, so it cannot grow. */
export const withOpened = (read: Read, slug: string, at: number): string =>
  JSON.stringify({ ...readObject(read, RECENT_KEY), [slug]: at })

/** Newest first, from this device and, when signed in, from the account. */
export function recentGames(read: Read, account: Record<string, { updatedAt: string } | undefined> = {}): RecentGame[] {
  const latest = new Map<string, number>()
  const add = (slug: string, at: unknown) => {
    if (typeof at === 'number' && Number.isFinite(at)) latest.set(slug, Math.max(at, latest.get(slug) ?? 0))
  }
  for (const [slug, at] of Object.entries(readObject(read, RECENT_KEY))) add(slug, at)
  for (const [slug, entry] of Object.entries(account)) add(slug, Date.parse(entry?.updatedAt ?? ''))
  return [...latest].map(([slug, at]) => ({ slug, at })).sort((a, b) => b.at - a.at)
}

/** Whole calendar days ago, as the player counts them. */
export function daysAgo(at: number, now: Date): number {
  const midnight = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.max(0, Math.round((midnight(now) - midnight(new Date(at))) / 86_400_000))
}

/* ------------------------------------------------------ today's challenge -- */

export interface Daily { state: 'new' | 'started' | 'done'; /** days in a row cracked, 0 where the game keeps no streak */ streak: number }

const dayBefore = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/** Cracked changes word at Norwegian midnight and keeps one history per word language. */
export function crackedDaily(read: Read, options: { now: Date; english: boolean; username: string | null; account?: unknown }): Daily {
  const { now, english, username } = options
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const suffix = english ? ':en' : ''
  const account = (options.account ?? {}) as { history?: object; historyEn?: object }
  const history = { ...(english ? account.historyEn : account.history), ...readObject(read, `cracked:history${suffix}`) } as Record<string, { won?: boolean } | undefined>

  let streak = 0
  for (let day = history[today] ? today : dayBefore(today); history[day]?.won; day = dayBefore(day)) streak++
  if (history[today]) return { state: 'done', streak }

  const saved = readObject(read, `cracked:daily${suffix}`)
  const game = saved.game as { date?: string; guesses?: unknown[] } | undefined
  const started = (saved.owner ?? null) === username && game?.date === today && !!game.guesses?.length
  return { state: started ? 'started' : 'new', streak }
}

/** ProportionPanic changes board at midnight UTC and remembers only the last day played. */
export const proportionPanicDaily = (read: Read, now: Date): Daily =>
  ({ state: read('pp:lastDailyPlayed') === now.toISOString().slice(0, 10) ? 'done' : 'new', streak: 0 })

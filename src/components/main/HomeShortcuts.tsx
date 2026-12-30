import { useEffect, useState } from 'react'
import { ArrowUpRight, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { consentStorage, fetchAccount } from '../../account'
import type { AccountOverview } from '../../account'
import { gameIcon, type Game } from '../../data/games'
import { useGames } from '../../hooks/useGames'
import { crackedDaily, daysAgo, proportionPanicDaily, recentGames, type Daily } from '../../lib/returning'
import { useParty } from '../../party/context'
import { gameSlug } from '../../party/slug'

const RECENT_SHOWN = 3

/** Today's challenges for everyone, and the games a returning player opened last. */
export default function HomeShortcuts({ username, onPlay }: { username: string | null; onPlay: (game: Game) => void }) {
  const { t, i18n } = useTranslation()
  const games = useGames()
  const party = useParty()
  const [now, setNow] = useState(() => new Date())
  const [account, setAccount] = useState<AccountOverview | null>(null)

  // back from a game (also through the back button's cached page), or a new day in an old tab
  useEffect(() => {
    const refresh = () => { if (!document.hidden) setNow(new Date()) }
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  useEffect(() => {
    if (!username) return
    let cancelled = false
    void fetchAccount().then(result => { if (!cancelled && result.ok) setAccount(result.data) })
    return () => { cancelled = true }
  }, [username, now])

  const saved = account && account.username === username ? account.games : undefined
  const english = i18n.resolvedLanguage === 'en'
  const playable = new Map(games.filter(game => !game.disabled).map(game => [gameSlug(game), game]))

  const dailies = [
    { slug: 'cracked', hash: '', daily: crackedDaily(consentStorage.get, { now, english, username, account: saved?.cracked?.progress }) },
    { slug: 'proportionpanic', hash: '#daily', daily: proportionPanicDaily(consentStorage.get, now) },
  ].flatMap(item => { const game = playable.get(item.slug); return game ? [{ ...item, game }] : [] })
  const recent = recentGames(consentStorage.get, saved)
    .flatMap(({ slug, at }) => { const game = playable.get(slug); return game ? [{ game, at }] : [] }).slice(0, RECENT_SHOWN)
  if (!dailies.length && !recent.length) return null

  const dailyText = ({ state, streak }: Daily) =>
    [t(`lobby.daily.${state}`), streak > 1 && t('lobby.daily.streak', { count: streak })].filter(Boolean).join('. ')

  const shortcut = (game: Game, note: string, hash = '', done = false) => <li key={game.id}>
    <a className="shortcut glass" href={game.liveUrl + hash} data-done={done || undefined}
      onClick={event => { if (game.beta || party.view) { event.preventDefault(); onPlay(game) } }}>
      <img className="shortcut-light" src={gameIcon(game)} alt="" />
      <img src={gameIcon(game)} alt="" width={52} height={52} />
      <span className="shortcut-text"><strong>{game.title}</strong><span>{note}</span></span>
      {done ? <Check size={18} aria-hidden="true" /> : <ArrowUpRight size={18} aria-hidden="true" />}
    </a>
  </li>

  return <div className="shortcuts">
    {recent.length > 0 && <section aria-labelledby="recent-title">
      <h2 id="recent-title">{t('lobby.recent.title')}</h2>
      <ul>{recent.map(({ game, at }) => shortcut(game, t('lobby.recent.opened', { count: daysAgo(at, now) })))}</ul>
    </section>}
    {dailies.length > 0 && <section aria-labelledby="daily-title">
      <h2 id="daily-title">{t('lobby.daily.title')}</h2>
      <ul>{dailies.map(({ game, hash, daily }) => shortcut(game, dailyText(daily), hash, daily.state === 'done'))}</ul>
    </section>}
  </div>
}

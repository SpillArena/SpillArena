import { ArrowUpRight, CircleHelp, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { guidePath } from '../../content/pages'
import { gameBanner, gameIcon, type Game } from '../../data/games'
import { gameSlug } from '../../party/slug'
import { partyLimits } from '../../../shared/games-registry.js'

export default function GameCard({ game, onClick }: { game: Game; onClick: (game: Game) => void }) {
  const { t, i18n } = useTranslation()
  const banner = gameBanner(game, i18n.resolvedLanguage)
  const guide = guidePath(new URL(game.liveUrl).pathname.split('/')[1])
  const players = partyLimits(gameSlug(game))
  const label = t(game.disabled ? (game.availability === 'unavailable' ? 'gameUnavailable' : 'comingSoon') : 'lobby.play')
  const status = game.disabled ? t(game.availability === 'unavailable' ? 'gameUnavailable' : 'comingSoon') : game.beta ? t('betaLabel') : ''
  const open = (event: React.MouseEvent) => {
    if (game.disabled || game.beta || (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)) {
      event.preventDefault()
      if (!game.disabled) onClick(game)
    }
  }
  return <div className="game-entry" data-disabled={game.disabled || undefined}>
    <a className="game-card" href={game.disabled ? undefined : game.liveUrl} aria-disabled={game.disabled || undefined} onClick={open}>
      <div className="card-art">
        {banner && <img src={banner} alt="" width={1200} height={675} loading="lazy" />}
        {status && <span className="beta-badge">{status}</span>}
      </div>
      <img className="card-icon" src={gameIcon(game)} alt="" width={64} height={64} loading="lazy" />
      <div className="card-copy">
        <div className="card-title"><h3>{game.title}</h3>{status && <span className="card-status">{status}</span>}{players && <p className="card-players"><Users size={14} aria-hidden="true" />{t('lobby.playersUpTo', { max: players.max })}</p>}</div>
        <p className="sr-only">{t(`lobby.categories.${game.category}`)}</p>
        <p className="card-description">{t(`lobby.descriptions.${game.id}`)}</p>
      </div>
    </a>
    <div className="card-footer">
      <a className="card-play" href={game.disabled ? undefined : game.liveUrl} aria-disabled={game.disabled || undefined} onClick={open}>{label}<ArrowUpRight className="card-arrow" size={16} aria-hidden="true" /><span className="sr-only">: {game.title}</span></a>
      <a className="game-guide-link" href={guide}><CircleHelp className="guide-icon" size={20} aria-hidden="true" /><span className="guide-label">{t('content.guideLink')}</span><span className="sr-only">: {game.title}</span></a>
    </div>
  </div>
}

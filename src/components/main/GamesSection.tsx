import { useGames } from '../../hooks/useGames'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Users } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import type { Game, GameCategory } from '../../data/games'
import { useLens } from '../../ui/useLens'
import GameCard from './GameCard'

export default function GamesSection({ onClick }: { onClick: (game: Game) => void }) {
  const { t } = useTranslation()
  const games = useGames()
  const lens = useLens<HTMLDivElement>()
  const reduceMotion = useReducedMotion()
  const [filter, setFilter] = useState<GameCategory | 'all' | 'multiplayer'>('all')
  const grid = useRef<HTMLDivElement>(null)
  /** The filters follow the scroll, so a new choice starts from the top of its results. */
  const choose = (next: typeof filter) => {
    setFilter(next)
    if (grid.current && grid.current.getBoundingClientRect().top < 0) grid.current.scrollIntoView()
  }
  const multiplayerCount = games.filter(game => game.multiplayer).length
  const visible = games.filter(game => filter === 'all' || (filter === 'multiplayer' ? game.multiplayer : game.category === filter))
    .sort((a, b) => Number(!!a.disabled) - Number(!!b.disabled)) // what cannot be played yet comes last
  const thumb = <motion.span className="filter-thumb" layoutId="filter-thumb" aria-hidden="true" transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }} />
  return <section className="games-section" id="games" aria-labelledby="games-title">
    <div className="section-heading"><div><p className="eyebrow">{t('lobby.collection')}</p><h2 id="games-title">{t('lobby.allGames')}</h2></div><span className="game-count" role="status" aria-live="polite">{t('lobby.gameCount', { count: visible.length })}</span></div>
    <div className="filter-bar glass" ref={lens}><motion.div className="filter-track" layoutScroll role="group" aria-label={t('lobby.filterLabel')}>
      {(['all', 'strategy', 'words', 'knowledge', 'music', 'party'] as const).map(category => <button className="filter" type="button" key={category} aria-pressed={filter === category} onClick={() => choose(category)}>
        {filter === category && thumb}{t(`lobby.categories.${category}`)}{category === 'all' && <span className="filter-count">{games.length}</span>}
      </button>)}
      <button className="filter" type="button" aria-pressed={filter === 'multiplayer'} onClick={() => choose('multiplayer')}>
        {filter === 'multiplayer' && thumb}<Users size={15} aria-hidden="true" />{t('lobby.filterMultiplayer')}<span className="filter-count">{multiplayerCount}</span>
      </button>
    </motion.div></div>
    <div className="game-grid" ref={grid}>{visible.map(game => <GameCard key={game.id} game={game} onClick={onClick} />)}</div>
  </section>
}

import logo from '../../assets/logo.svg'
import SettingsMenu from './SettingsMenu'
import AccountMenu from '../account/AccountMenu'
import SpotlightSearch from './SpotlightSearch'
import type { Game } from '../../data/games'
import { Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useParty } from '../../party/context'
import { useLens } from '../../ui/useLens'

export default function HeaderSection({ username, onSelectGame }: { username: string | null; onSelectGame: (game: Game) => void }) {
  const { t } = useTranslation()
  const { view } = useParty()
  const brandLens = useLens<HTMLAnchorElement>()
  const toolsLens = useLens<HTMLDivElement>()
  const searchLens = useLens<HTMLDivElement>()
  const actionsLens = useLens<HTMLDivElement>()
  return <header className="site-header arena-container">
    <div className="header-row">
      <a className="brand glass" ref={brandLens} href="/" aria-label="SpillArena"><img src={logo} alt="" width={40} height={40} /><span>SpillArena<span className="brand-dot">.</span></span></a>
      {/* three pieces of glass on wide screens; on phones the tools share one, see .header-tools in lobby.css */}
      <div className="header-tools glass" ref={toolsLens}>
      <div className="header-search glass" ref={searchLens} role="search"><SpotlightSearch onSelect={onSelectGame} /></div>
      <div className="header-actions glass" ref={actionsLens}><a className="account-button party-link" href="/#party" aria-label={view ? `${t('party.title')}: ${view.code}` : t('party.title')}><Users size={18} aria-hidden="true" /><span>{view ? view.code : t('party.title')}</span>{!view && <span className="party-beta">{t('betaLabel')}</span>}</a><AccountMenu username={username} /><SettingsMenu /></div>
      </div>
    </div>
  </header>
}

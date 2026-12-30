import { memo, useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/** How long the closing animation in motion.css is seen, with a little to spare. */
const LEAVING = 220

/** Shows its last content while the dialog closes; the caller has often cleared it by then. */
const Kept = memo(function Kept({ children }: { live: boolean; children: ReactNode }) { return children }, (_, next) => !next.live)

export default function Dialog({ open, onClose, title, eyebrow = 'SpillArena', children, className = '', dismissible = true }: {
  open: boolean; onClose: () => void; title: string; eyebrow?: string; children: ReactNode; className?: string; dismissible?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { t } = useTranslation()
  const [present, setPresent] = useState(open)
  const [kept, setKept] = useState({ title, eyebrow, className })
  if (open && !present) setPresent(true)
  if (open && (kept.title !== title || kept.eyebrow !== eyebrow || kept.className !== className)) setKept({ title, eyebrow, className })
  useEffect(() => {
    if (open || !present) return
    const timer = window.setTimeout(() => setPresent(false), LEAVING)
    return () => window.clearTimeout(timer)
  }, [open, present])
  useEffect(() => {
    ref.current?.setAttribute('closedby', dismissible ? 'closerequest' : 'none')
  }, [dismissible])
  useEffect(() => {
    const dialog = ref.current
    const previousFocus = document.activeElement
    if (open && !dialog?.open) dialog?.showModal()
    else if (!open && dialog?.open) dialog.close()
    return () => {
      if (!open) return
      if (dialog?.open) dialog.close()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }, [open])
  return createPortal(<dialog ref={ref} className={`sa-dialog ${kept.className}`} aria-labelledby={titleId}
    onKeyDown={event => { if (event.key === 'Escape' && !dismissible) { event.preventDefault(); event.stopPropagation() } }}
    onCancel={event => { event.preventDefault(); if (dismissible) onClose() }}
    onClick={event => {
      if (!dismissible || event.target !== event.currentTarget) return
      const rect = event.currentTarget.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose()
    }}>
    {dismissible && <button type="button" className="dialog-close icon-button" onClick={onClose} aria-label={t('close')}><X size={18} /></button>}
    <p className="eyebrow">{kept.eyebrow}</p><h2 id={titleId}>{kept.title}</h2>
    {present && <Kept live={open}>{children}</Kept>}
  </dialog>, document.body)
}

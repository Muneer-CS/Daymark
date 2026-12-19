import { useLayoutEffect, useRef, type ReactNode } from 'react'

export function Modal({ title, onClose, children, className = '' }: {
  title: string; onClose: () => void; children: ReactNode; className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    const trigger = document.activeElement
    element.showModal()
    element.querySelector<HTMLElement>('[data-dialog-focus]')?.focus()
    return () => {
      element.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={dialog} className={`card date-task-dialog ${className}`} aria-labelledby="command-title"
      onCancel={event => { event.preventDefault(); onClose() }}>
      <h2 id="command-title">{title}</h2>
      {children}
    </dialog>
  )
}

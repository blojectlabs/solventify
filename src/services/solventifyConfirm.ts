import '../styles/confirmationDialog.css'

export type ConfirmationOptions = {
  title: string
  message: string
  tone?: 'info' | 'warning' | 'danger'
  confirmLabel?: string
  cancelLabel?: string
  details?: ReadonlyArray<{ label: string; value: string | number }>
  note?: string
  signal?: AbortSignal
}

let activeDialog: HTMLDialogElement | null = null

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, className: string, text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function icon(name: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('class', 'svg-icon')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  const use = document.createElementNS(ns, 'use')
  use.setAttribute('href', '#sv-' + name)
  svg.append(use)
  return svg
}

/** Resolve true only after explicit confirmation. Every dismissal resolves false. */
export function confirmAction(options: ConfirmationOptions): Promise<boolean> {
  if (options.signal?.aborted || activeDialog || !document.body) return Promise.resolve(false)

  return new Promise(resolve => {
    const previousFocus = document.activeElement
    const tone = options.tone ?? 'info'
    const dialog = element('dialog', 'sv-confirm-dialog')
    dialog.dataset.tone = tone
    dialog.setAttribute('aria-modal', 'true')
    dialog.setAttribute('aria-labelledby', 'svConfirmTitle')
    dialog.setAttribute('aria-describedby', options.note ? 'svConfirmMessage svConfirmNote' : 'svConfirmMessage')

    const panel = element('div', 'sv-confirm-panel')
    const header = element('div', 'sv-confirm-header')
    const emblem = element('span', 'sv-confirm-icon')
    emblem.append(icon(tone === 'danger' ? 'trash' : 'shield'))
    const heading = element('h2', 'sv-confirm-title', options.title)
    heading.id = 'svConfirmTitle'
    const dismiss = element('button', 'sv-confirm-close')
    dismiss.type = 'button'
    dismiss.setAttribute('aria-label', 'Close confirmation')
    dismiss.append(icon('x'))
    header.append(emblem, heading, dismiss)

    const message = element('p', 'sv-confirm-message', options.message)
    message.id = 'svConfirmMessage'
    panel.append(header, message)

    if (options.details?.length) {
      const details = element('dl', 'sv-confirm-details')
      for (const item of options.details) {
        const row = element('div', 'sv-confirm-detail')
        row.append(element('dt', '', item.label), element('dd', '', String(item.value)))
        details.append(row)
      }
      panel.append(details)
    }

    if (options.note) {
      const note = element('p', 'sv-confirm-note', options.note)
      note.id = 'svConfirmNote'
      panel.append(note)
    }

    const actions = element('div', 'sv-confirm-actions')
    const cancel = element('button', 'btn sv-confirm-cancel', options.cancelLabel || 'Cancel')
    cancel.type = 'button'
    cancel.autofocus = true
    const confirm = element('button', 'btn btn-primary sv-confirm-accept', options.confirmLabel || 'Confirm')
    confirm.type = 'button'
    actions.append(cancel, confirm)
    panel.append(actions)
    dialog.append(panel)

    let settled = false
    const finish = (accepted: boolean) => {
      if (settled) return
      settled = true
      options.signal?.removeEventListener('abort', onAbort)
      if (dialog.open) dialog.close()
      dialog.remove()
      if (activeDialog === dialog) activeDialog = null
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected && !previousFocus.matches(':disabled')) {
        try { previousFocus.focus({ preventScroll: true }) } catch { /* Native dialog restores focus where possible */ }
      }
      resolve(accepted)
    }
    const onAbort = () => finish(false)
    confirm.addEventListener('click', () => finish(true), { once: true })
    cancel.addEventListener('click', onAbort, { once: true })
    dismiss.addEventListener('click', onAbort, { once: true })
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false) })
    dialog.addEventListener('close', onAbort, { once: true })

    activeDialog = dialog
    try {
      document.body.append(dialog)
      options.signal?.addEventListener('abort', onAbort, { once: true })
      if (options.signal?.aborted) { finish(false); return }
      dialog.showModal()
      cancel.focus({ preventScroll: true })
    } catch {
      finish(false)
    }
  })
}

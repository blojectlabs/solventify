import { updatedContactDetails, type ImportPlan, type ImportRow } from './solventifyAddressImport.ts'

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const el = document.createElement(tag)
  el.className = cls
  if (text !== undefined) el.textContent = text
  return el
}

function detail(label: string, value: string) {
  const item = node('div', 'sv-import-detail')
  item.append(node('dt', '', label), node('dd', '', value || 'Not specified'))
  return item
}

function rowView(row: ImportRow, checkboxes: Map<number, HTMLInputElement>) {
  const item = node('article', 'sv-import-row')
  item.dataset.status = row.status
  const title = node('div', 'sv-import-row-title')
  title.append(node('strong', '', 'Row ' + row.row + (row.entry ? ' · ' + row.entry.label : '')),
    node('span', 'sv-import-tag', row.status === 'limit' ? 'Capacity limit' : row.status === 'new' ? 'New' : row.status === 'duplicate' ? 'Duplicate' : row.status === 'conflict' ? 'Scope conflict' : 'Invalid'))
  item.append(title)
  if (row.entry) {
    item.append(node('p', 'sv-import-address', row.entry.address),
      node('p', 'sv-import-currency', row.entry.currency === 'ALL' ? 'Universal · Solana' : row.entry.currency + ' · Solana'))
  }
  item.append(node('p', 'sv-import-reason', row.reason))
  if (row.existing && row.entry) {
    const effective = updatedContactDetails(row.existing, row.entry)
    const comparison = node('div', 'sv-import-comparison')
    const before = node('dl', 'sv-import-details')
    before.append(detail('Existing label', row.existing.label), detail('Existing origin', row.existing.origin))
    const after = node('dl', 'sv-import-details')
    after.append(detail('Imported label', row.entry.label), detail('Imported origin', row.entry.origin))
    comparison.append(before, after)
    item.append(comparison)
    if (!row.entry.origin && effective.origin) item.append(node('p', 'sv-import-reason', 'The existing origin will be retained'))
    if (row.canUpdate) {
      const label = node('label', 'sv-import-update')
      const checkbox = node('input', '')
      checkbox.type = 'checkbox'
      checkbox.disabled = true
      checkbox.setAttribute('aria-label', 'Update existing details for row ' + row.row + ': ' + row.existing.label)
      label.append(checkbox, node('span', '', 'Update this contact'))
      item.append(label)
      checkboxes.set(row.row, checkbox)
    }
  }
  return item
}

/** The native dialog resolves only after explicit confirmation. It never writes storage. */
export function reviewAddressImport(plan: ImportPlan, signal: AbortSignal): Promise<number[] | null> {
  const dialog = document.querySelector<HTMLDialogElement>('#bookImportReview')
  if (signal.aborted) return Promise.resolve(null)
  if (!dialog || typeof dialog.showModal !== 'function') throw Error('The import review dialog is unavailable')
  if (dialog.open || document.querySelector('dialog[open]')) return Promise.resolve(null)
  function get<T extends HTMLElement>(id: string): T {
    const el = dialog!.querySelector<T>('#' + id)
    if (!el) throw Error('The import review dialog is incomplete')
    return el
  }
  const groups = get<HTMLDivElement>('bookImportGroups')
  const policy = get<HTMLFieldSetElement>('bookImportDuplicatePolicy')
  const keep = policy.querySelector<HTMLInputElement>('input[value="keep"]')!
  const update = policy.querySelector<HTMLInputElement>('input[value="update"]')!
  // const totals = get<HTMLParagraphElement>('bookImportReviewTotals')
  const confirm = get<HTMLButtonElement>('bookImportReviewConfirm')
  const cancel = get<HTMLButtonElement>('bookImportReviewCancel')
  const dismiss = get<HTMLButtonElement>('bookImportReviewClose')
  const capacity = get<HTMLParagraphElement>('bookImportCapacity')
  get('bookImportReviewNetwork').textContent = 'Network: Solana - ' + (plan.network === 'mainnet-beta' ? 'Mainnet' : plan.network)
  // get('bookImportNew').textContent = String(plan.counts.new)
  // get('bookImportDuplicates').textContent = String(plan.counts.duplicate)
  // get('bookImportConflicts').textContent = String(plan.counts.conflict)
  // get('bookImportInvalid').textContent = String(plan.counts.invalid)
  capacity.hidden = plan.counts.limit === 0
  capacity.textContent = plan.counts.limit ? plan.counts.limit + ' address(es) exceed the storage limit and will be skipped' : ''
  
  groups.replaceChildren()
  const checkboxes = new Map<number, HTMLInputElement>()
  const types: { status: ImportRow['status']; title: string; open: boolean }[] = [
    { status: 'duplicate', title: 'Duplicate addresses', open: true },
    { status: 'conflict', title: 'Scope conflicts', open: true },
    { status: 'invalid', title: 'Invalid records', open: true },
    { status: 'limit', title: 'Capacity limit', open: true },
    { status: 'new', title: 'New addresses', open: plan.counts.new <= 4 },
  ]
  for (const type of types) {
    const rows = plan.rows.filter(row => row.status === type.status)
    if (!rows.length) continue
    const section = node('details', 'sv-import-group')
    section.open = type.open
    const summary = node('summary', '', type.title + ' (' + rows.length + ')')
    const list = node('div', 'sv-import-list')
    for (const row of rows) list.append(rowView(row, checkboxes))
    section.append(summary, list)
    groups.append(section)
  }
  policy.hidden = checkboxes.size === 0
  keep.checked = true
  update.checked = false
  const selected = () => update.checked && !policy.hidden
    ? [...checkboxes].filter(([, control]) => control.checked && !control.disabled).map(([row]) => row) : []
  function sync() {
    for (const control of checkboxes.values()) {
      control.disabled = !update.checked
      if (!update.checked) control.checked = false
    }
    const n = selected().length
    const skipped = plan.rows.length - plan.counts.new - n
    // totals.textContent = plan.counts.new + ' new · ' + n + ' update · ' + skipped + ' skipped'
    confirm.disabled = plan.counts.new + n === 0
    confirm.textContent = plan.counts.new ? 'Import addresses' : 'Apply updates'
    cancel.textContent = !plan.counts.new && !checkboxes.size ? 'Close' : 'Cancel'
  }
  sync()

  return new Promise(resolve => {
    const lifecycle = new AbortController()
    const opts = { signal: lifecycle.signal }
    const previous = document.activeElement
    let settled = false
    function finish(result: number[] | null) {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', abort)
      lifecycle.abort()
      if (dialog!.open) dialog!.close()
      groups.replaceChildren()
      checkboxes.clear()
      if (previous instanceof HTMLElement && previous.isConnected && !previous.matches(':disabled')) {
        try { previous.focus({ preventScroll: true }) } catch { /* Native focus restoration */ }
      }
      resolve(result)
    }
    const abort = () => finish(null)
    policy.addEventListener('change', sync, opts)
    groups.addEventListener('change', sync, opts)
    cancel.addEventListener('click', abort, opts)
    dismiss.addEventListener('click', abort, opts)
    confirm.addEventListener('click', () => {
      if (signal.aborted || confirm.disabled) return
      finish(selected())
    }, opts)
    dialog.addEventListener('cancel', event => { event.preventDefault(); abort() }, opts)
    dialog.addEventListener('close', () => { if (!dialog.open) abort() }, opts)
    signal.addEventListener('abort', abort, { once: true })
    try {
      if (signal.aborted) { abort(); return }
      dialog.showModal()
      cancel.focus({ preventScroll: true })
    } catch { abort() }
  })
}

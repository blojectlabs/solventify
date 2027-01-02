import type { FieldErrors } from './solventifyValidation.ts'

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
export type ValidationField = {
  name: string
  control: Control
  // Supply the enhanced select button when the native select is hidden.
  visual?: HTMLElement
  // Place the message after a compound control (for example an input with MAX).
  messageAnchor?: HTMLElement
}
type Options = {
  root: HTMLElement
  fields: () => readonly ValidationField[]
  errors: () => FieldErrors
  signal?: AbortSignal
}
let nextId = 0

function toggleDescription(element: HTMLElement, id: string, add: boolean) {
  const ids = new Set((element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean))
  if (add) ids.add(id)
  else ids.delete(id)
  if (ids.size) element.setAttribute('aria-describedby', [...ids].join(' '))
  else element.removeAttribute('aria-describedby')
}

export function createFormValidation(options: Options) {
  const touched = new Set<string>()
  let submitted = false
  const lifecycle = new AbortController()
  const rendered = new Map<Control, { error: HTMLSpanElement; targets: HTMLElement[] }>()
  const visualOf = (field: ValidationField) => field.visual ?? field.control
  const active = (field: ValidationField) =>
    !field.control.disabled && !visualOf(field).closest('[hidden]')

  function clear(control: Control) {
    const state = rendered.get(control)
    if (!state) return
    for (const target of state.targets) {
      target.classList.remove('sv-field-invalid')
      target.removeAttribute('aria-invalid')
      toggleDescription(target, state.error.id, false)
    }
    state.error.remove()
    rendered.delete(control)
  }

  function show(field: ValidationField, message: string) {
    if (!message || !active(field)) { clear(field.control); return }
    const visual = visualOf(field)
    const current = rendered.get(field.control)
    if (current && current.targets.includes(visual)) {
      if (current.error.textContent !== message) current.error.textContent = message
      return
    }
    clear(field.control)
    const error = document.createElement('span')
    error.id = 'sv-validation-error-' + (++nextId)
    error.className = 'sv-field-error'
    error.setAttribute('aria-live', 'polite')
    const anchor = field.messageAnchor ?? visual
    anchor.insertAdjacentElement('afterend', error)
    error.textContent = message
    const targets = [...new Set([field.control, visual])]
    for (const target of targets) {
      target.classList.add('sv-field-invalid')
      target.setAttribute('aria-invalid', 'true')
      toggleDescription(target, error.id, true)
    }
    rendered.set(field.control, { error, targets })
  }

  function refresh() {
    const fields = options.fields()
    const names = new Set(fields.map(field => field.name))
    const controls = new Set(fields.map(field => field.control))
    for (const control of rendered.keys()) if (!controls.has(control)) clear(control)
    for (const name of touched) if (!names.has(name)) touched.delete(name)
    const errors = options.errors()
    for (const field of fields) {
      if (!active(field)) { touched.delete(field.name); clear(field.control); continue }
      show(field, submitted || touched.has(field.name) ? errors[field.name] ?? '' : '')
    }
    return errors
  }

  function onEdit(event: Event) {
    if (!options.root.contains(event.target as Node)) return
    refresh()
  }
  function onBlur(event: FocusEvent) {
    const field = options.fields().find(f => f.control === event.target || visualOf(f) === event.target)
    if (!field || !active(field)) return
    touched.add(field.name)
    refresh()
  }
  const listenerOptions = { signal: lifecycle.signal }
  options.root.addEventListener('input', onEdit, listenerOptions)
  options.root.addEventListener('change', onEdit, listenerOptions)
  options.root.addEventListener('focusout', onBlur, listenerOptions)

  function reset() {
    submitted = false
    touched.clear()
    for (const control of rendered.keys()) clear(control)
  }

  function dispose() {
    reset()
    lifecycle.abort()
    options.signal?.removeEventListener('abort', dispose)
  }
  if (options.signal?.aborted) dispose()
  else options.signal?.addEventListener('abort', dispose, { once: true })

  return {
    refresh,
    reset,
    touch(name: string) {
      touched.add(name)
      refresh()
    },
    validate(): boolean {
      submitted = true
      const errors = refresh()
      const first = options.fields().find(field => active(field) && errors[field.name])
      if (first) visualOf(first).focus()
      // Fail closed if a validator reports an error without a corresponding visible control.
      return Object.values(errors).every(error => !error)
    },
    dispose
  }
}

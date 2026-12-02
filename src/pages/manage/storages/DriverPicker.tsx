import { createEffect, createMemo, createSignal, createUniqueId, For, onCleanup, Show } from 'solid-js'
import { locale, t } from '~/i18n'
import { Button } from '~/ui/Button'
import { TextInput } from '~/ui/Field'
import { tm } from '../i18n'
import { driverDisplayName, type DriversDict } from './driverLabels'

export interface DriverPickerProps {
  drivers: readonly string[]
  dict: DriversDict | null
  value: string
  disabled?: boolean
  onSelect: (driver: string) => void
}

export function DriverPicker(props: DriverPickerProps) {
  const inputId = createUniqueId()
  const [query, setQuery] = createSignal('')
  const [open, setOpen] = createSignal(false)
  const [active, setActive] = createSignal(0)
  let rootEl: HTMLDivElement | undefined
  let listEl: HTMLDivElement | undefined

  const collator = createMemo(() => new Intl.Collator(locale(), { sensitivity: 'base', numeric: true }))

  const sorted = createMemo(() => {
    const cmp = collator()
    const dict = props.dict
    return [...props.drivers].sort((a, b) => {
      const byName = cmp.compare(driverDisplayName(dict, a), driverDisplayName(dict, b))
      return byName !== 0 ? byName : cmp.compare(a, b)
    })
  })

  const filtered = createMemo(() => {
    const q = query().trim().toLowerCase()
    if (!q) return sorted()
    return sorted().filter((d) => {
      const label = driverDisplayName(props.dict, d).toLowerCase()
      return d.toLowerCase().includes(q) || label.includes(q)
    })
  })

  createEffect(() => {
    const len = filtered().length
    if (active() >= len) setActive(Math.max(0, len - 1))
  })

  const showList = () => !props.disabled && (!props.value || open() || query().trim() !== '')

  const collapse = () => {
    setQuery('')
    setOpen(false)
  }

  createEffect(() => {
    if (!showList() || !props.value) return
    const onOutside = (e: Event) => {
      const target = e.target
      if (target instanceof Node && rootEl?.contains(target)) return
      collapse()
    }
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('mousedown', onOutside)
    onCleanup(() => {
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('mousedown', onOutside)
    })
  })

  const pick = (driver: string) => {
    props.onSelect(driver)
    collapse()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const list = filtered()
    if (!list.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      const next = (active() + 1) % list.length
      setActive(next)
      listEl?.children[next]?.scrollIntoView?.({ block: 'nearest' })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const next = (active() - 1 + list.length) % list.length
      setActive(next)
      listEl?.children[next]?.scrollIntoView?.({ block: 'nearest' })
    } else if (e.key === 'Enter' && showList()) {
      e.preventDefault()
      const target = list[active()]
      if (target) pick(target)
    } else if (e.key === 'Escape' && props.value) {
      e.preventDefault()
      setQuery('')
      setOpen(false)
    }
  }

  return (
    <div class="mg-field">
      <label class="mg-field-lbl" for={inputId}>
        {tm('storages.driver')}
        <Show when={!props.disabled}>
          <span class="mg-req" aria-hidden="true"> *</span>
        </Show>
      </label>
      <Show
        when={!props.disabled}
        fallback={
          <TextInput
            id={inputId}
            value={props.value ? driverDisplayName(props.dict, props.value) : ''}
            onInput={() => {}}
            disabled
          />
        }
      >
        <div ref={rootEl} class="mg-dp">
          <div class="mg-row">
            <TextInput
              id={inputId}
              aria-label={tm('storages.driver_search')}
              placeholder={props.value ? driverDisplayName(props.dict, props.value) : tm('storages.driver_search_ph')}
              value={query()}
              onInput={(v) => {
                setQuery(v)
                setOpen(true)
                setActive(0)
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={onKeyDown}
            />
            <Show when={props.value && !showList()}>
              <Button onClick={() => setOpen(true)}>{tm('mg.edit')}</Button>
            </Show>
            <Show when={props.value && showList()}>
              <Button onClick={collapse}>{t('common.cancel')}</Button>
            </Show>
          </div>
          <Show when={showList()}>
            <div ref={listEl} class="mg-dp-list" role="listbox" aria-label={tm('storages.driver')}>
              <Show when={filtered().length > 0} fallback={<div class="mg-dp-empty">{tm('storages.driver_empty')}</div>}>
                <For each={filtered()}>
                  {(d, i) => {
                    const label = () => driverDisplayName(props.dict, d)
                    return (
                      <div
                        class="mg-dp-opt"
                        classList={{ on: d === props.value, act: i() === active() }}
                        role="option"
                        data-driver={d}
                        aria-selected={d === props.value}
                        onMouseEnter={() => setActive(i())}
                        onClick={() => pick(d)}
                      >
                        <span>{label()}</span>
                        <Show when={label() !== d}>
                          <span class="mg-dp-key">{d}</span>
                        </Show>
                      </div>
                    )
                  }}
                </For>
              </Show>
            </div>
          </Show>
        </div>
      </Show>
    </div>
  )
}

import { createMemo, createSignal, createUniqueId, Match, Show, Switch } from 'solid-js'
import type { DriverItem } from '~/api/storage'
import { normalizeFieldType } from '~/lib/driver-form'
import { IconButton } from '~/ui/Button'
import { Select, Switch as Toggle, TextInput } from '~/ui/Field'
import { tm, type ManageKey } from '../i18n'
import { humanizeField } from './driverLabels'

const COMMON_LABELS: Record<string, ManageKey> = {
  driver: 'storages.driver',
  mount_path: 'storages.mount_path',
  order: 'storages.order',
  remark: 'mg.remark',
  cache_expiration: 'storages.c_cache_expiration',
  custom_cache_policies: 'storages.c_custom_cache_policies',
  web_proxy: 'storages.c_web_proxy',
  webdav_policy: 'storages.c_webdav_policy',
  proxy_range: 'storages.c_proxy_range',
  down_proxy_url: 'storages.c_down_proxy_url',
  disable_proxy_sign: 'storages.c_disable_proxy_sign',
  order_by: 'storages.c_order_by',
  order_direction: 'storages.c_order_direction',
  extract_folder: 'storages.c_extract_folder',
  disable_index: 'storages.c_disable_index',
  enable_sign: 'storages.c_enable_sign',
  seed_policy: 'storages.c_seed_policy',
}

const COMMON_OPTIONS: Record<string, Record<string, ManageKey>> = {
  webdav_policy: { '302_redirect': 'storages.opt_302_redirect', use_proxy_url: 'storages.opt_use_proxy_url', native_proxy: 'storages.opt_native_proxy' },
  order_by: { name: 'storages.opt_name', size: 'storages.opt_size', modified: 'storages.opt_modified' },
  order_direction: { asc: 'storages.opt_asc', desc: 'storages.opt_desc' },
  extract_folder: { front: 'storages.opt_front', back: 'storages.opt_back' },
  seed_policy: { inherit: 'storages.opt_inherit', on: 'storages.opt_on', off: 'storages.opt_off' },
}

const COMMON_HELPS: Record<string, ManageKey> = {
  mount_path: 'storage.field.mount_path_help',
  order: 'storage.field.order_help',
  cache_expiration: 'storage.field.cache_expiration_help',
  custom_cache_policies: 'storage.field.custom_cache_policies_help',
  proxy_range: 'storage.field.proxy_range_help',
  disable_proxy_sign: 'storage.field.disable_proxy_sign_help',
  seed_policy: 'storage.field.seed_policy_help',
}

export const commonFieldLabel = (name: string): string => {
  const k = COMMON_LABELS[name]
  return k ? tm(k) : humanizeField(name)
}

export const commonFieldHelp = (name: string, fallback?: string): string => {
  const k = Object.prototype.hasOwnProperty.call(COMMON_HELPS, name) ? COMMON_HELPS[name] : undefined
  return k ? tm(k) : (fallback ?? '')
}

export const commonOptionLabel = (field: string, opt: string): string => {
  const k = COMMON_OPTIONS[field]?.[opt]
  return k ? tm(k) : humanizeField(opt)
}

export interface DynamicFieldProps {
  item: DriverItem
  label: string
  help: string
  optionLabel: (opt: string) => string
  value: unknown
  error?: string
  onChange: (value: string | number | boolean) => void
}

export function DynamicField(props: DynamicFieldProps) {
  const id = createUniqueId()
  const [showPwd, setShowPwd] = createSignal(false)
  const kind = createMemo(() => normalizeFieldType(props.item.type))
  const isPassword = () => kind() === 'string' && props.item.name === 'password'

  const selectOptions = createMemo(() => {
    const raw = props.item.options ? props.item.options.split(',').map((s) => s.trim()).filter(Boolean) : []
    const cur = String(props.value ?? '')
    const opts: { value: string; label: string }[] = []
    if ((!props.item.required || cur === '') && !raw.includes('')) {
      opts.push({ value: '', label: tm('mg.none') })
    }
    for (const o of raw) opts.push({ value: o, label: props.optionLabel(o) })
    if (cur && !raw.includes(cur)) opts.push({ value: cur, label: props.optionLabel(cur) })
    return opts
  })

  return (
    <div class="mg-field" classList={{ 'mg-field-wide': kind() === 'text' }}>
      <Show when={kind() !== 'bool'}>
        <label class="mg-field-lbl" for={id}>
          {props.label}
          <Show when={props.item.required}>
            <span class="mg-req" aria-hidden="true"> *</span>
          </Show>
        </label>
      </Show>
      <Switch
        fallback={
          <TextInput
            id={id}
            value={String(props.value ?? '')}
            onInput={(v) => props.onChange(v)}
            aria-invalid={props.error ? 'true' : undefined}
          />
        }
      >
        <Match when={kind() === 'bool'}>
          <Toggle
            checked={Boolean(props.value)}
            onChange={(v) => props.onChange(v)}
            label={props.item.required ? `${props.label} *` : props.label}
          />
        </Match>
        <Match when={kind() === 'number'}>
          <TextInput
            id={id}
            type="number"
            step="1"
            value={String(props.value ?? '')}
            onInput={(v) => {
              if (v === '') return props.onChange('')
              const n = Number.parseInt(v, 10)
              props.onChange(Number.isNaN(n) ? v : n)
            }}
            aria-invalid={props.error ? 'true' : undefined}
          />
        </Match>
        <Match when={kind() === 'float'}>
          <TextInput
            id={id}
            type="number"
            step="any"
            value={String(props.value ?? '')}
            onInput={(v) => {
              if (v === '' || /^-?\d*\.$/.test(v)) return props.onChange(v)
              const n = Number.parseFloat(v)
              props.onChange(Number.isNaN(n) ? v : n)
            }}
            aria-invalid={props.error ? 'true' : undefined}
          />
        </Match>
        <Match when={kind() === 'text'}>
          <textarea
            id={id}
            class="mg-textarea"
            value={String(props.value ?? '')}
            onInput={(e) => props.onChange(e.currentTarget.value)}
            aria-invalid={props.error ? 'true' : undefined}
          />
        </Match>
        <Match when={kind() === 'select'}>
          <Select
            id={id}
            value={String(props.value ?? '')}
            options={selectOptions()}
            onChange={(v) => props.onChange(v)}
          />
        </Match>
        <Match when={isPassword()}>
          <div class="mg-row">
            <TextInput
              id={id}
              type={showPwd() ? 'text' : 'password'}
              value={String(props.value ?? '')}
              onInput={(v) => props.onChange(v)}
              aria-invalid={props.error ? 'true' : undefined}
            />
            <IconButton
              icon={showPwd() ? 'eye-off' : 'eye'}
              label={showPwd() ? tm('mg.hide_secret') : tm('mg.show_secret')}
              onClick={() => setShowPwd((v) => !v)}
            />
          </div>
        </Match>
      </Switch>
      <Show when={props.error}>
        <div class="mg-field-err" role="alert">{props.error}</div>
      </Show>
      <Show when={props.help}>
        <div class="mg-field-help">{props.help}</div>
      </Show>
    </div>
  )
}

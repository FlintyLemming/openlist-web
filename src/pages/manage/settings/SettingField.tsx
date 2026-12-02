import { createMemo, createSignal, createUniqueId, For, Match, Show, Switch } from 'solid-js'
import type { SettingItem } from '~/api/admin'
import { Button, IconButton } from '~/ui/Button'
import { Select, Switch as Toggle, TextInput } from '~/ui/Field'
import { Icon } from '~/ui/Icon'
import { tm } from '../i18n'
import { settingExtraNote, settingHelp, settingLabel, settingOptionLabel } from './dict'

export const SECRET_SETTING_KEYS = new Set([
  'sso_client_secret',
  'ldap_manager_password',
  's3_secret_access_key',
])

export interface SettingFieldProps {
  item: SettingItem
  value: string
  onChange: (value: string) => void
}

export function SettingField(props: SettingFieldProps) {
  const id = createUniqueId()
  const [showSecret, setShowSecret] = createSignal(false)
  const readOnly = () => props.item.flag === 2
  const isSecret = () => props.item.type === 'string' && SECRET_SETTING_KEYS.has(props.item.key)
  const label = () => settingLabel(props.item.key)
  const help = () => settingHelp(props.item.key, props.item.help)
  const note = () => settingExtraNote(props.item.key)

  const selectOptions = createMemo(() => {
    const raw = props.item.options
      ? props.item.options.split(',').map((s) => s.trim()).filter(Boolean)
      : []
    const cur = props.value
    const opts: { value: string; label: string }[] = []
    if (cur === '' && !raw.includes('')) {
      opts.push({ value: '', label: tm('mg.none') })
    }
    for (const o of raw) {
      opts.push({ value: o, label: settingOptionLabel(props.item.key, o) })
    }
    if (cur !== '' && !raw.includes(cur)) {
      opts.push({ value: cur, label: settingOptionLabel(props.item.key, cur) })
    }
    return opts
  })

  return (
    <div class="mg-field">
      <Show when={props.item.type !== 'bool'}>
        <div class="mg-set-lbl-row">
          <label class="mg-field-lbl" for={id}>
            {label()}
          </label>
          <Show when={readOnly()}>
            <span class="mg-set-ro">{tm('settings.readonly')}</span>
          </Show>
        </div>
      </Show>

      <Switch
        fallback={
          <TextInput
            id={id}
            disabled={readOnly()}
            value={props.value}
            onInput={props.onChange}
          />
        }
      >
        <Match when={props.item.type === 'bool'}>
          <Toggle
            checked={props.value === 'true' || props.value === '1'}
            disabled={readOnly()}
            label={label()}
            onChange={(on) => props.onChange(on ? 'true' : 'false')}
          />
        </Match>
        <Match when={props.item.type === 'number'}>
          <TextInput
            id={id}
            type="number"
            disabled={readOnly()}
            value={props.value}
            onInput={props.onChange}
          />
        </Match>
        <Match when={props.item.type === 'text'}>
          <textarea
            id={id}
            class="mg-textarea"
            disabled={readOnly()}
            value={props.value}
            onInput={(e) => props.onChange(e.currentTarget.value)}
          />
        </Match>
        <Match when={props.item.type === 'select'}>
          <Select
            id={id}
            value={props.value}
            options={selectOptions()}
            disabled={readOnly()}
            onChange={props.onChange}
          />
        </Match>
        <Match when={isSecret()}>
          <div class="mg-row">
            <TextInput
              id={id}
              type={showSecret() ? 'text' : 'password'}
              disabled={readOnly()}
              value={props.value}
              onInput={props.onChange}
            />
            <IconButton
              icon={showSecret() ? 'eye-off' : 'eye'}
              label={showSecret() ? tm('mg.hide_secret') : tm('mg.show_secret')}
              onClick={() => setShowSecret((v) => !v)}
            />
          </div>
        </Match>
      </Switch>

      <Show when={help()}>
        {(text) => <div class="mg-field-help">{text()}</div>}
      </Show>
      <Show when={note()}>
        <div class="mg-set-note">{note()}</div>
      </Show>
    </div>
  )
}

export function DeprecatedSettingsCard(props: {
  items: SettingItem[]
  open: boolean
  deletingKey: string | null
  onToggle: () => void
  onDelete: (item: SettingItem) => void
}) {
  return (
    <Show when={props.items.length > 0}>
      <div class="mg-card">
        <button type="button" class="mg-set-dep-btn" aria-expanded={props.open} onClick={props.onToggle}>
          <span>{tm('settings.deprecated_section', { n: props.items.length })}</span>
          <Icon name="chevron-down" size={12} />
        </button>
        <Show when={props.open}>
          <p class="mg-muted">{tm('settings.deprecated_hint')}</p>
          <ul class="mg-set-dep-list">
            <For each={props.items}>
              {(it) => (
                <li class="mg-set-dep-row">
                  <div class="mg-set-dep-meta">
                    <span class="mg-item-name">{settingLabel(it.key)}</span>
                    <Show when={settingLabel(it.key) !== it.key}>
                      <span class="mg-mono">{it.key}</span>
                    </Show>
                    <Show when={it.value}>
                      <span class="mg-set-dep-val">{it.value}</span>
                    </Show>
                  </div>
                  <Button variant="danger" disabled={props.deletingKey === it.key} onClick={() => props.onDelete(it)}>
                    {tm('mg.delete')}
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </div>
    </Show>
  )
}

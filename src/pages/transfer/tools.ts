import { t, type DictKey } from '~/i18n'

export interface ToolField {
  key: string
  setting: string
  kind: 'url' | 'secret' | 'minutes' | 'folder'
  label: DictKey
}

export interface ToolDef {
  name: string
  endpoint: string
  fields: readonly ToolField[]
  note?: DictKey
}

export type ToolStatus = 'ready' | 'not_ready' | 'unset'

const folder = (setting: string): ToolField => ({ key: 'temp_dir', setting, kind: 'folder', label: 'dl.temp_dir' })

/** Configurable offline downloaders in OpenList v4.2.10 (SimpleHttp needs no setup and is omitted). */
export const TOOLS: readonly ToolDef[] = [
  {
    name: 'aria2',
    endpoint: 'set_aria2',
    fields: [
      { key: 'uri', setting: 'aria2_uri', kind: 'url', label: 'dl.uri' },
      { key: 'secret', setting: 'aria2_secret', kind: 'secret', label: 'dl.secret' },
    ],
    note: 'dl.aria2_note',
  },
  {
    name: 'qBittorrent',
    endpoint: 'set_qbit',
    fields: [
      { key: 'url', setting: 'qbittorrent_url', kind: 'url', label: 'dl.uri' },
      { key: 'seedtime', setting: 'qbittorrent_seedtime', kind: 'minutes', label: 'dl.seedtime' },
    ],
  },
  {
    name: 'Transmission',
    endpoint: 'set_transmission',
    fields: [
      { key: 'uri', setting: 'transmission_uri', kind: 'url', label: 'dl.uri' },
      { key: 'seedtime', setting: 'transmission_seedtime', kind: 'minutes', label: 'dl.seedtime' },
    ],
  },
  { name: '115 Cloud', endpoint: 'set_115', fields: [folder('115_temp_dir')] },
  { name: '115 Open', endpoint: 'set_115_open', fields: [folder('115_open_temp_dir')] },
  { name: '123Pan', endpoint: 'set_123_pan', fields: [folder('123_temp_dir')] },
  {
    name: '123 Open',
    endpoint: 'set_123_open',
    fields: [folder('123_open_temp_dir'), { key: 'callback_url', setting: '123_open_callback_url', kind: 'url', label: 'dl.callback_url' }],
  },
  { name: 'PikPak', endpoint: 'set_pikpak', fields: [folder('pikpak_temp_dir')] },
  { name: 'Thunder', endpoint: 'set_thunder', fields: [folder('thunder_temp_dir')] },
  { name: 'ThunderX', endpoint: 'set_thunderx', fields: [folder('thunderx_temp_dir')] },
  { name: 'ThunderBrowser', endpoint: 'set_thunder_browser', fields: [folder('thunder_browser_temp_dir')] },
  { name: 'GuangYaPan', endpoint: 'set_guangyapan', fields: [folder('guangyapan_temp_dir')] },
]

export const SIDE_ALWAYS: ReadonlySet<string> = new Set(['aria2', 'qBittorrent', 'Transmission'])

const LABELS: Record<string, DictKey> = {
  SimpleHttp: 'tool_name.http',
  '115 Cloud': 'tool_name.115',
  '115 Open': 'tool_name.115_open',
  '123Pan': 'tool_name.123',
  '123 Open': 'tool_name.123_open',
  Thunder: 'tool_name.thunder',
  ThunderX: 'tool_name.thunderx',
  ThunderBrowser: 'tool_name.thunder_browser',
  GuangYaPan: 'tool_name.guangyapan',
}

export function toolLabel(name: string): string {
  const key = LABELS[name]
  return key ? t(key) : name
}

/** Readiness comes only from offlineTools(); otherwise check the first field (seedtime defaults to "0"). */
export function toolStatus(def: ToolDef, ready: ReadonlySet<string>, values: Record<string, string>): ToolStatus {
  if (ready.has(def.name)) return 'ready'
  const primary = def.fields[0]
  return primary && (values[primary.setting] ?? '') !== '' ? 'not_ready' : 'unset'
}

/** Backend set_* endpoints expect every field (including seedtime) as a JSON string. */
export function bodyFor(def: ToolDef, form: Record<string, string | number>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of def.fields) {
    const v = form[f.key]
    out[f.key] = v === undefined || v === null ? '' : String(v)
  }
  return out
}

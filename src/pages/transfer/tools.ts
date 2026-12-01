import { t, type DictKey } from '~/i18n'

const LABELS: Record<string, DictKey> = {
  SimpleHttp: 'tool_name.http',
  '115 Cloud': 'tool_name.115',
  '123Pan': 'tool_name.123',
  Thunder: 'tool_name.thunder',
  ThunderX: 'tool_name.thunderx',
  ThunderBrowser: 'tool_name.thunder_browser',
  GuangYaPan: 'tool_name.guangyapan',
}

export function toolLabel(name: string): string {
  const key = LABELS[name]
  return key ? t(key) : name
}

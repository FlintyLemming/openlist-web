import type { SettingGroupSlug } from '~/shell/nav'
import { tm } from '../i18n'
import { SETTING_KEY } from '../ManageSide'
import { SettingForm } from './SettingForm'

export const SETTING_GROUP_ID: Record<SettingGroupSlug, number> = {
  site: 1,
  style: 2,
  preview: 3,
  global: 4,
  sso: 7,
  ldap: 8,
  s3: 9,
  ftp: 10,
  traffic: 11,
}

export default function SettingsPage(props: { group: SettingGroupSlug }) {
  return (
    <>
      <div class="mg-head">
        <h1 class="mg-title">
          {tm('manage.settings')} · {tm(SETTING_KEY[props.group])}
        </h1>
      </div>
      <SettingForm group={SETTING_GROUP_ID[props.group]} />
    </>
  )
}

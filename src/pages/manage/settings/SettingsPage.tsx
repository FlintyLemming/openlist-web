import type { JSX } from 'solid-js'
import type { SettingItem } from '~/api/admin'
import { generateS3KeyPair } from '~/lib/s3-buckets'
import type { SettingGroupSlug } from '~/shell/nav'
import { Button } from '~/ui/Button'
import { InfoBar } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { tm } from '../i18n'
import { SETTING_KEY } from '../ManageSide'
import { ApiTokenCard } from './ApiTokenCard'
import { S3BucketsField, validateS3BucketsRaw } from './S3BucketsField'
import { SettingForm, type SettingFormCtx } from './SettingForm'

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

function S3Header(props: { ctx: SettingFormCtx }) {
  function generateKeys(): void {
    const pair = generateS3KeyPair()
    props.ctx.setValue('s3_access_key_id', pair.accessKeyId)
    props.ctx.setValue('s3_secret_access_key', pair.secretAccessKey)
    toast.info(tm('settings.s3_keys_generated'))
  }

  return (
    <>
      <div class="mg-alert-box mg-alert-warning">
        <InfoBar>{tm('settings.s3_restart_hint')}</InfoBar>
      </div>
      <div class="mg-s3-bar">
        <Button icon="key" onClick={generateKeys}>
          {tm('settings.s3_gen_keys')}
        </Button>
      </div>
    </>
  )
}

const s3RenderField: Record<string, (item: SettingItem, ctx: SettingFormCtx) => JSX.Element> = {
  s3_buckets: (item, ctx) => (
    <S3BucketsField value={ctx.valueOf(item.key)} onChange={(raw) => ctx.setValue(item.key, raw)} />
  ),
}

const validateS3 = (ctx: SettingFormCtx): string | null => validateS3BucketsRaw(ctx.valueOf('s3_buckets'))

export default function SettingsPage(props: { group: SettingGroupSlug }) {
  return (
    <>
      <div class="mg-head">
        <h1 class="mg-title">
          {tm('manage.settings')} · {tm(SETTING_KEY[props.group])}
        </h1>
      </div>
      <SettingForm
        group={SETTING_GROUP_ID[props.group]}
        header={
          props.group === 'global'
            ? () => <ApiTokenCard />
            : props.group === 's3'
              ? (ctx) => <S3Header ctx={ctx} />
              : undefined
        }
        renderField={props.group === 's3' ? s3RenderField : undefined}
        validate={props.group === 's3' ? validateS3 : undefined}
      />
    </>
  )
}

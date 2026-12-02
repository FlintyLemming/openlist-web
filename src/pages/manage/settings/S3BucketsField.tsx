import { createMemo, createUniqueId, Index, Show } from 'solid-js'
import {
  parseS3Buckets,
  serializeS3Buckets,
  validateS3Buckets,
  type S3Bucket,
  type S3BucketValidationError,
} from '~/lib/s3-buckets'
import { account, me } from '~/state/session'
import { Button } from '~/ui/Button'
import { InfoBar } from '~/ui/Feedback'
import { TextInput } from '~/ui/Field'
import { tm } from '../i18n'
import { pickServerFolder } from '../path'
import { settingLabel } from './dict'

export function s3BucketErrorText(code: S3BucketValidationError): string {
  switch (code) {
    case 'empty_name': return tm('settings.s3_err_empty_name')
    case 'empty_path': return tm('settings.s3_err_empty_path')
    case 'duplicate_name': return tm('settings.s3_err_duplicate')
  }
}

export function validateS3BucketsRaw(raw: string): string | null {
  const parsed = parseS3Buckets(raw)
  if (!parsed.ok) return tm('settings.s3_invalid_json')
  const err = validateS3Buckets(parsed.buckets)
  return err ? s3BucketErrorText(err) : null
}

export function S3BucketsField(props: { value: string; onChange: (raw: string) => void }) {
  const taId = createUniqueId()
  const parsed = createMemo(() => parseS3Buckets(props.value))

  const buckets = (): S3Bucket[] => {
    const p = parsed()
    return p.ok ? p.buckets : []
  }

  const validationError = createMemo(() => {
    const p = parsed()
    if (!p.ok) return null
    const code = validateS3Buckets(p.buckets)
    return code ? s3BucketErrorText(code) : null
  })

  function emit(next: S3Bucket[]): void {
    props.onChange(serializeS3Buckets(next))
  }

  function addRow(): void {
    emit([...buckets(), { name: '', path: '' }])
  }

  function updateRow(idx: number, patch: Partial<S3Bucket>): void {
    const list = buckets()
    if (idx < 0 || idx >= list.length) return
    const next = list.map((b, i) => (i === idx ? { ...b, ...patch } : b))
    emit(next)
  }

  function removeRow(idx: number): void {
    emit(buckets().filter((_, i) => i !== idx))
  }

  async function browseRow(idx: number): Promise<void> {
    const cur = buckets()[idx]
    if (!cur) return
    const who = account()
    const picked = await pickServerFolder({
      title: tm('settings.s3_pick_folder'),
      initial: cur.path || '/',
      base: me()?.base_path ?? '/',
    })
    if (picked !== null && account() === who) {
      updateRow(idx, { path: picked })
    }
  }

  return (
    <div class="mg-field">
      <Show
        when={parsed().ok}
        fallback={
          <>
            <label class="mg-field-lbl" for={taId}>
              {settingLabel('s3_buckets')}
            </label>
            <div class="mg-alert-box mg-alert-danger">
              <InfoBar role="alert">{tm('settings.s3_invalid_json')}</InfoBar>
            </div>
            <textarea
              id={taId}
              class="mg-textarea"
              value={props.value}
              onInput={(e) => props.onChange(e.currentTarget.value)}
            />
          </>
        }
      >
        <div class="mg-s3-head">
          <span class="mg-field-lbl">{settingLabel('s3_buckets')}</span>
          <Button icon="plus" onClick={addRow}>
            {tm('settings.s3_add_bucket')}
          </Button>
        </div>

        <div class="mg-s3-wrap">
          <table class="mg-s3-tbl">
            <thead>
              <tr>
                <th>{tm('settings.s3_bucket_name')}</th>
                <th>{tm('settings.s3_bucket_path')}</th>
                <th>{tm('mg.actions')}</th>
              </tr>
            </thead>
            <tbody>
              <Show
                when={buckets().length > 0}
                fallback={
                  <tr>
                    <td colspan="3" class="mg-s3-empty">
                      {tm('settings.s3_buckets_empty')}
                    </td>
                  </tr>
                }
              >
                <Index each={buckets()}>
                  {(row, idx) => (
                    <tr>
                      <td data-label={tm('settings.s3_bucket_name')}>
                        <TextInput
                          value={row().name}
                          placeholder={tm('settings.s3_bucket_name_ph')}
                          aria-label={tm('settings.s3_bucket_name')}
                          onInput={(v) => updateRow(idx, { name: v })}
                        />
                      </td>
                      <td data-label={tm('settings.s3_bucket_path')}>
                        <div class="mg-row">
                          <TextInput
                            value={row().path}
                            placeholder="/"
                            aria-label={tm('settings.s3_bucket_path')}
                            mono
                            onInput={(v) => updateRow(idx, { path: v })}
                          />
                          <Button onClick={() => void browseRow(idx)}>{tm('mg.choose')}</Button>
                        </div>
                      </td>
                      <td>
                        <Button variant="danger" onClick={() => removeRow(idx)}>
                          {tm('mg.delete')}
                        </Button>
                      </td>
                    </tr>
                  )}
                </Index>
              </Show>
            </tbody>
          </table>
        </div>

        <Show when={validationError()}>
          {(msg) => (
            <div class="mg-field-err" role="alert">
              {msg()}
            </div>
          )}
        </Show>
      </Show>
    </div>
  )
}

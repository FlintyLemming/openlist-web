import { t } from '~/i18n'
import { toast } from '~/ui/Toast'

let told = false

/**
 * The browser would not store something the user gave (the sign-in, a folder password): it works until the page is
 * reloaded or closed. Say so once per page session.
 */
export function warnNotKept(): void {
  if (told) return
  told = true
  toast.info(t('common.not_kept'))
}

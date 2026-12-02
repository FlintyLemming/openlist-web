import { createSignal, Show } from 'solid-js'
import { setting } from '~/state/session'
import { resolvedTheme } from '~/state/theme'

// Official OpenList logo geometry from https://res.oplist.org/logo/logo.svg.
const LOGO_BAR =
  'M244.57,776.75c-10.1,0-20.31-2.78-29.46-8.59-25.63-16.3-33.2-50.29-16.9-75.92l201.93-317.6c16.3-25.63,50.29-33.2,75.92-16.9,25.63,16.3,33.2,50.29,16.9,75.92l-201.93,317.6c-10.48,16.48-28.28,25.5-46.46,25.5Z'
const LOGO_ARC =
  'M509.93,907.83c-35.01,0-67.29-4.84-91.84-13.86-15.63-5.74-27.82-18.25-33.15-34.03s-3.23-33.12,5.72-47.16l174.43-273.77c16.32-25.62,50.32-33.15,75.94-16.83,25.62,16.32,33.15,50.32,16.83,75.94l-126.68,198.82c25.39-1.89,54.61-7.42,84.56-19.13,71.29-27.87,127.46-82.26,158.15-153.15,30.53-70.52,31.94-147.78,3.98-217.56-28.43-70.95-82.76-126.78-152.98-157.2-70.23-30.42-147.71-31.59-218.17-3.27-73.46,29.52-126.75,82.48-158.4,157.4-11.82,27.98-44.08,41.08-72.07,29.27-27.98-11.82-41.08-44.08-29.27-72.07,42.86-101.46,118.49-176.38,218.71-216.66,49.54-19.91,101.59-29.4,154.67-28.2,51.11,1.15,100.99,12.12,148.25,32.6,47.14,20.42,89.3,49.27,125.31,85.75,37.27,37.75,66.22,81.98,86.05,131.46,19.64,49.01,28.94,100.74,27.64,153.75-1.26,51.15-12.28,101.08-32.77,148.42-20.54,47.45-49.51,89.78-86.11,125.81-38.15,37.56-82.88,66.53-132.94,86.09-42.5,16.61-89.11,26.08-134.81,27.39-3.71.11-7.4.16-11.05.16Z'

const DEFAULT_LOGO_URLS = new Set([
  'https://res.oplist.org/logo/logo.svg',
  'https://res.oplist.org/logo/logo.png',
  'https://cdn.jsdelivr.net/gh/OpenListTeam/Logo@main/logo.svg',
  'https://cdn.jsdelivr.net/gh/OpenListTeam/Logo@main/logo.png',
])

const SAFE_LOGO_URL = /^(?:https?:\/\/|\/(?!\/)|\.\/|data:image\/)/i

/**
 * Resolves a custom logo URL from the OpenList `logo` setting (`light\ndark` lines).
 * Returns '' when unset, unsafe, or pointing at OpenList's own default logo so the inline SVG is used instead.
 */
export function pickCustomLogo(raw: string, dark: boolean): string {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return ''
  const url = (dark && lines[1]) || lines[0]!
  if (DEFAULT_LOGO_URLS.has(url) || !SAFE_LOGO_URL.test(url)) return ''
  return url
}

/** OpenList brand mark: honours a custom `logo` setting URL and falls back to the inline official SVG. */
export function BrandLogo(props: { size?: number }) {
  const [failedUrl, setFailedUrl] = createSignal('')
  const size = () => props.size ?? 26
  const customUrl = () => {
    const url = pickCustomLogo(setting('logo'), resolvedTheme() === 'dark')
    return url && url !== failedUrl() ? url : ''
  }

  return (
    <Show
      when={customUrl()}
      fallback={
        <svg
          class="brand-logo"
          width={size()}
          height={size()}
          viewBox="104 96 832 832"
          aria-hidden="true"
        >
          <path class="brand-logo-bar" d={LOGO_BAR} />
          <path class="brand-logo-arc" d={LOGO_ARC} />
        </svg>
      }
    >
      {(url) => (
        <img
          class="brand-logo brand-logo-img"
          src={url()}
          width={size()}
          height={size()}
          alt=""
          aria-hidden="true"
          onError={() => setFailedUrl(url())}
        />
      )}
    </Show>
  )
}

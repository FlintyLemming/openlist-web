import { setting } from '~/state/session'
import { tm } from '../i18n'

const LINKS = [
  { key: 'about.repo', href: 'https://github.com/OpenListTeam/OpenList' },
  { key: 'about.docs', href: 'https://doc.oplist.org' },
  { key: 'about.upstream_fe', href: 'https://github.com/OpenListTeam/OpenList-Frontend' },
] as const

export default function AboutPage() {
  const backendVersion = () => setting('version') || tm('about.unknown')

  return (
    <>
      <div class="mg-head">
        <h1 class="mg-title">{tm('manage.about')}</h1>
      </div>

      <div class="mg-card">
        <h2 class="mg-card-title">{tm('about.versions')}</h2>
        <p class="mg-muted">{tm('about.desc')}</p>
        <dl class="mg-ab-dl">
          <div class="mg-ab-row">
            <dt>{tm('about.frontend')}</dt>
            <dd>{__APP_VERSION__}</dd>
          </div>
          <div class="mg-ab-row">
            <dt>{tm('about.backend')}</dt>
            <dd>{backendVersion()}</dd>
          </div>
        </dl>
      </div>

      <div class="mg-card">
        <h2 class="mg-card-title">{tm('about.links')}</h2>
        <ul class="mg-ab-links">
          {LINKS.map((item) => (
            <li>
              <a class="mg-link" href={item.href} target="_blank" rel="noopener noreferrer">
                {tm(item.key)}
              </a>
            </li>
          ))}
        </ul>
      </div>

      <div class="mg-card">
        <h2 class="mg-card-title">{tm('about.license')}</h2>
        <p class="mg-ab-lic">{tm('about.license_body')}</p>
      </div>
    </>
  )
}

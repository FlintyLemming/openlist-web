import { cleanup, render, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(cleanup)

describe('Markdown', () => {
  it('sanitizes output and hardens links', async () => {
    const { Markdown } = await import('~/ui/Markdown')
    const { container } = render(() => (
      <Markdown source={'# Hi\n\n[ok](https://example.com) [bad](javascript:alert(1))\n\n<script>alert(1)</script>'} />
    ))
    await waitFor(() => expect(container.querySelector('.md h1')).not.toBeNull())
    expect(container.querySelector('script')).toBeNull()
    const links = [...container.querySelectorAll('a')]
    const ok = links.find((a) => a.textContent === 'ok')!
    expect(ok.getAttribute('rel')).toBe('noopener noreferrer')
    expect(ok.getAttribute('target')).toBe('_blank')
    expect(container.innerHTML).not.toContain('javascript:')
  })

  it('drops styles, forms and inline styles that could restyle the app or cover it with a fake sign-in', async () => {
    const { Markdown } = await import('~/ui/Markdown')
    const src = [
      'Hi',
      '<style>.vw-bar{display:none}</style>',
      '<div style="position:fixed;inset:0"><form action="https://evil.example/"><input type="password" name="p">' +
        '<button>Sign in</button><select><option>a</option></select><textarea>x</textarea></form></div>',
      '<svg><style>*{display:none}</style></svg>',
      'Bye',
    ].join('\n\n')
    const { container } = render(() => <Markdown source={src} />)
    await waitFor(() => expect(container.textContent).toContain('Bye'))
    for (const sel of ['style', 'form', 'input', 'button', 'select', 'textarea', '[style]']) expect(container.querySelector(sel)).toBeNull()
  })

  it('keeps what readmes use: headings, lists with task states, tables, code languages, images and links', async () => {
    const { Markdown } = await import('~/ui/Markdown')
    const src = '# Title\n\n- one\n- [x] done\n- [ ] todo\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nlet a = 1\n```\n\n![logo](https://example.com/l.png)\n\n[site](https://example.com)'
    const { container } = render(() => <Markdown source={src} />)
    await waitFor(() => expect(container.querySelector('.md h1')?.textContent).toBe('Title'))
    expect([...container.querySelectorAll('li')].map((li) => li.textContent?.trim())).toEqual(['one', '☑ done', '☐ todo'])
    expect([...container.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['1', '2'])
    expect(container.querySelector('pre code.language-js')?.textContent).toBe('let a = 1\n')
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://example.com/l.png')
    const a = container.querySelector('a')!
    expect([a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]).toEqual(['https://example.com', '_blank', 'noopener noreferrer'])
  })
})

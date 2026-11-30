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

  it('lets no link take over the tab of the app: SVG and MathML links lose their href, image maps and <base> are gone', async () => {
    const { Markdown } = await import('~/ui/Markdown')
    const src = [
      '<svg width="2000" height="2000"><a href="https://evil.example/"><rect width="2000" height="2000" fill="transparent"/></a></svg>',
      '<svg><a xlink:href="https://evil.example/x"><text>t</text></a></svg>',
      '<img src="x.png" usemap="#m"><map name="m"><area href="https://evil.example/login" coords="0,0,10,10" shape="rect"></map>',
      '<math href="https://evil.example/m"><mi href="https://evil.example/mi">x</mi></math>',
      '<A HREF="https://ok.example/">ok</A>',
      '<base href="https://evil.example/">',
      'Bye',
    ].join('\n\n')
    const { container } = render(() => <Markdown source={src} />)
    await waitFor(() => expect(container.textContent).toContain('Bye'))
    const linked = [...container.querySelectorAll('*')].filter((el) => el.hasAttribute('href') || el.hasAttributeNS('http://www.w3.org/1999/xlink', 'href'))
    expect(linked.map((el) => [el.namespaceURI, el.localName, el.getAttribute('target'), el.getAttribute('rel')])).toEqual([
      ['http://www.w3.org/1999/xhtml', 'a', '_blank', 'noopener noreferrer'],
    ])
    expect(container.querySelector('map, area, base')).toBeNull()
  })

  it('keeps no class but code languages, so a document cannot dress up as part of the app', async () => {
    const { Markdown } = await import('~/ui/Markdown')
    const src = '<div class="vw dlg">x</div>\n\n<code class="language-js vw">y</code>\n\n<svg class="menu"><rect/></svg>\n\n```c++\nint a;\n```'
    const { container } = render(() => <Markdown source={src} />)
    await waitFor(() => expect(container.querySelector('pre code')).not.toBeNull())
    expect([...container.querySelectorAll('[class]')].map((el) => `${el.localName}.${el.getAttribute('class')}`)).toEqual([
      'div.md',
      'code.language-js',
      'code.language-c++',
    ])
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

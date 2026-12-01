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

  it('drops what could start media, take focus or keys, speak for the app or clash with its ids (F31)', async () => {
    const { Markdown } = await import('~/ui/Markdown')
    const src = [
      '<audio src="https://example.com/a.mp3" autoplay loop></audio>',
      '<video src="https://example.com/v.mp4" autoplay muted controls></video>',
      '<p tabindex="1" accesskey="s" autofocus>focus</p>',
      '<a href="https://ok.example/" tabindex="1">ok</a>',
      '<div role="alertdialog" aria-modal="true" aria-label="Session expired" aria-live="assertive">spoof</div>',
      '<p id="cl-5-0">clash</p>',
      '<p contenteditable="true">edit</p>',
      'Bye',
    ].join('\n\n')
    const { container } = render(() => <Markdown source={src} />)
    await waitFor(() => expect(container.textContent).toContain('Bye'))
    const attrs = [...container.querySelectorAll('.md *')].flatMap((el) => el.getAttributeNames())
    for (const a of ['autoplay', 'tabindex', 'accesskey', 'autofocus', 'role', 'id', 'contenteditable']) expect(attrs).not.toContain(a)
    expect(attrs.filter((n) => n.startsWith('aria-'))).toEqual([])
    // What the document is still allowed to show stays: the players (a video with its controls) and the link.
    expect(container.querySelector('audio')?.getAttribute('src')).toBe('https://example.com/a.mp3')
    expect(container.querySelector('video')?.hasAttribute('controls')).toBe(true)
    expect(container.querySelector('a')?.getAttribute('href')).toBe('https://ok.example/')
  })

  it('puts each table, Markdown or HTML, in a box of its own that scrolls sideways; a document cannot claim that box (F21)', async () => {
    const { Markdown } = await import('~/ui/Markdown')
    const src = '| a |\n|---|\n| 1 |\n\n<table><tr><td>x</td></tr></table>\n\n<div class="md-wide">fake</div>'
    const { container } = render(() => <Markdown source={src} />)
    await waitFor(() => expect(container.querySelectorAll('table').length).toBe(2))
    const boxes = [...container.querySelectorAll('.md-wide')]
    expect(boxes.map((b) => b.children.length === 1 && b.firstElementChild!.localName)).toEqual(['table', 'table'])
    expect([...container.querySelectorAll('table')].every((t) => t.parentElement!.classList.contains('md-wide'))).toBe(true)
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

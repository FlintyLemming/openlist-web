import { describe, expect, it } from 'vitest'
import type { Obj } from '~/api/types'
import { frameUrl, neighbor, officeKind, openKind, parseIframePreviews, viewKindOf } from '~/pages/viewer/kind'

const o = (name: string, type: number): Obj => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: '', thumb: '', type })
const dirObj = (name: string): Obj => ({ ...o(name, 1), is_dir: true })

const SETTING = '{"doc,docx":{"Microsoft":"https://v/?src=$e_url","Google":"https://g/?u=$e_url"}}'

describe('parseIframePreviews', () => {
  it('lists the previews configured for the extension, in setting order', () => {
    const ifr = parseIframePreviews(SETTING, 'a.DOCX')
    expect(ifr.map((i) => i.name)).toEqual(['Microsoft', 'Google'])
    expect(ifr[0]!.template).toBe('https://v/?src=$e_url')
    expect(parseIframePreviews(SETTING, 'a.doc').length).toBe(2)
    expect(parseIframePreviews(SETTING, 'a.pdf')).toEqual([])
    expect(parseIframePreviews(SETTING, 'docx')).toEqual([])
  })

  it('returns nothing for bad JSON or a setting of the wrong shape', () => {
    expect(parseIframePreviews('not json', 'a.docx')).toEqual([])
    expect(parseIframePreviews('', 'a.docx')).toEqual([])
    expect(parseIframePreviews('[1]', 'a.docx')).toEqual([])
    expect(parseIframePreviews('{"docx":"https://x"}', 'a.docx')).toEqual([])
    expect(parseIframePreviews('{"docx":{"A":5,"B":"https://b"}}', 'a.docx')).toEqual([{ name: 'B', template: 'https://b' }])
  })

  it('accepts /regex/ keys tested against the extension, as the old frontend did', () => {
    const s = '{"/^(mp4|mkv)$/i":{"P":"https://p/?u=$e_url"},"/[/":{"Bad":"https://x"}}'
    expect(parseIframePreviews(s, 'a.MKV').map((i) => i.name)).toEqual(['P'])
    expect(parseIframePreviews(s, 'a.avi')).toEqual([])
  })

  it('reads the default OpenList setting', () => {
    const def = JSON.stringify({
      'doc,docx,xls,xlsx,ppt,pptx': { Microsoft: 'https://view.officeapps.live.com/op/view.aspx?src=$e_url', Google: 'https://docs.google.com/gview?url=$e_url&embedded=true' },
      pdf: { 'PDF.js': 'https://res.oplist.org/pdf.js/web/viewer.html?file=$e_url' },
    })
    expect(parseIframePreviews(def, 'report.pptx').map((i) => i.name)).toEqual(['Microsoft', 'Google'])
    expect(parseIframePreviews(def, 'book.pdf').map((i) => i.name)).toEqual(['PDF.js'])
  })
})

describe('viewKindOf', () => {
  const ifr = parseIframePreviews(SETTING, 'a.DOCX')
  it('picks the view for each kind of file', () => {
    expect(viewKindOf(o('a.mkv', 2), [])).toBe('video')
    expect(viewKindOf(o('a.jpg', 5), [])).toBe('image')
    expect(viewKindOf(o('a.mp3', 3), [])).toBe('audio')
    expect(viewKindOf(o('README.md', 4), [])).toBe('markdown')
    expect(viewKindOf(o('notes.MARKDOWN', 0), [])).toBe('markdown')
    expect(viewKindOf(o('tvshow.nfo', 0), [])).toBe('text')
    expect(viewKindOf(o('page.html', 4), [])).toBe('html')
    expect(viewKindOf(o('page.HTM', 0), [])).toBe('html')
    expect(viewKindOf(o('a.pdf', 0), [])).toBe('pdf')
    expect(viewKindOf(o('a.doc', 0), ifr)).toBe('iframe')
    expect(viewKindOf(o('a.bin', 0), [])).toBe('none')
  })

  it('shows the newer Office files itself and leaves the older ones to a custom preview', () => {
    for (const n of ['a.DOCX', 'a.xlsx', 'a.xlsm', 'a.xls', 'a.pptx']) expect(viewKindOf(o(n, 0), ifr)).toBe('office')
    expect(['a.docx', 'a.xls', 'a.pptx', 'a.doc', 'a.ppt', 'constructor', 'a.constructor'].map(officeKind)).toEqual(['word', 'sheet', 'slides', null, null, null, null])
    expect(viewKindOf(o('a.ppt', 0), [])).toBe('none')
  })

  it('prefers the built-in view when a custom preview also matches', () => {
    expect(viewKindOf(o('a.pdf', 0), ifr)).toBe('pdf')
    expect(viewKindOf(o('a.txt', 4), ifr)).toBe('text')
    expect(viewKindOf(o('Makefile', 4), [])).toBe('text')
  })
})

describe('openKind', () => {
  it('opens a file in the editor (a new text file) as text whatever its name, keeping Markdown', () => {
    for (const k of ['none', 'image', 'video', 'audio', 'pdf', 'iframe', 'text'] as const) expect(openKind(k, true)).toBe('text')
    expect(openKind('markdown', true)).toBe('markdown')
  })
  it('keeps the kind otherwise', () => {
    for (const k of ['none', 'image', 'video', 'audio', 'pdf', 'iframe', 'text', 'markdown'] as const) expect(openKind(k, false)).toBe(k)
  })
})

describe('neighbor', () => {
  const list = [dirObj('sub'), o('a.mkv', 2), o('b.txt', 4), o('c.jpg', 5)]
  it('steps to the next or previous file, skipping folders', () => {
    expect(neighbor(list, 'a.mkv', 1)?.name).toBe('b.txt')
    expect(neighbor(list, 'c.jpg', -1)?.name).toBe('b.txt')
    expect(neighbor([o('x', 0), dirObj('d'), o('y', 0)], 'x', 1)?.name).toBe('y')
  })
  it('stops at either end and for names not in the list', () => {
    expect(neighbor(list, 'a.mkv', -1)).toBeNull()
    expect(neighbor(list, 'c.jpg', 1)).toBeNull()
    expect(neighbor(list, 'gone.txt', 1)).toBeNull()
  })
})

describe('frameUrl', () => {
  const v = { url: 'http://h/p/a b.docx?sign=1', durl: 'http://h/d/a b.docx?sign=1', name: 'a b.docx' }
  it('fills the template with the file links', () => {
    expect(frameUrl('https://v/?src=$e_url&n=$name', v)).toBe(
      'https://v/?src=http%3A%2F%2Fh%2Fp%2Fa%20b.docx%3Fsign%3D1&n=a%20b.docx',
    )
    expect(frameUrl('/viewer.html?file=$e_durl', v)).toBe('/viewer.html?file=http%3A%2F%2Fh%2Fd%2Fa%20b.docx%3Fsign%3D1')
  })
  it('refuses anything that is not a web page', () => {
    expect(frameUrl('javascript:alert($name)', v)).toBeNull()
    expect(frameUrl(' JavaScript:alert(1)', v)).toBeNull()
    expect(frameUrl('data:text/html,<b>$name</b>', v)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import type { Obj } from '~/api/types'
import { assToVtt, defaultSubtitle, srtToVtt, subtitleCandidates } from '~/lib/subtitle'

const o = (name: string): Obj => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })
const vtt = (...cues: [string, string, string][]) => 'WEBVTT\n' + cues.map(([a, b, t]) => `\n${a} --> ${b}\n${t}\n`).join('')
const AB = vtt(['00:00:01.000', '00:00:02.000', 'A'], ['00:00:03.000', '00:00:04.000', 'B'])

describe('srtToVtt cue boundaries', () => {
  it('a whitespace-only line separates cues like an empty one', () => {
    expect(srtToVtt('1\n00:00:01,000 --> 00:00:02,000\nA\n \n2\n00:00:03,000 --> 00:00:04,000\nB\n')).toBe(AB)
    expect(srtToVtt('1\n00:00:01,000 --> 00:00:02,000\nA\n\t \n\n2\n00:00:03,000 --> 00:00:04,000\nB')).toBe(AB)
  })
  it('cues without a blank line between them are two cues; the next number is not text', () => {
    expect(srtToVtt('1\n00:00:01,000 --> 00:00:02,000\nA\n2\n00:00:03,000 --> 00:00:04,000\nB\n')).toBe(AB)
    expect(srtToVtt('00:00:01,000 --> 00:00:02,000\nA\n00:00:03,000 --> 00:00:04,000\nB')).toBe(AB)
  })
  it('a number that belongs to the text stays', () => {
    expect(srtToVtt('1\n00:00:01,000 --> 00:00:02,000\nCount:\n2\n\n2\n00:00:03,000 --> 00:00:04,000\nB')).toBe(
      vtt(['00:00:01.000', '00:00:02.000', 'Count:\n2'], ['00:00:03.000', '00:00:04.000', 'B']),
    )
  })
  it('lone CR, CRLF, BOM, hours over 99, short fractions', () => {
    expect(srtToVtt('1\r00:00:01,000 --> 00:00:02,000\rA\rB\r\r')).toBe(vtt(['00:00:01.000', '00:00:02.000', 'A\nB']))
    expect(srtToVtt('﻿1\r\n100:00:00,5 --> 100:00:01,25\r\nlate\r\n')).toBe(vtt(['100:00:00.500', '100:00:01.250', 'late']))
  })
})

describe('cue text', () => {
  it('srt: <i> <b> <u> kept, other tags dropped, stray < and & and --> escaped, entities left alone', () => {
    expect(srtToVtt('1\n00:00:01,000 --> 00:00:02,000\na < b & c <font color="red">x</font> <i>y</i><b>z</b><u>w</u> &amp; --> end')).toBe(
      vtt(['00:00:01.000', '00:00:02.000', 'a &lt; b &amp; c x <i>y</i><b>z</b><u>w</u> &amp; --&gt; end']),
    )
  })
  const ass = (t: string) => `[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,${t}`
  it('ass: empty lines inside a cue are dropped (WebVTT would end the cue there)', () => {
    expect(assToVtt(ass('a\\N\\Nb\\N'))).toBe(vtt(['00:00:01.000', '00:00:02.000', 'a\nb']))
    expect(assToVtt(ass('\\N\\N'))).toBe('WEBVTT\n')
  })
  it('ass: < > & are escaped', () => {
    expect(assToVtt(ass('x < y & z > w'))).toBe(vtt(['00:00:01.000', '00:00:02.000', 'x &lt; y &amp; z &gt; w']))
  })
})

describe('subtitle matching', () => {
  it('candidates: the video name must be followed by a separator or the extension', () => {
    const rel = ['Show.S01E10.srt', 'Show.S01E1.srt', 'Show.S01E1.chs.srt', 'Show.S01E1 eng.srt', 'Show.S01E1_x.srt', 'Show.S01E1-y.srt', 'Show.S01E1b.srt'].map(o)
    expect(subtitleCandidates('Show.S01E1.mkv', rel).map((x) => x.name)).toEqual([
      'Show.S01E1.srt', 'Show.S01E1.chs.srt', 'Show.S01E1 eng.srt', 'Show.S01E1_x.srt', 'Show.S01E1-y.srt',
    ])
  })
  const pick = (video: string, names: string[]) => defaultSubtitle(names.map(o), video)?.name
  it('default: only the part after the video name counts', () => {
    expect(pick('Escape.S01.mkv', ['Escape.S01.jpn.srt', 'Escape.S01.eng.srt', 'Escape.S01.chs.srt'])).toBe('Escape.S01.chs.srt')
    expect(pick('Escape.S01.mkv', ['Escape.S01.jpn.srt', 'Escape.S01.eng.srt'])).toBe('Escape.S01.jpn.srt')
  })
  it('default: as a whole token', () => {
    expect(pick('v.mkv', ['v.desc.srt', 'v.sc.srt'])).toBe('v.sc.srt')
    expect(pick('v.mkv', ['v.desc.srt', 'v.eng.srt'])).toBe('v.desc.srt') // none matches: the first
    expect(pick('v.mkv', ['v.eng.srt', 'v_sc.srt'])).toBe('v_sc.srt')
    expect(pick('v.mkv', ['v.eng.srt', 'v-zh.srt'])).toBe('v-zh.srt')
    expect(pick('v.mkv', ['v.eng.srt', 'v.zh-CN.srt'])).toBe('v.zh-CN.srt')
    expect(pick('v.mkv', ['v.eng.srt', 'v.chs&eng.ass'])).toBe('v.chs&eng.ass')
    expect(pick('v.mkv', ['v.eng.srt', 'v.简体.srt'])).toBe('v.简体.srt')
    expect(pick('v.mkv', ['v.eng.srt', 'v.chsx.srt'])).toBe('v.eng.srt')
  })
})

describe('subtitle names: combining marks belong to the word', () => {
  const names = (video: string, files: string[]) => subtitleCandidates(video, files.map(o)).map((x) => x.name)
  it('a vowel sign or a decomposed accent right after the video name continues the word, so it is not listed', () => {
    expect(names('कम.mkv', ['कम.srt', 'कमी.srt'])).toEqual(['कम.srt'])
    expect(names('ก.mkv', ['ก.srt', 'กิ.srt'])).toEqual(['ก.srt'])
    expect(names('Cafe.mkv', ['Cafe.srt', 'Café.srt'])).toEqual(['Cafe.srt'])
  })
  it('a language word with a combining mark stays one word', () => {
    expect(defaultSubtitle([o('Show.eng.srt'), o('Show.chśx.srt'), o('Show.chs.srt')], 'Show.mkv')?.name).toBe('Show.chs.srt')
  })
})

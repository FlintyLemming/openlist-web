import { describe, expect, it } from 'vitest'
import type { Obj } from '~/api/types'
import { assToVtt, defaultSubtitle, srtToVtt, subtitleCandidates, toVtt } from '~/lib/subtitle'

const o = (name: string): Obj => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })

describe('subtitle', () => {
  it('converts srt to WebVTT', () => {
    expect(srtToVtt('1\r\n00:00:01,000 --> 00:00:02,500\r\nHello\r\n\r\n2\r\n00:01:00,000 --> 00:01:01,000\r\nBye\r\n'))
      .toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello\n\n00:01:00.000 --> 00:01:01.000\nBye\n')
  })
  it('srt: BOM, multi-line cues, short timestamps, cue positions and ASS tags', () => {
    expect(srtToVtt('﻿1\n0:00:01,5 --> 0:00:02,25 X1:100 X2:200\n{\\an8}Line one\nLine two\n\n\n\n2\n01:00:00,000 --> 01:00:01,000\nlast'))
      .toBe('WEBVTT\n\n00:00:01.500 --> 00:00:02.250\nLine one\nLine two\n\n01:00:00.000 --> 01:00:01.000\nlast\n')
  })
  it('srt without any cue gives an empty but valid file', () => {
    expect(srtToVtt('')).toBe('WEBVTT\n')
  })
  it('converts ass to WebVTT', () => {
    expect(assToVtt('[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\an8}Hi\\Nthere, friend'))
      .toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHi\nthere, friend\n')
  })
  it('ass: comments, drawings, out-of-order lines, hard spaces and soft breaks', () => {
    const ass = [
      '[Script Info]', 'Title: x', '', '[V4+ Styles]', 'Style: Default,Arial', '',
      '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      'Dialogue: 0,0:00:10.00,0:00:11.00,Default,,0,0,0,,second',
      'Comment: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,not shown',
      'Dialogue: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,{\\p1}m 0 0 l 10 10{\\p0}',
      'Dialogue: 0,1:02:03.04,1:02:04.00,Default,,0,0,0,,{\\i1}fancy{\\i0}\\hspace\\nsoft',
      'Dialogue: 0,0:00:02.00,0:00:03.00,Default,,0,0,0,,first',
    ].join('\r\n')
    expect(assToVtt(ass)).toBe(
      'WEBVTT\n\n00:00:02.000 --> 00:00:03.000\nfirst\n\n00:00:10.000 --> 00:00:11.000\nsecond\n\n01:02:03.040 --> 01:02:04.000\nfancy space\nsoft\n',
    )
  })
  it('ass: column positions come from the Format line', () => {
    expect(assToVtt('[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,a,b')).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\na,b\n')
  })
  it('picks the converter by extension; vtt only loses a BOM', () => {
    expect(toVtt('a.srt', '1\n00:00:01,000 --> 00:00:02,000\nx\n')).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nx\n')
    expect(toVtt('a.VTT', '﻿WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nx\n')).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nx\n')
    expect(toVtt('a.ssa', '[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,x')).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nx\n')
  })
  it('finds the subtitles that belong to a video', () => {
    const rel = [o('Show.S01E01.chs.srt'), o('Show.S01E01.eng.ass'), o('Show.S01E01.nfo'), o('Other.srt')]
    expect(subtitleCandidates('Show.S01E01.mkv', rel).map((x) => x.name)).toEqual(['Show.S01E01.chs.srt', 'Show.S01E01.eng.ass'])
    expect(defaultSubtitle(subtitleCandidates('Show.S01E01.mkv', rel), 'Show.S01E01.mkv')?.name).toBe('Show.S01E01.chs.srt')
  })
  it('candidates: all four extensions, no related list, folders ignored', () => {
    const rel = [o('v.vtt'), o('v.SSA'), { ...o('v.folder.srt'), is_dir: true }]
    expect(subtitleCandidates('v.mp4', rel).map((x) => x.name)).toEqual(['v.vtt', 'v.SSA'])
    expect(subtitleCandidates('v.mp4', [])).toEqual([])
  })
  it('default subtitle: first when none says Chinese, null when none', () => {
    expect(defaultSubtitle([o('v.eng.srt'), o('v.jpn.srt')], 'v.mp4')?.name).toBe('v.eng.srt')
    expect(defaultSubtitle([o('v.eng.srt'), o('v.简体.srt')], 'v.mp4')?.name).toBe('v.简体.srt')
    expect(defaultSubtitle([], 'v.mp4')).toBeNull()
  })
})

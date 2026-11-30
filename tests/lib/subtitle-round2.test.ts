import { describe, expect, it } from 'vitest'
import type { Obj } from '~/api/types'
import { defaultSubtitle, subtitleCandidates } from '~/lib/subtitle'

const o = (name: string): Obj => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })
const names = (video: string, rel: string[]) => subtitleCandidates(video, rel.map(o)).map((x) => x.name)
const pick = (video: string, rel: string[]) => defaultSubtitle(rel.map(o), video)?.name

describe('candidates with bracketed and fullwidth tags', () => {
  it('any non-letter, non-digit may follow the video name', () => {
    expect(names('X [01][1080p].mkv', ['X [01][1080p][TC].ass', 'X [01][1080p][SC].ass'])).toEqual(['X [01][1080p][TC].ass', 'X [01][1080p][SC].ass'])
    const rel = ['Movie[chs].srt', 'Movie(简体).srt', 'Movie【简体】.ass', 'Movie（中字）.ass', 'Movie+chs.srt']
    expect(names('Movie.mkv', rel)).toEqual(rel)
  })
  it('still rejects names that only continue the video name', () => {
    expect(names('Show.S01E1.mkv', ['Show.S01E10.srt', 'Show.S01E1b.srt', 'Show.S01E1.srt'])).toEqual(['Show.S01E1.srt'])
    expect(names('电影.mkv', ['电影中字.srt', '电影.中字.srt'])).toEqual(['电影.中字.srt'])
  })
})

describe('default subtitle with combined tags', () => {
  it('JPSC, SCJP, CHS count as Simplified; CHT, JPTC, TC do not', () => {
    expect(pick('X.mkv', ['X.CHT.ass', 'X.JPSC.ass'])).toBe('X.JPSC.ass')
    expect(pick('X.mkv', ['X.eng.ass', 'X.jpsc.ass'])).toBe('X.jpsc.ass')
    expect(pick('X.mkv', ['X.JPTC.ass', 'X.SCJP.ass'])).toBe('X.SCJP.ass')
    expect(pick('X.mkv', ['X.CHT.ass', 'X.JPN.CHS.ass'])).toBe('X.JPN.CHS.ass')
  })
  it('and nothing else matches by accident', () => {
    for (const w of ['desc', 'chsx', 'tc', 'cht', 'jptc', 'scx', 'jpscx']) expect(pick('X.mkv', ['X.first.ass', `X.${w}.ass`])).toBe('X.first.ass')
  })
})

describe('the video name is not searched', () => {
  it('a base name containing sc, chs or 简 does not make every subtitle Chinese', () => {
    expect(pick('Show.SC.S01E01.mkv', ['Show.SC.S01E01.eng.srt', 'Show.SC.S01E01.chs.srt'])).toBe('Show.SC.S01E01.chs.srt')
    expect(pick('Show.SC.S01E01.mkv', ['Show.SC.S01E01.jpn.srt', 'Show.SC.S01E01.eng.srt'])).toBe('Show.SC.S01E01.jpn.srt')
    expect(pick('简繁.mkv', ['简繁.eng.srt', '简繁.简体.srt'])).toBe('简繁.简体.srt')
    expect(pick('简繁.mkv', ['简繁.jpn.srt', '简繁.eng.srt'])).toBe('简繁.jpn.srt')
  })
})

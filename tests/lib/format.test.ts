import { describe, expect, it } from 'vitest'
import { formatClock, formatDate, formatPair, formatShortDate, formatSize } from '~/lib/format'

describe('format', () => {
  it('formatSize', () => {
    expect(formatSize(0)).toBe('0 B')
    expect(formatSize(1023)).toBe('1023 B')
    expect(formatSize(1536)).toBe('1.5 KB')
    expect(formatSize(880640)).toBe('860 KB')
    expect(formatSize(1258291)).toBe('1.2 MB')
    expect(formatSize(4520452079)).toBe('4.21 GB')
    expect(formatSize(4002266349568)).toBe('3.64 TB')
  })
  it('formatDate', () => {
    expect(formatDate('2024-11-02T20:55:00+08:00')).toBe('2024-11-02 12:55')
    expect(formatDate('0001-01-01T00:00:00Z')).toBe('')
    expect(formatDate('garbage')).toBe('')
  })

  it('formatShortDate: month, day and time within the current year, the full date before it', () => {
    const now = new Date('2026-12-12T04:00:00Z')
    expect(formatShortDate('2026-12-11T22:17:00Z', now)).toBe('12-11 22:17')
    expect(formatShortDate('2025-12-11T22:17:00Z', now)).toBe('2025-12-11')
    expect(formatShortDate('0001-01-01T00:00:00Z', now)).toBe('')
    expect(formatShortDate('garbage', now)).toBe('')
  })
  it('formatSize says a value that rounds up to 1024 of a unit in the next unit (T3 backlog)', () => {
    expect(formatSize(1048575)).toBe('1 MB') // 1023.999 KB
    expect(formatSize(1048524)).toBe('1023.9 KB')
    expect(formatSize(1073741823)).toBe('1.00 GB') // 1023.999 MB
    expect(formatSize(1099511627775)).toBe('1.00 TB') // 1023.999 GB, shown with two decimals
    expect(formatSize(1024 ** 5 * 1023.999)).toBe('1024.00 PB') // no unit above PB to move to
    expect(formatSize(1048576)).toBe('1 MB')
  })
  it('formatClock', () => {
    expect(formatClock(723)).toBe('12:03')
    expect(formatClock(3723)).toBe('1:02:03')
    expect(formatClock(5)).toBe('0:05')
  })
  it('formatPair', () => {
    expect(formatPair(2577000000, 6120000000)).toBe('2.4 / 5.7 GB')
    expect(formatPair(21797000000, 52183000000)).toBe('20.3 / 48.6 GB')
    expect(formatPair(512, 2048)).toBe('0.5 / 2 KB')
    expect(formatPair(0, 1000)).toBe('0 / 1000 B')
    expect(formatPair(3000, 2048)).toBe('2 / 2 KB')
    expect(formatPair(10, 0)).toBe('')
  })
})

import { describe, expect, it } from 'vitest'
import { emptySel, pointerAction, reduceSel, selSummary, type Sel } from '~/lib/selection'

const O = ['a', 'b', 'c', 'd', 'e']
const sorted = (s: Sel) => [...s.selected].sort()
const at = (name: string) => reduceSel(emptySel, { t: 'click', name }, O)

describe('reduceSel', () => {
  it('click selects one item; Shift extends from the anchor; Ctrl toggles', () => {
    let s = reduceSel(emptySel, { t: 'click', name: 'b' }, O)
    expect([...s.selected]).toEqual(['b'])
    expect(s.anchor).toBe('b')
    expect(s.cursor).toBe('b')
    s = reduceSel(s, { t: 'range', name: 'd' }, O)
    expect(sorted(s)).toEqual(['b', 'c', 'd'])
    expect(s.anchor).toBe('b')
    expect(s.cursor).toBe('d')
    s = reduceSel(s, { t: 'toggle', name: 'a' }, O)
    expect(s.selected.has('a')).toBe(true)
    expect(s.anchor).toBe('a')
    s = reduceSel(s, { t: 'toggle', name: 'c' }, O)
    expect(sorted(s)).toEqual(['a', 'b', 'd'])
  })

  it('range replaces the selection and works upwards', () => {
    const s = reduceSel(reduceSel(at('d'), { t: 'toggle', name: 'a' }, O), { t: 'range', name: 'c' }, O)
    expect(sorted(s)).toEqual(['a', 'b', 'c'])
    expect(sorted(reduceSel(at('d'), { t: 'range', name: 'b' }, O))).toEqual(['b', 'c', 'd'])
  })

  it('range without an anchor selects just that item', () => {
    const s = reduceSel(emptySel, { t: 'range', name: 'c' }, O)
    expect([...s.selected]).toEqual(['c'])
    expect(s.anchor).toBe('c')
  })

  it('arrow moves select the new item, Shift extends, Ctrl only moves the cursor', () => {
    let s = reduceSel(at('d'), { t: 'move', delta: 1 }, O)
    expect([...s.selected]).toEqual(['e'])
    s = reduceSel(at('b'), { t: 'move', delta: 2, extend: true }, O)
    expect(sorted(s)).toEqual(['b', 'c', 'd'])
    expect(s.anchor).toBe('b')
    s = reduceSel(s, { t: 'move', delta: -1, extend: true }, O)
    expect(sorted(s)).toEqual(['b', 'c'])
    s = reduceSel(at('b'), { t: 'move', delta: 1, keep: true }, O)
    expect([...s.selected]).toEqual(['b'])
    expect(s.cursor).toBe('c')
    s = reduceSel(s, { t: 'space' }, O)
    expect(sorted(s)).toEqual(['b', 'c'])
    s = reduceSel(s, { t: 'space' }, O)
    expect(sorted(s)).toEqual(['b'])
  })

  it('clamps at the ends and starts from the first item without a cursor', () => {
    expect(reduceSel(at('e'), { t: 'move', delta: 5 }, O).cursor).toBe('e')
    expect(reduceSel(at('b'), { t: 'move', delta: -9 }, O).cursor).toBe('a')
    expect(reduceSel(emptySel, { t: 'move', delta: 1 }, O).cursor).toBe('a')
    expect([...reduceSel(emptySel, { t: 'move', delta: -1 }, O).selected]).toEqual(['a'])
    expect(reduceSel(at('c'), { t: 'move', delta: -Infinity, keep: true }, O)).toMatchObject({ cursor: 'a', anchor: 'c' })
  })

  it('home and end jump to the ends, extending with Shift', () => {
    expect([...reduceSel(at('c'), { t: 'home' }, O).selected]).toEqual(['a'])
    expect([...reduceSel(at('c'), { t: 'end' }, O).selected]).toEqual(['e'])
    expect(sorted(reduceSel(at('c'), { t: 'end', extend: true }, O))).toEqual(['c', 'd', 'e'])
    expect(sorted(reduceSel(at('c'), { t: 'home', extend: true }, O))).toEqual(['a', 'b', 'c'])
  })

  it('selects all, clears (keeping the cursor) and prunes names that left the list', () => {
    expect(reduceSel(emptySel, { t: 'all' }, O).selected.size).toBe(5)
    const cleared = reduceSel(reduceSel(at('c'), { t: 'all' }, O), { t: 'clear' }, O)
    expect(cleared.selected.size).toBe(0)
    expect(cleared.cursor).toBe('c')
    expect([...reduceSel(cleared, { t: 'move', delta: 1 }, O).selected]).toEqual(['d'])
    expect([...reduceSel({ selected: new Set(['a', 'x']), anchor: 'x', cursor: 'x' }, { t: 'prune' }, O).selected]).toEqual(['a'])
    expect(reduceSel({ selected: new Set(['x']), anchor: 'x', cursor: 'x' }, { t: 'prune' }, O)).toMatchObject({ anchor: null, cursor: null })
  })

  it('moves the cursor of a pruned item to its nearest surviving neighbour', () => {
    const s = { selected: new Set(['c']), anchor: 'c', cursor: 'c' }
    expect(reduceSel(s, { t: 'prune', prev: O }, ['a', 'b', 'd', 'e']).cursor).toBe('d')
    expect(reduceSel({ ...s, cursor: 'e' }, { t: 'prune', prev: O }, ['a', 'b', 'c', 'd']).cursor).toBe('d')
    expect(reduceSel(s, { t: 'prune', prev: O }, ['a', 'b', 'd', 'e']).selected.size).toBe(0)
  })

  it('ignores keyboard moves in an empty list', () => {
    expect(reduceSel(emptySel, { t: 'move', delta: 1 }, [])).toEqual(emptySel)
    expect(reduceSel(emptySel, { t: 'end' }, [])).toEqual(emptySel)
  })
})

describe('pointerAction', () => {
  it('maps modifier keys to Explorer click actions', () => {
    const e = (o: Partial<MouseEvent> = {}) => ({ shiftKey: false, ctrlKey: false, metaKey: false, ...o })
    expect(pointerAction(e(), 'a')).toEqual({ t: 'click', name: 'a' })
    expect(pointerAction(e({ ctrlKey: true }), 'a')).toEqual({ t: 'toggle', name: 'a' })
    expect(pointerAction(e({ metaKey: true }), 'a')).toEqual({ t: 'toggle', name: 'a' })
    expect(pointerAction(e({ shiftKey: true }), 'a')).toEqual({ t: 'range', name: 'a' })
  })
})

describe('selSummary', () => {
  it('computes tri-state summary and never treats an empty list as all-selected', () => {
    expect(selSummary(new Set(), [])).toEqual({ total: 0, selected: 0, all: false, some: false })
    expect(selSummary(new Set(['a']), [])).toEqual({ total: 0, selected: 0, all: false, some: false })
    expect(selSummary(new Set(), O)).toEqual({ total: 5, selected: 0, all: false, some: false })
    expect(selSummary(new Set(['a', 'c']), O)).toEqual({ total: 5, selected: 2, all: false, some: true })
    expect(selSummary(new Set(O), O)).toEqual({ total: 5, selected: 5, all: true, some: false })
    expect(selSummary(new Set(['a', 'stale']), ['a', 'b'])).toEqual({ total: 2, selected: 1, all: false, some: true })
  })
})

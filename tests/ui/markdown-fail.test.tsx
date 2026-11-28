import { cleanup, render, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Markdown } from '~/ui/Markdown'

const state = vi.hoisted(() => ({ fail: true }))
vi.mock('marked', async (orig) => {
  if (state.fail) throw new Error('chunk failed')
  return orig()
})

afterEach(cleanup)

describe('Markdown load failure', () => {
  it('falls back to plain text, then retries on a later mount', async () => {
    const first = render(() => <Markdown source="**raw**" />)
    await waitFor(() => expect(first.container.querySelector('pre.md')).not.toBeNull())
    expect(first.container.querySelector('pre.md')!.textContent).toBe('**raw**')
    first.unmount()

    state.fail = false
    const second = render(() => <Markdown source="**raw**" />)
    await waitFor(() => expect(second.container.querySelector('.md strong')).not.toBeNull())
  })
})

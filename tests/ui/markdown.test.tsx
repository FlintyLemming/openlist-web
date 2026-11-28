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
})

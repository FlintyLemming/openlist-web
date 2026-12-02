import { describe, expect, it, vi } from 'vitest'

const picker = vi.hoisted(() => ({ pickFolder: vi.fn() }))
vi.mock('~/ui/FolderPicker', async (orig) => ({
  ...(await orig<object>()),
  pickFolder: (...a: unknown[]) => picker.pickFolder(...a),
}))

import { pickServerFolder, toServerPath, toUserPath } from '~/pages/manage/path'

describe('manage path helpers', () => {
  it('converts server paths to user-relative paths respecting prefix boundaries', () => {
    expect(toUserPath('/team/docs', '/team')).toBe('/docs')
    expect(toUserPath('/team', '/team')).toBe('/')
    expect(toUserPath('/other', '/team')).toBe('/')
    expect(toUserPath('/team2/docs', '/team')).toBe('/')
    expect(toUserPath('/a/b', '/')).toBe('/a/b')
  })

  it('converts user-relative paths back to server paths', () => {
    expect(toServerPath('/docs', '/team')).toBe('/team/docs')
    expect(toServerPath('/', '/team')).toBe('/team')
    expect(toServerPath('/a', '/')).toBe('/a')
    expect(toServerPath('/', '/')).toBe('/')
  })

  it('pickServerFolder translates initial and picked paths across base_path', async () => {
    picker.pickFolder.mockResolvedValueOnce('/sub/dir')
    const res = await pickServerFolder({ title: 'Pick', initial: '/team/docs', base: '/team' })
    expect(picker.pickFolder).toHaveBeenCalledWith({ title: 'Pick', initial: '/docs' })
    expect(res).toBe('/team/sub/dir')

    picker.pickFolder.mockResolvedValueOnce(null)
    expect(await pickServerFolder({ title: 'Pick', initial: '/team', base: '/team' })).toBeNull()
  })
})

import { expect, it } from 'vitest'
import { resolveConfig } from '~/config'

it('root deployment', () =>
  expect(resolveConfig({ base_path: '/', cdn: '' }, 'http://h')).toEqual({ apiBase: 'http://h', basePath: '/', assetBase: '' }))
it('sub-path deployment', () =>
  expect(resolveConfig({ base_path: '/list', cdn: '/list' }, 'http://h')).toEqual({ apiBase: 'http://h/list', basePath: '/list', assetBase: '/list' }))
it('explicit api and trailing slashes', () =>
  expect(resolveConfig({ base_path: '/list/', api: 'https://api.x/' }, 'http://h')).toEqual({ apiBase: 'https://api.x', basePath: '/list', assetBase: '/list' }))
it('dev mode without injected values', () =>
  expect(resolveConfig(undefined, 'http://localhost:5173')).toEqual({ apiBase: 'http://localhost:5173', basePath: '/', assetBase: '' }))

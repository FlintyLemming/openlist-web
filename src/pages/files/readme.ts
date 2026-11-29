import type { Obj } from '~/api/types'
import type { DirData } from '~/state/files'

export type ReadmeSource = { kind: 'inline'; text: string } | { kind: 'file'; obj: Obj } | null

const FILES = ['README.md', 'readme.md']

/** The API readme wins; otherwise, with autorender, the folder's own readme file. `objs` is the unfiltered listing. */
export function readmeSource(d: DirData, objs: Obj[], autorender: boolean): ReadmeSource {
  if (d.readme) return { kind: 'inline', text: d.readme }
  if (!autorender) return null
  for (const name of FILES) {
    const obj = objs.find((o) => !o.is_dir && o.name === name)
    if (obj) return { kind: 'file', obj }
  }
  return null
}

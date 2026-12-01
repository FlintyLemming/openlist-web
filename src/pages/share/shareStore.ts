import { createSignal, type Accessor } from 'solid-js'
import type { Resp } from '~/api/http'
import type { FsGetData, FsListData, Obj } from '~/api/types'
import { dirname, normalizePath } from '~/lib/path'
import { readJSON, writeJSON } from '~/lib/storage'

export type ShareState =
  | { kind: 'loading' }
  | { kind: 'code'; wrong: boolean }
  | { kind: 'failed'; code: number; message: string; gone: boolean }
  | { kind: 'folder' }
  | { kind: 'file'; obj: FsGetData }

export interface ShareListing {
  path: string
  objs: Obj[]
  readme: string
  header: string
}

export interface ShareCodes {
  read(sid: string): string
  write(sid: string, code: string): void
}

export interface ShareStoreDeps {
  get(path: string, pwd: string, signal: AbortSignal): Promise<Resp<FsGetData>>
  list(path: string, pwd: string, signal: AbortSignal): Promise<Resp<FsListData>>
  codes: ShareCodes
}

export interface ShareStore {
  state: Accessor<ShareState>
  listing: Accessor<ShareListing | null>
  name: Accessor<string>
  code: Accessor<string>
  /** When opening a deep link inside a folder share resolved to a file, holds its sub-path (e.g. '/sub/a.txt'). */
  deepFile: Accessor<string | null>
  open(sid: string, sub: string, o?: { knownDir?: boolean; pwd?: string }): Promise<void>
  submitCode(code: string): Promise<void>
  retry(): Promise<void>
  dispose(): void
}

const CODES_KEY = 'olw.share'
const GONE_RE = /does not exist|expired|no longer valid|invalid share id/i
const isGone = (code: number, message: string) => code === 400 || GONE_RE.test(message)

/** Multi-file share roots are synthetic dirs whose name equals the share ID and zero time. */
const rootNameOf = (sid: string, d: Pick<Obj, 'name' | 'is_dir' | 'modified'>): string =>
  d.is_dir && d.name === sid && (!d.modified || d.modified.startsWith('0001-')) ? '' : d.name

/** Backend `/api/fs/*` path inside a share (raw `sid`, never URL-encoded). */
export function sharePath(sid: string, sub: string): string {
  const norm = normalizePath(sub)
  return norm === '/' ? `/@s/${sid}` : `/@s/${sid}${norm}`
}

/** Anonymous share access codes remembered for the browser session (`sessionStorage['olw.share']`). */
export const sessionCodes: ShareCodes = {
  read(sid) {
    const map = readJSON<Record<string, string>>(CODES_KEY, {}, 'session')
    const v = map[sid]
    return typeof v === 'string' ? v : ''
  },
  write(sid, code) {
    const map = readJSON<Record<string, string>>(CODES_KEY, {}, 'session')
    writeJSON(CODES_KEY, { ...map, [sid]: code }, 'session')
  },
}

export function createShareStore(deps: ShareStoreDeps): ShareStore {
  const [state, setState] = createSignal<ShareState>({ kind: 'loading' })
  const [listing, setListing] = createSignal<ShareListing | null>(null)
  const [name, setName] = createSignal('')
  const [code, setCode] = createSignal('')
  const [deepFile, setDeepFile] = createSignal<string | null>(null)

  let ctrl: AbortController | null = null
  let seq = 0
  let curSid = ''
  let curSub = '/'
  let curKnownDir = false
  let hasName = false

  async function run(sid: string, sub: string, o: { knownDir?: boolean; pwd?: string; fromSubmit?: boolean } = {}): Promise<void> {
    ctrl?.abort()
    const myCtrl = new AbortController()
    ctrl = myCtrl
    const mySeq = ++seq
    const stale = () => mySeq !== seq || myCtrl.signal.aborted

    const norm = normalizePath(sub)
    if (sid !== curSid) {
      curSid = sid
      hasName = false
      setName('')
      setListing(null)
    }
    curSub = norm
    curKnownDir = !!o.knownDir
    setDeepFile(null)

    const tryPwd = o.fromSubmit ? (o.pwd ?? '') : (o.pwd || deps.codes.read(sid) || '')
    const remember = (pwd: string) => {
      if (pwd) deps.codes.write(sid, pwd)
      setCode(pwd)
    }

    if (!o.fromSubmit) setState({ kind: 'loading' })

    const failFrom = (r: { code: number; message: string }) => {
      if (r.code === -1) return
      if (r.code === 403) setState({ kind: 'code', wrong: o.fromSubmit || !!tryPwd })
      else setState({ kind: 'failed', code: r.code, message: r.message, gone: isGone(r.code, r.message) })
    }

    let dirPath = norm
    if (!o.knownDir) {
      const g = await deps.get(sharePath(sid, norm), tryPwd, myCtrl.signal)
      if (stale()) return
      if (g.code !== 200 || !g.data) return failFrom(g)
      remember(tryPwd)
      if (norm === '/') {
        hasName = true
        setName(rootNameOf(sid, g.data))
        if (!g.data.is_dir) {
          setListing(null)
          setState({ kind: 'file', obj: g.data })
          return
        }
      } else {
        if (!hasName) {
          const rg = await deps.get(sharePath(sid, '/'), tryPwd, myCtrl.signal)
          if (stale()) return
          if (rg.code === 200 && rg.data) {
            hasName = true
            setName(rootNameOf(sid, rg.data))
          }
        }
        if (!g.data.is_dir) {
          dirPath = dirname(norm)
          setDeepFile(norm)
        }
      }
    }

    const l = await deps.list(sharePath(sid, dirPath), tryPwd, myCtrl.signal)
    if (stale()) return
    if (l.code !== 200 || !l.data) return failFrom(l)
    remember(tryPwd)
    setListing({
      path: dirPath,
      objs: l.data.content ?? [],
      readme: l.data.readme ?? '',
      header: l.data.header ?? '',
    })
    setState({ kind: 'folder' })
  }

  return {
    state,
    listing,
    name,
    code,
    deepFile,
    open: (sid, sub, o) => run(sid, sub, o),
    submitCode: (c) => run(curSid, curSub, { knownDir: curKnownDir, pwd: c, fromSubmit: true }),
    retry: () => run(curSid, curSub, { knownDir: false, pwd: code() || undefined }),
    dispose: () => {
      seq++
      ctrl?.abort()
    },
  }
}

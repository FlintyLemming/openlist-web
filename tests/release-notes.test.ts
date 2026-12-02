// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

// @ts-expect-error scripts/release-notes.mjs is plain Node ESM without a .d.ts file
import * as releaseNotesMod from '../scripts/release-notes.mjs'

interface RawCommit {
  hash: string
  shortHash?: string
  subject: string
  author?: string
}

interface ParsedCommit {
  hash: string
  shortHash: string
  subject: string
  author: string
  type: string | null
  scope: string | null
  breaking: boolean
  description: string
  category: string
}

interface CommitGroup {
  id: string
  title: string
  commits: ParsedCommit[]
}

interface GenerateResult {
  markdown: string
  tag: string
  prevTag: string | null
  prerelease: boolean
  commitCount: number
}

const {
  DEFAULT_REPO,
  normalizeTag,
  isPrereleaseTag,
  parseCommit,
  groupCommits,
  findPreviousTag,
  renderReleaseNotes,
  generateReleaseNotes,
} = releaseNotesMod as {
  DEFAULT_REPO: string
  normalizeTag: (rawTag: string) => string
  isPrereleaseTag: (tag: string) => boolean
  parseCommit: (commit: RawCommit) => ParsedCommit
  groupCommits: (commits: RawCommit[]) => CommitGroup[]
  findPreviousTag: (targetRef: string, currentTag: string | null, cwd?: string) => string | null
  renderReleaseNotes: (opts: {
    tag: string
    prevTag?: string | null
    commits?: RawCommit[]
    repo?: string
    checksums?: string
  }) => string
  generateReleaseNotes: (opts: {
    tag: string
    prevTag?: string | null
    ref?: string
    repo?: string
    cwd?: string
    checksums?: string
  }) => GenerateResult
}

const SCRIPT_PATH = resolve('scripts/release-notes.mjs')
const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Author',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test Author',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function initGitRepo(): string {
  const dir = makeTempDir('openlist-release-notes-')
  git(dir, ['init', '-q'])
  git(dir, ['config', 'user.name', 'Test Author'])
  git(dir, ['config', 'user.email', 'test@example.com'])
  return dir
}

function commitFile(cwd: string, filename: string, content: string, message: string): string {
  writeFileSync(join(cwd, filename), content, 'utf8')
  git(cwd, ['add', filename])
  git(cwd, ['commit', '-q', '-m', message])
  return git(cwd, ['rev-parse', 'HEAD'])
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('tag normalization and prerelease detection', () => {
  it('normalizes bare semver and validates tag format', () => {
    expect(normalizeTag('v0.1.0')).toBe('v0.1.0')
    expect(normalizeTag('0.1.0')).toBe('v0.1.0')
    expect(normalizeTag('  v1.2.3-beta.1  ')).toBe('v1.2.3-beta.1')
    expect(normalizeTag('0.2.0-rc.2')).toBe('v0.2.0-rc.2')

    expect(() => normalizeTag('')).toThrow()
    expect(() => normalizeTag('   ')).toThrow()
    expect(() => normalizeTag('release-1')).toThrow()
    expect(() => normalizeTag('v1.0')).toThrow()
  })

  it('detects prerelease tags (-alpha, -beta, -rc) accurately', () => {
    expect(isPrereleaseTag('v0.1.0')).toBe(false)
    expect(isPrereleaseTag('v1.2.3')).toBe(false)
    expect(isPrereleaseTag('v1.2.3+build.42')).toBe(false)

    expect(isPrereleaseTag('v0.2.0-alpha')).toBe(true)
    expect(isPrereleaseTag('v0.2.0-alpha.1')).toBe(true)
    expect(isPrereleaseTag('v0.2.0-beta.1')).toBe(true)
    expect(isPrereleaseTag('v1.0.0-rc.1')).toBe(true)
    expect(isPrereleaseTag('0.2.0-beta.2')).toBe(true)
  })
})

describe('commit parsing and grouping', () => {
  it('parses Conventional Commits with scope, breaking indicator, and fallback category', () => {
    const feat = parseCommit({
      hash: '1111111222222233333333444444445555555566',
      subject: 'feat(files): add grid thumbnail view',
    })
    expect(feat).toMatchObject({
      shortHash: '1111111',
      type: 'feat',
      scope: 'files',
      breaking: false,
      description: 'add grid thumbnail view',
      category: 'feat',
    })

    const breaking = parseCommit({
      hash: '2222222333333344444444555555556666666677',
      subject: 'feat(api)!: drop legacy v2 endpoint',
    })
    expect(breaking).toMatchObject({
      type: 'feat',
      scope: 'api',
      breaking: true,
      description: 'drop legacy v2 endpoint',
      category: 'feat',
    })

    const ci = parseCommit({
      hash: '3333333444444455555555666666667777777788',
      subject: 'ci: add automated GitHub Release workflow',
    })
    expect(ci.category).toBe('maintenance')
    expect(ci.scope).toBeNull()

    const other = parseCommit({
      hash: '4444444555555566666666777777778888888899',
      subject: 'Adjust release packaging metadata',
    })
    expect(other).toMatchObject({
      type: null,
      scope: null,
      breaking: false,
      description: 'Adjust release packaging metadata',
      category: 'other',
    })
  })

  it('groups commits in canonical category order and omits empty categories', () => {
    const groups = groupCommits([
      { hash: 'a111111', subject: 'docs(readme): update install guide' },
      { hash: 'b222222', subject: 'fix(auth): refresh expired token' },
      { hash: 'c333333', subject: 'feat(viewer): add subtitle selector' },
      { hash: 'd444444', subject: 'perf(list): memoize row measurement' },
      { hash: 'e555555', subject: 'refactor(state): simplify router state' },
      { hash: 'f666666', subject: 'chore(deps): bump vite to 8.4.0' },
      { hash: 'g777777', subject: 'build: exclude .vite from archive' },
      { hash: 'h888888', subject: 'misc non-conventional commit' },
    ])

    expect(groups.map((g) => g.id)).toEqual([
      'feat',
      'fix',
      'perf',
      'refactor',
      'docs',
      'maintenance',
      'other',
    ])
    expect(groups.map((g) => g.title)).toEqual([
      '✨ 新增功能',
      '🐛 问题修复',
      '⚡ 性能优化',
      '♻️ 代码重构',
      '📝 文档更新',
      '🔧 维护与构建',
      '📦 其他变更',
    ])
    expect(groups.find((g) => g.id === 'maintenance')?.commits).toHaveLength(2)

    const onlyFix = groupCommits([{ hash: 'z999999', subject: 'fix: single bugfix' }])
    expect(onlyFix.map((g) => g.id)).toEqual(['fix'])
  })
})

describe('release notes rendering (first release, incremental, prerelease)', () => {
  it('renders first-release notes with commit link, quick-deploy command, and checksum info', () => {
    const md = renderReleaseNotes({
      tag: 'v0.1.0',
      prevTag: null,
      commits: [
        { hash: 'aaaaaaa111111122222223333333444444455555', shortHash: 'aaaaaaa', subject: 'feat(files): add directory tree' },
        { hash: 'bbbbbbb111111122222223333333444444455555', shortHash: 'bbbbbbb', subject: 'fix(login): handle 401 redirect' },
      ],
    })

    expect(md).toContain('首个正式发布版本 `v0.1.0`')
    expect(md).not.toContain('预发布版本')
    expect(md).toContain('### ✨ 新增功能')
    expect(md).toContain('### 🐛 问题修复')
    expect(md).toContain(`https://github.com/${DEFAULT_REPO}/commits/v0.1.0`)
    expect(md).not.toContain('/compare/')
    expect(md).toContain(
      `curl -fsSL https://raw.githubusercontent.com/${DEFAULT_REPO}/main/scripts/deploy.sh | bash -s -- --version v0.1.0 --dir /path/to/openlist-web-dist`,
    )
    expect(md).toContain('openlist-web-dist.tar.gz')
    expect(md).toContain('openlist-web-dist.zip')
    expect(md).toContain('SHA256SUMS.txt')
    expect(md).toContain('sha256sum -c SHA256SUMS.txt --ignore-missing')
  })

  it('renders incremental release notes with compare link, breaking changes, prerelease banner, and checksums', () => {
    const checksums = [
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef  openlist-web-dist.tar.gz',
      'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210  openlist-web-dist.zip',
    ].join('\n')

    const md = renderReleaseNotes({
      tag: 'v0.2.0-beta.1',
      prevTag: 'v0.1.0',
      commits: [
        { hash: 'ccccccc111111122222223333333444444455555', shortHash: 'ccccccc', subject: 'feat(config)!: switch config schema' },
      ],
      checksums,
    })

    expect(md).toContain('预发布版本（Prerelease）')
    expect(md).toContain('## ⚠️ 破坏性变更')
    expect(md).toContain('自 `v0.1.0` 以来的以下变更')
    expect(md).toContain(
      `[\`v0.1.0...v0.2.0-beta.1\`](https://github.com/${DEFAULT_REPO}/compare/v0.1.0...v0.2.0-beta.1)`,
    )
    expect(md).toContain('--version v0.2.0-beta.1')
    expect(md).toContain('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef  openlist-web-dist.tar.gz')
  })

  it('handles empty commit list gracefully', () => {
    const md = renderReleaseNotes({ tag: 'v0.1.1', prevTag: 'v0.1.0', commits: [] })
    expect(md).toContain('本版本暂无新增代码提交')
  })
})

describe('git history integration and CLI invocation', () => {
  it('generates first-release and incremental release notes from a real git repository', () => {
    const repoDir = initGitRepo()
    commitFile(repoDir, 'a.txt', '1\n', 'feat(core): initial bootstrap')
    commitFile(repoDir, 'b.txt', '2\n', 'fix(core): fix boot sequence')

    // First release before any tags exist
    expect(findPreviousTag('HEAD', 'v0.1.0', repoDir)).toBeNull()
    const first = generateReleaseNotes({ tag: 'v0.1.0', cwd: repoDir })
    expect(first.prevTag).toBeNull()
    expect(first.prerelease).toBe(false)
    expect(first.commitCount).toBe(2)
    expect(first.markdown).toContain('initial bootstrap')
    expect(first.markdown).toContain('fix boot sequence')
    expect(first.markdown).toContain('/commits/v0.1.0')

    // Tag v0.1.0, then add commits for v0.2.0-rc.1
    git(repoDir, ['tag', 'v0.1.0'])
    commitFile(repoDir, 'c.txt', '3\n', 'feat(viewer): add pdf zoom controls')
    commitFile(repoDir, 'd.txt', '4\n', 'docs(readme): document deploy script')
    git(repoDir, ['tag', 'v0.2.0-rc.1'])

    const second = generateReleaseNotes({ tag: 'v0.2.0-rc.1', cwd: repoDir })
    expect(second.prevTag).toBe('v0.1.0')
    expect(second.prerelease).toBe(true)
    expect(second.commitCount).toBe(2)
    expect(second.markdown).toContain('add pdf zoom controls')
    expect(second.markdown).toContain('document deploy script')
    expect(second.markdown).not.toContain('initial bootstrap')
    expect(second.markdown).toContain('/compare/v0.1.0...v0.2.0-rc.1')
  })

  it('supports CLI --help, error on missing --tag, stdout mode, and --output + --checksums mode', () => {
    const helpOut = execFileSync(process.execPath, [SCRIPT_PATH, '--help'], { encoding: 'utf8' })
    expect(helpOut).toContain('Usage: node scripts/release-notes.mjs --tag <vX.Y.Z>')

    expect(() =>
      execFileSync(process.execPath, [SCRIPT_PATH], {
        encoding: 'utf8',
        env: { ...process.env, GITHUB_REF_NAME: '' },
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    ).toThrow()

    const repoDir = initGitRepo()
    commitFile(repoDir, 'a.txt', '1\n', 'feat: initial commit')
    git(repoDir, ['tag', 'v0.1.0'])
    commitFile(repoDir, 'b.txt', '2\n', 'perf(grid): speed up thumbnail rendering')
    git(repoDir, ['tag', 'v0.2.0'])

    const checksumPath = join(repoDir, 'SHA256SUMS.txt')
    writeFileSync(
      checksumPath,
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  openlist-web-dist.tar.gz\n',
      'utf8',
    )
    const outPath = join(repoDir, 'out', 'RELEASE_NOTES.md')

    execFileSync(
      process.execPath,
      [
        SCRIPT_PATH,
        '--tag',
        'v0.2.0',
        '--cwd',
        repoDir,
        '--repo',
        'Acme/openlist-web',
        '--checksums',
        checksumPath,
        '--output',
        outPath,
      ],
      { encoding: 'utf8' },
    )

    const written = readFileSync(outPath, 'utf8')
    expect(written).toContain('⚡ 性能优化')
    expect(written).toContain('speed up thumbnail rendering')
    expect(written).not.toContain('initial commit')
    expect(written).toContain('https://github.com/Acme/openlist-web/compare/v0.1.0...v0.2.0')
    expect(written).toContain('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  openlist-web-dist.tar.gz')

    // Also verify stdout invocation on first release without --output
    const stdoutFirst = execFileSync(
      process.execPath,
      [SCRIPT_PATH, '--tag', 'v0.1.0', '--prev-tag', '', '--cwd', repoDir],
      { encoding: 'utf8' },
    )
    expect(stdoutFirst).toContain('initial commit')
    expect(stdoutFirst).toContain('/commits/v0.1.0')
  })
})

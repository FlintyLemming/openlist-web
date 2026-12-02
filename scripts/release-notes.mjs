#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const DEFAULT_REPO = 'FlintyLemming/openlist-web'

export const CATEGORIES = [
  { id: 'feat', title: '✨ 新增功能', types: ['feat'] },
  { id: 'fix', title: '🐛 问题修复', types: ['fix'] },
  { id: 'perf', title: '⚡ 性能优化', types: ['perf'] },
  { id: 'refactor', title: '♻️ 代码重构', types: ['refactor'] },
  { id: 'docs', title: '📝 文档更新', types: ['docs'] },
  { id: 'maintenance', title: '🔧 维护与构建', types: ['chore', 'ci', 'build', 'test', 'style'] },
  { id: 'other', title: '📦 其他变更', types: [] },
]

const TYPE_TO_CATEGORY = new Map(
  CATEGORIES.flatMap((cat) => cat.types.map((t) => [t, cat.id])),
)

const SEMVER_TAG_RE = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const PRERELEASE_TAG_RE = /^v?\d+\.\d+\.\d+-[0-9A-Za-z.-]+(?:\+[0-9A-Za-z.-]+)?$/
const CONVENTIONAL_RE = /^([a-zA-Z]+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/

/**
 * Normalize and validate a release tag (e.g. "0.1.0" -> "v0.1.0", "v0.2.0-beta.1" -> "v0.2.0-beta.1").
 */
export function normalizeTag(rawTag) {
  if (typeof rawTag !== 'string') {
    throw new Error('Release tag must be a non-empty string (e.g. v0.1.0)')
  }
  const trimmed = rawTag.trim()
  if (!trimmed) {
    throw new Error('Release tag must be a non-empty string (e.g. v0.1.0)')
  }
  const normalized = /^\d/.test(trimmed) ? `v${trimmed}` : trimmed
  if (!SEMVER_TAG_RE.test(normalized)) {
    throw new Error(`Invalid release tag "${rawTag}": expected semver tag like v0.1.0 or v0.2.0-beta.1`)
  }
  return normalized
}

/**
 * Return true if the tag carries a semver prerelease identifier (e.g. -alpha, -beta.1, -rc.1).
 */
export function isPrereleaseTag(tag) {
  if (typeof tag !== 'string') return false
  return PRERELEASE_TAG_RE.test(tag.trim())
}

/**
 * Parse a git commit object into a structured Conventional Commit record.
 */
export function parseCommit(commit) {
  const hash = String(commit.hash ?? '').trim()
  const shortHash = String(commit.shortHash ?? hash.slice(0, 7)).trim()
  const subject = String(commit.subject ?? '').trim()
  const author = String(commit.author ?? '').trim()

  const match = CONVENTIONAL_RE.exec(subject)
  if (!match) {
    return {
      hash,
      shortHash,
      subject,
      author,
      type: null,
      scope: null,
      breaking: false,
      description: subject,
      category: 'other',
    }
  }

  const [, rawType, rawScope, bang, rawDesc] = match
  const type = rawType.toLowerCase()
  const scope = rawScope ? rawScope.trim() : null
  const breaking = Boolean(bang)
  const category = TYPE_TO_CATEGORY.get(type) ?? 'other'
  const description = category === 'other' ? subject : rawDesc.trim()

  return {
    hash,
    shortHash,
    subject,
    author,
    type,
    scope: category === 'other' ? null : scope,
    breaking,
    description,
    category,
  }
}

/**
 * Group commits into ordered, non-empty release note categories.
 */
export function groupCommits(commits) {
  const buckets = new Map(CATEGORIES.map((c) => [c.id, []]))
  for (const commit of commits) {
    const parsed = 'category' in commit && commit.category ? commit : parseCommit(commit)
    const target = buckets.get(parsed.category) ?? buckets.get('other')
    target.push(parsed)
  }

  return CATEGORIES.map((cat) => ({
    id: cat.id,
    title: cat.title,
    commits: buckets.get(cat.id),
  })).filter((group) => group.commits.length > 0)
}

function runGit(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

export function gitRefExists(ref, cwd = process.cwd()) {
  try {
    runGit(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], cwd)
    return true
  } catch {
    return false
  }
}

/**
 * Find the nearest reachable previous v* tag before targetRef, excluding currentTag.
 * Returns null if no previous v* tag exists (first release).
 */
export function findPreviousTag(targetRef, currentTag, cwd = process.cwd()) {
  const args = ['describe', '--tags', '--abbrev=0', '--match', 'v*']
  if (currentTag) {
    args.push('--exclude', currentTag)
  }
  args.push(targetRef)

  try {
    const tag = runGit(args, cwd)
    return tag || null
  } catch {
    return null
  }
}

/**
 * Read non-merge commits from git in the given tag/ref range.
 */
export function readCommits({ fromTag = null, toRef = 'HEAD', cwd = process.cwd() } = {}) {
  const range = fromTag ? `${fromTag}..${toRef}` : toRef
  const raw = runGit(
    ['log', '--no-merges', '--format=%H%x1f%h%x1f%s%x1f%an%x1e', range],
    cwd,
  )
  if (!raw) return []

  const commits = []
  for (const entry of raw.split('\x1e')) {
    const trimmed = entry.trim()
    if (!trimmed) continue
    const [hash, shortHash, subject, author = ''] = trimmed.split('\x1f')
    if (!hash || !subject) continue
    commits.push({
      hash: hash.trim(),
      shortHash: (shortHash || hash.slice(0, 7)).trim(),
      subject: subject.trim(),
      author: author.trim(),
    })
  }
  return commits
}

export function formatCommitLine(commit, repo = DEFAULT_REPO) {
  const parsed = 'category' in commit && commit.category ? commit : parseCommit(commit)
  const breakingPrefix = parsed.breaking ? '⚠️ **[破坏性变更]** ' : ''
  const scopePrefix = parsed.scope ? `**${parsed.scope}**: ` : ''
  const commitRef = parsed.hash
    ? ` ([\`${parsed.shortHash}\`](https://github.com/${repo}/commit/${parsed.hash}))`
    : ''
  return `- ${breakingPrefix}${scopePrefix}${parsed.description}${commitRef}`
}

/**
 * Pure Markdown renderer for release notes.
 */
export function renderReleaseNotes({
  tag,
  prevTag = null,
  commits = [],
  repo = DEFAULT_REPO,
  checksums = '',
}) {
  const normalizedTag = normalizeTag(tag)
  const normalizedPrevTag = prevTag ? normalizeTag(prevTag) : null
  const prerelease = isPrereleaseTag(normalizedTag)
  const parsedCommits = commits.map((c) => ('category' in c && c.category ? c : parseCommit(c)))
  const groups = groupCommits(parsedCommits)
  const breakingCommits = parsedCommits.filter((c) => c.breaking)

  const lines = []

  if (prerelease) {
    lines.push('> ⚠️ 这是一个预发布版本（Prerelease），建议先在测试环境验证后再用于生产。')
    lines.push('')
  }

  if (!normalizedPrevTag) {
    lines.push(
      prerelease
        ? `🎉 首个预发布版本 \`${normalizedTag}\`，包含 OpenList 轻量前端完整静态产物。`
        : `🎉 首个正式发布版本 \`${normalizedTag}\`，包含 OpenList 轻量前端完整静态产物。`,
    )
  } else {
    lines.push(`📦 本次发布 \`${normalizedTag}\` 包含自 \`${normalizedPrevTag}\` 以来的以下变更：`)
  }
  lines.push('')

  if (breakingCommits.length > 0) {
    lines.push('## ⚠️ 破坏性变更')
    lines.push('')
    for (const commit of breakingCommits) {
      lines.push(formatCommitLine(commit, repo))
    }
    lines.push('')
  }

  lines.push('## 更新内容')
  lines.push('')

  if (groups.length === 0) {
    lines.push('_本版本暂无新增代码提交。_')
    lines.push('')
  } else {
    for (const group of groups) {
      lines.push(`### ${group.title}`)
      lines.push('')
      for (const commit of group.commits) {
        lines.push(formatCommitLine(commit, repo))
      }
      lines.push('')
    }
  }

  if (normalizedPrevTag) {
    lines.push(
      `**完整变更记录**：[\`${normalizedPrevTag}...${normalizedTag}\`](https://github.com/${repo}/compare/${normalizedPrevTag}...${normalizedTag})`,
    )
  } else {
    lines.push(
      `**提交记录**：[\`${normalizedTag}\`](https://github.com/${repo}/commits/${normalizedTag})`,
    )
  }
  lines.push('')

  lines.push('## 快速部署（`dist_dir` 外部替换）')
  lines.push('')
  lines.push('使用部署脚本一键拉取并校验本版本前端产物（无需本地安装 Node.js 或从源码构建）：')
  lines.push('')
  lines.push('```bash')
  lines.push(
    `curl -fsSL https://raw.githubusercontent.com/${repo}/main/scripts/deploy.sh | bash -s -- --version ${normalizedTag} --dir /path/to/openlist-web-dist`,
  )
  lines.push('```')
  lines.push('')
  lines.push(
    '> 提示：如需自动备份并更新 OpenList 的 `data/config.json`，可追加 `--config /path/to/data/config.json`；国内网络环境可追加 `--mirror https://你的加速域名/`。',
  )
  lines.push('')

  lines.push('## 发布产物与校验')
  lines.push('')
  lines.push(
    '- `openlist-web-dist.tar.gz` — Linux / macOS / Docker 推荐产物包（归档根目录直接包含 `index.html`、`assets/`、`images/`、`static/`、`streamer/` 与 `VERSION`）',
  )
  lines.push('- `openlist-web-dist.zip` — Windows / 手动解压产物包（内容与 `.tar.gz` 一致）')
  lines.push('- `SHA256SUMS.txt` — 产物 SHA256 校验文件')
  lines.push('')
  lines.push('下载后可使用以下命令验证完整性：')
  lines.push('')
  lines.push('```bash')
  lines.push('sha256sum -c SHA256SUMS.txt --ignore-missing')
  lines.push('```')

  const trimmedChecksums = typeof checksums === 'string' ? checksums.trim() : ''
  if (trimmedChecksums) {
    lines.push('')
    lines.push('```text')
    lines.push(trimmedChecksums)
    lines.push('```')
  }

  lines.push('')
  return lines.join('\n')
}

/**
 * Generate release notes directly from a git repository.
 */
export function generateReleaseNotes({
  tag,
  prevTag,
  ref,
  repo = DEFAULT_REPO,
  cwd = process.cwd(),
  checksums = '',
}) {
  const normalizedTag = normalizeTag(tag)
  const targetRef = ref || (gitRefExists(normalizedTag, cwd) ? normalizedTag : 'HEAD')
  const resolvedPrevTag =
    prevTag !== undefined
      ? prevTag
        ? normalizeTag(prevTag)
        : null
      : findPreviousTag(targetRef, normalizedTag, cwd)

  const commits = readCommits({
    fromTag: resolvedPrevTag,
    toRef: targetRef,
    cwd,
  })

  const markdown = renderReleaseNotes({
    tag: normalizedTag,
    prevTag: resolvedPrevTag,
    commits,
    repo,
    checksums,
  })

  return {
    markdown,
    tag: normalizedTag,
    prevTag: resolvedPrevTag,
    prerelease: isPrereleaseTag(normalizedTag),
    commitCount: commits.length,
  }
}

export function parseCliArgs(argv) {
  const opts = {
    tag: undefined,
    prevTag: undefined,
    ref: undefined,
    repo: process.env.GITHUB_REPOSITORY || DEFAULT_REPO,
    cwd: process.cwd(),
    output: undefined,
    checksumsFile: undefined,
    help: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') {
      opts.help = true
      continue
    }

    const eqIdx = arg.indexOf('=')
    const flag = eqIdx >= 0 ? arg.slice(0, eqIdx) : arg
    const nextVal = () => {
      if (eqIdx >= 0) return arg.slice(eqIdx + 1)
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for option ${flag}`)
      }
      i += 1
      return argv[i]
    }

    switch (flag) {
      case '--tag':
        opts.tag = nextVal()
        break
      case '--prev-tag':
        opts.prevTag = nextVal()
        break
      case '--ref':
        opts.ref = nextVal()
        break
      case '--repo':
        opts.repo = nextVal()
        break
      case '--cwd':
        opts.cwd = resolve(nextVal())
        break
      case '-o':
      case '--output':
        opts.output = resolve(nextVal())
        break
      case '--checksums':
        opts.checksumsFile = resolve(nextVal())
        break
      default:
        throw new Error(`Unknown argument: ${arg}`)
    }
  }

  return opts
}

function usage() {
  return [
    'Usage: node scripts/release-notes.mjs --tag <vX.Y.Z> [options]',
    '',
    'Options:',
    '  --tag <tag>           Target release tag (e.g. v0.1.0, v0.2.0-beta.1)',
    '  --prev-tag <tag>      Previous release tag (auto-detected if omitted; pass "" for initial release)',
    '  --ref <git-ref>       End git ref for commit range (defaults to <tag> if it exists, else HEAD)',
    `  --repo <owner/repo>   GitHub repository (default: ${DEFAULT_REPO})`,
    '  --cwd <dir>           Git repository directory (default: current directory)',
    '  --checksums <file>    Optional SHA256SUMS.txt path to embed in release notes',
    '  -o, --output <file>   Write Markdown output to file instead of stdout',
    '  -h, --help            Show this help message',
  ].join('\n')
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseCliArgs(argv)
  if (opts.help) {
    process.stdout.write(`${usage()}\n`)
    return 0
  }

  const tag =
    opts.tag ??
    (process.env.GITHUB_REF_NAME && /^v\d/.test(process.env.GITHUB_REF_NAME)
      ? process.env.GITHUB_REF_NAME
      : undefined)

  if (!tag) {
    throw new Error('Missing required option --tag <vX.Y.Z>')
  }

  const checksums = opts.checksumsFile ? readFileSync(opts.checksumsFile, 'utf8') : ''
  const result = generateReleaseNotes({
    tag,
    prevTag: opts.prevTag,
    ref: opts.ref,
    repo: opts.repo,
    cwd: opts.cwd,
    checksums,
  })

  if (opts.output) {
    mkdirSync(dirname(opts.output), { recursive: true })
    writeFileSync(opts.output, result.markdown, 'utf8')
  } else {
    process.stdout.write(result.markdown)
  }
  return 0
}

const isDirectRun =
  Boolean(process.argv[1]) && pathToFileURL(resolve(process.argv[1])).href === import.meta.url

if (isDirectRun) {
  try {
    process.exitCode = main()
  } catch (err) {
    console.error(`release-notes: ${err instanceof Error ? err.message : String(err)}`)
    console.error(`\n${usage()}`)
    process.exitCode = 1
  }
}

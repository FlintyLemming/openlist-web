// @vitest-environment node
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const SCRIPT_PATH = resolve('scripts/deploy.sh')

interface RunResult {
  code: number | null
  stdout: string
  stderr: string
}

function runCommand(
  cmd: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; stdin?: string } = {},
): Promise<RunResult> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })
    child.on('error', reject)
    child.on('close', (code) => {
      resolvePromise({ code, stdout, stderr })
    })
    if (options.stdin !== undefined) {
      child.stdin.write(options.stdin)
    }
    child.stdin.end()
  })
}

function runDeploy(
  args: string[],
  options: { cwd?: string; env?: Record<string, string | undefined>; piped?: boolean } = {},
): Promise<RunResult> {
  const env: NodeJS.ProcessEnv = { ...process.env }
  // Avoid leaking host GITHUB_PROXY into tests unless explicitly provided
  delete env.GITHUB_PROXY
  if (options.env) {
    for (const [k, v] of Object.entries(options.env)) {
      if (v === undefined) delete env[k]
      else env[k] = v
    }
  }
  if (options.piped) {
    const scriptContent = readFileSync(SCRIPT_PATH, 'utf8')
    return runCommand('bash', ['-s', '--', ...args], {
      cwd: options.cwd,
      env,
      stdin: scriptContent,
    })
  }
  return runCommand(SCRIPT_PATH, args, { cwd: options.cwd, env })
}

async function createTarGzFixture(workDir: string, name: string, files: Record<string, string>): Promise<{ archive: Buffer; sha256: string }> {
  const stageDir = join(workDir, `stage-${name}`)
  const archivePath = join(workDir, `${name}.tar.gz`)
  mkdirSync(stageDir, { recursive: true })
  for (const [relPath, content] of Object.entries(files)) {
    const full = join(stageDir, relPath)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
  const tarRes = await runCommand('tar', ['-czf', archivePath, '-C', stageDir, '.'])
  if (tarRes.code !== 0) {
    throw new Error(`tar failed: ${tarRes.stderr}`)
  }
  const archive = readFileSync(archivePath)
  const sha256 = createHash('sha256').update(archive).digest('hex')
  return { archive, sha256 }
}

describe('scripts/deploy.sh', () => {
  let rootTmp: string
  let server: Server
  let baseOrigin: string

  beforeAll(async () => {
    rootTmp = mkdtempSync(join(tmpdir(), 'openlist-web-deploy-test-'))

    const v1 = await createTarGzFixture(rootTmp, 'v0.1.0', {
      'index.html': '<!doctype html><html><body>v0.1.0</body></html>\n',
      'assets/app.js': 'console.log("v0.1.0");\n',
      'assets/stale-v1.js': 'console.log("stale");\n',
      'images/.keep': '',
      'static/.keep': '',
      'streamer/.keep': '',
      VERSION: 'v0.1.0\n',
    })

    const v2 = await createTarGzFixture(rootTmp, 'v0.2.0', {
      'index.html': '<!doctype html><html><body>v0.2.0</body></html>\n',
      'assets/app.js': 'console.log("v0.2.0");\n',
      'assets/new-v2.js': 'console.log("new");\n',
      'images/.keep': '',
      'static/.keep': '',
      'streamer/.keep': '',
      VERSION: 'v0.2.0\n',
    })

    const invalid = await createTarGzFixture(rootTmp, 'invalid', {
      'README.txt': 'missing index.html and assets\n',
    })

    const routes = new Map<string, Buffer>([
      ['/v1/openlist-web-dist.tar.gz', v1.archive],
      [
        '/v1/SHA256SUMS.txt',
        Buffer.from(
          `${'a'.repeat(64)}  openlist-web-dist.zip\n${v1.sha256}  openlist-web-dist.tar.gz\n`,
          'utf8',
        ),
      ],
      ['/v2/openlist-web-dist.tar.gz', v2.archive],
      [
        '/v2/SHA256SUMS.txt',
        Buffer.from(
          `${v2.sha256}  openlist-web-dist.tar.gz\n${'b'.repeat(64)}  openlist-web-dist.zip\n`,
          'utf8',
        ),
      ],
      ['/bad-checksum/openlist-web-dist.tar.gz', v1.archive],
      ['/bad-checksum/SHA256SUMS.txt', Buffer.from(`${'0'.repeat(64)}  openlist-web-dist.tar.gz\n`, 'utf8')],
      ['/invalid-archive/openlist-web-dist.tar.gz', invalid.archive],
      ['/invalid-archive/SHA256SUMS.txt', Buffer.from(`${invalid.sha256}  openlist-web-dist.tar.gz\n`, 'utf8')],
    ])

    server = createServer((req, res) => {
      const payload = req.url ? routes.get(req.url) : undefined
      if (!payload) {
        res.statusCode = 404
        res.end('Not found')
        return
      }
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/octet-stream')
      res.end(payload)
    })

    await new Promise<void>((resolveListen) => {
      server.listen(0, '127.0.0.1', () => resolveListen())
    })
    const addr = server.address()
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind local test HTTP server')
    }
    baseOrigin = `http://127.0.0.1:${addr.port}`
  })

  afterAll(async () => {
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose())
    })
    rmSync(rootTmp, { recursive: true, force: true })
  })

  it('passes bash -n syntax check', async () => {
    const res = await runCommand('bash', ['-n', SCRIPT_PATH])
    expect(res.code).toBe(0)
    expect(res.stderr).toBe('')
  })

  it('prints usage for --help and resolves URLs accurately in --dry-run', async () => {
    const help = await runDeploy(['--help'])
    expect(help.code).toBe(0)
    expect(help.stdout).toContain('--dir')
    expect(help.stdout).toContain('--version')
    expect(help.stdout).toContain('--config')
    expect(help.stdout).toContain('--dist-dir-value')
    expect(help.stdout).toContain('--mirror')
    expect(help.stdout).toContain('--revert')
    expect(help.stdout).toContain('--dry-run')

    const dryTarget = join(rootTmp, 'dry-run-dir')

    // Version normalization: 0.1.0 -> v0.1.0 and --mirror trailing slash handling
    const dryMirror = await runDeploy([
      '--dry-run',
      '--version',
      '0.1.0',
      '--mirror',
      'https://gh-proxy.com/',
      '--dir',
      dryTarget,
    ])
    expect(dryMirror.code).toBe(0)
    expect(dryMirror.stdout).toContain(
      'https://gh-proxy.com/https://github.com/FlintyLemming/openlist-web/releases/download/v0.1.0/openlist-web-dist.tar.gz',
    )
    expect(dryMirror.stdout).toContain(
      'https://gh-proxy.com/https://github.com/FlintyLemming/openlist-web/releases/download/v0.1.0/SHA256SUMS.txt',
    )
    expect(dryMirror.stdout).toContain(dryTarget)
    expect(existsSync(dryTarget)).toBe(false)

    // Mirror without trailing slash + GITHUB_PROXY env fallback + latest default
    const dryProxy = await runDeploy(['--dry-run', '--dir', dryTarget], {
      env: { GITHUB_PROXY: 'https://gh-proxy.com' },
    })
    expect(dryProxy.code).toBe(0)
    expect(dryProxy.stdout).toContain(
      'https://gh-proxy.com/https://github.com/FlintyLemming/openlist-web/releases/latest/download/openlist-web-dist.tar.gz',
    )
    expect(existsSync(dryTarget)).toBe(false)
  })

  it('performs a fresh install via --base-url and --dir, extracting all files and printing version', async () => {
    const targetDir = join(rootTmp, 'fresh-install')
    const res = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', targetDir])

    expect(res.code).toBe(0)
    expect(res.stdout).toContain('v0.1.0')
    expect(res.stdout).toContain(`"dist_dir": "${targetDir}"`)
    expect(readFileSync(join(targetDir, 'index.html'), 'utf8')).toContain('v0.1.0')
    expect(readFileSync(join(targetDir, 'assets/app.js'), 'utf8')).toContain('v0.1.0')
    expect(existsSync(join(targetDir, 'images/.keep'))).toBe(true)
    expect(existsSync(join(targetDir, 'static/.keep'))).toBe(true)
    expect(existsSync(join(targetDir, 'streamer/.keep'))).toBe(true)
    expect(readFileSync(join(targetDir, 'VERSION'), 'utf8').trim()).toBe('v0.1.0')
    expect(statSync(targetDir).mode & 0o005).toBe(0o005)
    expect(statSync(join(targetDir, 'index.html')).mode & 0o004).toBe(0o004)
  })

  it('works identically when piped through bash -s -- (curl | bash mode)', async () => {
    const targetDir = join(rootTmp, 'piped-install')
    const res = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', targetDir], { piped: true })

    expect(res.code).toBe(0)
    expect(res.stdout).toContain('v0.1.0')
    expect(existsSync(join(targetDir, 'index.html'))).toBe(true)
    expect(existsSync(join(targetDir, 'assets/app.js'))).toBe(true)
  })

  it('upgrades over an existing dist dir and cleanly removes stale files from previous version', async () => {
    const targetDir = join(rootTmp, 'upgrade-dir')

    const first = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', targetDir])
    expect(first.code).toBe(0)
    expect(existsSync(join(targetDir, 'assets/stale-v1.js'))).toBe(true)

    const second = await runDeploy(['--base-url', `${baseOrigin}/v2`, '--dir', targetDir])
    expect(second.code).toBe(0)
    expect(second.stdout).toContain('v0.2.0')
    expect(readFileSync(join(targetDir, 'index.html'), 'utf8')).toContain('v0.2.0')
    expect(existsSync(join(targetDir, 'assets/new-v2.js'))).toBe(true)
    expect(existsSync(join(targetDir, 'assets/stale-v1.js'))).toBe(false)
    expect(readFileSync(join(targetDir, 'VERSION'), 'utf8').trim()).toBe('v0.2.0')
  })

  it('fails on bad SHA256 checksum and leaves existing target directory untouched', async () => {
    const targetDir = join(rootTmp, 'checksum-guard')

    const initial = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', targetDir])
    expect(initial.code).toBe(0)

    const bad = await runDeploy(['--base-url', `${baseOrigin}/bad-checksum`, '--dir', targetDir])
    expect(bad.code).not.toBe(0)
    expect(bad.stderr).toMatch(/SHA256|checksum/i)
    expect(readFileSync(join(targetDir, 'VERSION'), 'utf8').trim()).toBe('v0.1.0')
    expect(existsSync(join(targetDir, 'assets/stale-v1.js'))).toBe(true)
  })

  it('bypasses checksum verification when --no-verify is explicitly requested', async () => {
    const targetDir = join(rootTmp, 'no-verify-dir')

    const res = await runDeploy(['--base-url', `${baseOrigin}/bad-checksum`, '--dir', targetDir, '--no-verify'])
    expect(res.code).toBe(0)
    expect(readFileSync(join(targetDir, 'VERSION'), 'utf8').trim()).toBe('v0.1.0')
    expect(existsSync(join(targetDir, 'index.html'))).toBe(true)
  })

  it('rejects an invalid archive missing index.html or assets/ without touching target', async () => {
    const targetDir = join(rootTmp, 'invalid-archive-target')

    const res = await runDeploy(['--base-url', `${baseOrigin}/invalid-archive`, '--dir', targetDir])
    expect(res.code).not.toBe(0)
    expect(res.stderr).toMatch(/index\.html|assets/i)
    expect(existsSync(targetDir)).toBe(false)
  })

  it('refuses non-empty unrelated directory without --force and allows replacement with --force', async () => {
    const targetDir = join(rootTmp, 'unrelated-dir')
    mkdirSync(targetDir, { recursive: true })
    writeFileSync(join(targetDir, 'important.txt'), 'keep me\n', 'utf8')

    const refused = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', targetDir])
    expect(refused.code).not.toBe(0)
    expect(refused.stderr).toContain('--force')
    expect(readFileSync(join(targetDir, 'important.txt'), 'utf8')).toBe('keep me\n')

    const forced = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', targetDir, '--force'])
    expect(forced.code).toBe(0)
    expect(existsSync(join(targetDir, 'important.txt'))).toBe(false)
    expect(existsSync(join(targetDir, 'index.html'))).toBe(true)
  })

  it('always refuses dangerous target paths (/, empty, $HOME) even with --force', async () => {
    const rootRes = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', '/', '--force'])
    expect(rootRes.code).not.toBe(0)
    expect(rootRes.stderr).toMatch(/dangerous/i)

    const emptyRes = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', '', '--force'])
    expect(emptyRes.code).not.toBe(0)

    const fakeHome = join(rootTmp, 'fake-home')
    mkdirSync(fakeHome, { recursive: true })
    const homeRes = await runDeploy(['--base-url', `${baseOrigin}/v1`, '--dir', fakeHome, '--force'], {
      env: { HOME: fakeHome },
    })
    expect(homeRes.code).not.toBe(0)
    expect(homeRes.stderr).toMatch(/dangerous/i)
  })

  it('updates config.json with backup, honors --dist-dir-value, and resets via --revert', async () => {
    const configDir = join(rootTmp, 'config-test')
    const targetDir = join(configDir, 'dist')
    const configFile = join(configDir, 'config.json')
    mkdirSync(configDir, { recursive: true })

    const originalConfig = {
      force: false,
      site_url: 'https://example.com',
      dist_dir: '',
      scheme: { http_port: 5244 },
    }
    writeFileSync(configFile, `${JSON.stringify(originalConfig, null, 2)}\n`, 'utf8')

    // 1. Deploy with --config (writes resolved targetDir)
    const deployRes = await runDeploy([
      '--base-url',
      `${baseOrigin}/v1`,
      '--dir',
      targetDir,
      '--config',
      configFile,
    ])
    expect(deployRes.code).toBe(0)

    const updated1 = JSON.parse(readFileSync(configFile, 'utf8')) as Record<string, unknown>
    expect(updated1.dist_dir).toBe(targetDir)
    expect(updated1.site_url).toBe('https://example.com')
    expect(updated1.scheme).toEqual({ http_port: 5244 })

    const backupsAfter1 = readdirSync(configDir).filter((f) => f.startsWith('config.json.bak.'))
    expect(backupsAfter1.length).toBe(1)
    expect(JSON.parse(readFileSync(join(configDir, backupsAfter1[0]!), 'utf8'))).toEqual(originalConfig)

    // 2. Deploy with --config and --dist-dir-value (Docker container path override)
    const dockerPath = '/opt/openlist/custom-dist'
    const dockerRes = await runDeploy([
      '--base-url',
      `${baseOrigin}/v2`,
      '--dir',
      targetDir,
      '--config',
      configFile,
      '--dist-dir-value',
      dockerPath,
    ])
    expect(dockerRes.code).toBe(0)

    const updated2 = JSON.parse(readFileSync(configFile, 'utf8')) as Record<string, unknown>
    expect(updated2.dist_dir).toBe(dockerPath)
    expect(updated2.site_url).toBe('https://example.com')

    // 3. --revert without --config fails clearly
    const badRevert = await runDeploy(['--revert'])
    expect(badRevert.code).not.toBe(0)
    expect(badRevert.stderr).toContain('--config')

    // 4. --revert with --config resets dist_dir to "" and creates another backup
    const revertRes = await runDeploy(['--revert', '--config', configFile])
    expect(revertRes.code).toBe(0)

    const reverted = JSON.parse(readFileSync(configFile, 'utf8')) as Record<string, unknown>
    expect(reverted.dist_dir).toBe('')
    expect(reverted.site_url).toBe('https://example.com')
    expect(reverted.scheme).toEqual({ http_port: 5244 })

    const backupsAfterRevert = readdirSync(configDir).filter((f) => f.startsWith('config.json.bak.'))
    expect(backupsAfterRevert.length).toBeGreaterThanOrEqual(2)
  })

  it('rejects invalid JSON config file cleanly without modifying it', async () => {
    const badCfg = join(rootTmp, 'bad-config.json')
    writeFileSync(badCfg, '{ not valid json', 'utf8')

    const res = await runDeploy([
      '--base-url',
      `${baseOrigin}/v1`,
      '--dir',
      join(rootTmp, 'bad-cfg-dist'),
      '--config',
      badCfg,
    ])
    expect(res.code).not.toBe(0)
    expect(res.stderr).toMatch(/JSON/i)
    expect(readFileSync(badCfg, 'utf8')).toBe('{ not valid json')
  })
})

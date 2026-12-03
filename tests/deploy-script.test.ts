// @vitest-environment node
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const SCRIPT_PATH = resolve('scripts/deploy.sh')
const US = '\x1f'

// Stand-ins for docker/podman and systemctl. They answer from files in $STUB_DIR and log
// every call to $STUB_DIR/calls.log, so tests never touch the host's containers or services.
const CONTAINER_STUB = String.raw`#!/usr/bin/env bash
case "$0" in *podman) name=podman ;; *) name=docker ;; esac
printf '%s %s\n' "$name" "$*" >> "$STUB_DIR/calls.log"
case "$1" in
  ps)
    if [ -f "$STUB_DIR/$name-ps-error" ]; then cat "$STUB_DIR/$name-ps-error" >&2; exit 1; fi
    cat "$STUB_DIR/$name-ps" 2>/dev/null
    ;;
  inspect)
    case "$3" in
      *Mounts*) cat "$STUB_DIR/$name-mounts" 2>/dev/null ;;
      *) cat "$STUB_DIR/$name-state" 2>/dev/null || echo 'true|false|0' ;;
    esac
    ;;
esac
exit 0
`

const SYSTEMCTL_STUB = String.raw`#!/usr/bin/env bash
printf 'systemctl %s\n' "$*" >> "$STUB_DIR/calls.log"
case "$1" in
  show)
    case "$*" in
      *'*.service'*) cat "$STUB_DIR/systemctl-show" 2>/dev/null ;;
      *NRestarts*) echo 0 ;;
      *LoadState*) echo loaded ;;
    esac
    ;;
  is-active) exit "$(cat "$STUB_DIR/systemctl-active-rc" 2>/dev/null || echo 0)" ;;
esac
exit 0
`

// Shaped like the config.json OpenList writes on first start.
const BASE_CONFIG = {
  force: false,
  site_url: '',
  cdn: '',
  jwt_secret: 'test-secret',
  token_expires_in: 48,
  database: { type: 'sqlite3', db_file: 'data/data.db', table_prefix: 'x_' },
  scheme: { address: '0.0.0.0', http_port: 5244, https_port: -1 },
  temp_dir: 'data/temp',
  dist_dir: '',
  log: { enable: true, name: 'data/log/log.log' },
  last_launched_version: 'v4.2.7',
}

interface RunResult {
  code: number | null
  stdout: string
  stderr: string
}

interface TestCase {
  /** Physical path of this test's own temp directory. */
  root: string
  /** STUB_DIR for the docker/podman/systemctl stand-ins. */
  stub: string
}

interface RunOptions {
  /** Answers for the prompts, one per line (fed through OPENLIST_WEB_TTY). */
  tty?: string
  /** Run as `bash -s -- args` with the script on stdin, like `curl ... | bash`. */
  piped?: boolean
  /** Replace PATH entirely (the stub directory is still put first). */
  path?: string
  env?: Record<string, string>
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
      // New session without a controlling terminal, so /dev/tty is never the developer's.
      detached: true,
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

async function createTarGzFixture(
  workDir: string,
  name: string,
  files: Record<string, string>,
): Promise<{ archive: Buffer; sha256: string }> {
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

function findExecutable(name: string): string | undefined {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    const candidate = join(dir, name)
    if (dir && existsSync(candidate)) return candidate
  }
  return undefined
}

function systemdUnit(id: string, unit: { bin: string; args?: string; wd?: string }): string {
  const argv = `${unit.bin} ${unit.args ?? 'server'}`
  return [
    `ExecStart={ path=${unit.bin} ; argv[]=${argv} ; ignore_errors=no ; start_time=[n/a] ; stop_time=[n/a] ; pid=0 ; code=(null) ; status=0/0 }`,
    `WorkingDirectory=${unit.wd ?? ''}`,
    `Id=${id}`,
    '',
  ].join('\n')
}

function containerMount(
  container: { id: string; name: string; image: string; running?: boolean },
  source: string,
  destination: string,
): string {
  return [container.id, `/${container.name}`, String(container.running ?? true), container.image, source, destination].join(US)
}

function writeConfig(dataDir: string, overrides: Record<string, unknown> = {}): string {
  mkdirSync(dataDir, { recursive: true })
  const file = join(dataDir, 'config.json')
  writeFileSync(file, JSON.stringify({ ...BASE_CONFIG, ...overrides }, null, 2), 'utf8')
  return file
}

function readConfig(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
}

function stubFile(tc: TestCase, name: string, content: string): void {
  writeFileSync(join(tc.stub, name), content, 'utf8')
}

function calls(tc: TestCase): string[] {
  const log = join(tc.stub, 'calls.log')
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []
}

function restartCalls(tc: TestCase): string[] {
  return calls(tc).filter((line) => / restart /.test(` ${line} `))
}

function backups(dataDir: string): string[] {
  return readdirSync(dataDir).filter((f) => f.startsWith('config.json.bak.'))
}

describe('scripts/deploy.sh', () => {
  let rootTmp: string
  let stubBin: string
  let server: Server
  let baseOrigin: string

  function newCase(): TestCase {
    const root = realpathSync(mkdtempSync(join(rootTmp, 'case-')))
    const stub = join(root, '.stub')
    mkdirSync(stub)
    return { root, stub }
  }

  function runDeploy(args: string[], tc: TestCase, options: RunOptions = {}): Promise<RunResult> {
    const env: NodeJS.ProcessEnv = { ...process.env }
    delete env.GITHUB_PROXY
    delete env.OPENLIST_WEB_TTY
    env.PATH = `${stubBin}${delimiter}${options.path ?? process.env.PATH ?? ''}`
    env.STUB_DIR = tc.stub
    env.OPENLIST_WEB_HEALTH_WAIT = '0'
    if (options.tty !== undefined) {
      const ttyFile = join(tc.stub, 'tty')
      writeFileSync(ttyFile, options.tty, 'utf8')
      env.OPENLIST_WEB_TTY = ttyFile
    }
    Object.assign(env, options.env)
    if (options.piped) {
      return runCommand('bash', ['-s', '--', ...args], { cwd: tc.root, env, stdin: readFileSync(SCRIPT_PATH, 'utf8') })
    }
    return runCommand(SCRIPT_PATH, args, { cwd: tc.root, env })
  }

  /** A binary install at <root>/opt-openlist run by systemd as openlist.service. */
  function binaryInstall(tc: TestCase): { installDir: string; dataDir: string; config: string } {
    const installDir = join(tc.root, 'opt-openlist')
    const dataDir = join(installDir, 'data')
    const config = writeConfig(dataDir)
    stubFile(
      tc,
      'systemctl-show',
      [
        systemdUnit('docker.service', { bin: '/usr/bin/dockerd', args: '-H fd://' }),
        systemdUnit('openlist.service', { bin: join(installDir, 'openlist'), wd: installDir }),
        systemdUnit('cron.service', { bin: '/usr/sbin/cron', args: '-f' }),
      ].join('\n'),
    )
    return { installDir, dataDir, config }
  }

  /** Docker: host <root>/etc-openlist mounted at /opt/openlist/data in container "openlist". */
  function dockerInstall(tc: TestCase): { dataDir: string; config: string } {
    const dataDir = join(tc.root, 'etc-openlist')
    const config = writeConfig(dataDir)
    const openlist = { id: 'a1'.repeat(32), name: 'openlist', image: 'openlistteam/openlist:latest' }
    const backup = { id: 'b2'.repeat(32), name: 'backup', image: 'alpine:3' }
    stubFile(tc, 'docker-ps', `${openlist.id}\n${backup.id}\n`)
    stubFile(
      tc,
      'docker-mounts',
      [
        containerMount(openlist, dataDir, '/opt/openlist/data/'),
        containerMount(backup, tc.root, '/backup'),
        '',
      ].join('\n'),
    )
    return { dataDir, config }
  }

  beforeAll(async () => {
    rootTmp = mkdtempSync(join(tmpdir(), 'openlist-web-deploy-test-'))

    stubBin = join(rootTmp, 'stub-bin')
    mkdirSync(stubBin)
    for (const [name, content] of [
      ['docker', CONTAINER_STUB],
      ['podman', CONTAINER_STUB],
      ['systemctl', SYSTEMCTL_STUB],
    ] as const) {
      writeFileSync(join(stubBin, name), content, 'utf8')
      chmodSync(join(stubBin, name), 0o755)
    }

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
        Buffer.from(`${'a'.repeat(64)}  openlist-web-dist.zip\n${v1.sha256}  openlist-web-dist.tar.gz\n`, 'utf8'),
      ],
      ['/v2/openlist-web-dist.tar.gz', v2.archive],
      ['/v2/SHA256SUMS.txt', Buffer.from(`${v2.sha256}  openlist-web-dist.tar.gz\n`, 'utf8')],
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

  it('prints usage for --help and rejects unknown or positional arguments', async () => {
    const tc = newCase()
    const help = await runDeploy(['--help'], tc)
    expect(help.code).toBe(0)
    for (const flag of ['--dir', '--version', '--mirror', '--container', '--service', '--no-restart', '--revert', '--yes', '--dry-run']) {
      expect(help.stdout).toContain(flag)
    }

    // Options of the previous script version must fail loudly instead of doing something else.
    const old = await runDeploy(['--config', join(tc.root, 'config.json')], tc)
    expect(old.code).not.toBe(0)
    expect(old.stderr).toContain('--config')

    const positional = await runDeploy([tc.root], tc)
    expect(positional.code).not.toBe(0)
    expect(positional.stderr).toContain('--dir')
  })

  it('binary + systemd: installs into data/openlist-web, edits config.json in place and restarts the unit', async () => {
    const tc = newCase()
    const { installDir, dataDir, config } = binaryInstall(tc)
    const inodeBefore = statSync(config).ino

    const res = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('systemd 服务 openlist.service')
    expect(res.stdout).toContain('v0.1.0')

    const webDir = join(dataDir, 'openlist-web')
    expect(readFileSync(join(webDir, 'index.html'), 'utf8')).toContain('v0.1.0')
    expect(readFileSync(join(webDir, 'VERSION'), 'utf8').trim()).toBe('v0.1.0')
    for (const dir of ['assets', 'images', 'static', 'streamer']) {
      expect(existsSync(join(webDir, dir))).toBe(true)
    }
    expect(statSync(webDir).mode & 0o005).toBe(0o005)
    expect(statSync(join(webDir, 'index.html')).mode & 0o004).toBe(0o004)
    expect(readdirSync(dataDir).filter((f) => f.startsWith('.openlist-web'))).toEqual([])

    const updated = readConfig(config)
    expect(updated.dist_dir).toBe(webDir)
    expect({ ...updated, dist_dir: '' }).toEqual(BASE_CONFIG)
    expect(statSync(config).ino).toBe(inodeBefore)

    const saved = backups(dataDir)
    expect(saved).toHaveLength(1)
    expect(readConfig(join(dataDir, saved[0]!))).toEqual(BASE_CONFIG)

    expect(restartCalls(tc)).toEqual(['systemctl restart openlist.service'])
  })

  it('finds a systemd unit with another name through its --data argument', async () => {
    const tc = newCase()
    const dataDir = join(tc.root, 'srv-openlist')
    writeConfig(dataDir)
    stubFile(
      tc,
      'systemctl-show',
      [
        systemdUnit('openlist.service', { bin: '/usr/local/bin/openlist', args: `server --data ${join(tc.root, 'elsewhere')}` }),
        systemdUnit('my-drive.service', { bin: '/usr/local/bin/openlist', args: `server --data=${dataDir}/` }),
      ].join('\n'),
    )

    const res = await runDeploy(['--dir', dataDir, '--dry-run'], tc)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('systemd 服务 my-drive.service')
    expect(res.stdout).toContain('systemctl restart my-drive.service')
    expect(res.stdout).toContain(`"${join(dataDir, 'openlist-web')}"`)
  })

  it('Docker: writes the in-container path, ignores unrelated containers and restarts the OpenList container', async () => {
    const tc = newCase()
    const { dataDir, config } = dockerInstall(tc)

    const res = await runDeploy(['--dir', dataDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('Docker 容器 openlist（数据目录在容器内为 /opt/openlist/data）')

    expect(readFileSync(join(dataDir, 'openlist-web', 'index.html'), 'utf8')).toContain('v0.1.0')
    expect(readConfig(config).dist_dir).toBe('/opt/openlist/data/openlist-web')
    expect(restartCalls(tc)).toEqual([`docker restart ${'a1'.repeat(32)}`])
  })

  it('Docker: maps the data directory through the most specific mount', async () => {
    const tc = newCase()
    const dataDir = join(tc.root, 'data')
    writeConfig(dataDir)
    const git = { id: 'c3'.repeat(32), name: 'openlist-git', image: 'ghcr.io/openlistteam/openlist-git:latest' }
    stubFile(tc, 'docker-ps', `${git.id}\n`)

    stubFile(tc, 'docker-mounts', `${containerMount(git, tc.root, '/srv')}\n${containerMount(git, dataDir, '/opt/openlist/data')}\n`)
    const specific = await runDeploy(['--dir', dataDir, '--dry-run'], tc)
    expect(specific.code).toBe(0)
    expect(specific.stdout).toContain('"/opt/openlist/data/openlist-web"')

    stubFile(tc, 'docker-mounts', `${containerMount(git, `${tc.root}/`, '/srv')}\n`)
    const parent = await runDeploy(['--dir', dataDir, '--dry-run'], tc)
    expect(parent.code).toBe(0)
    expect(parent.stdout).toContain('"/srv/data/openlist-web"')
    expect(parent.stdout).toContain('docker restart openlist-git')
  })

  it('asks which container to use when several OpenList containers mount the directory', async () => {
    const tc = newCase()
    const dataDir = join(tc.root, 'shared-data')
    writeConfig(dataDir)
    const blue = { id: 'd4'.repeat(32), name: 'openlist-blue', image: 'openlistteam/openlist:latest' }
    const green = { id: 'e5'.repeat(32), name: 'openlist-green', image: 'openlistteam/openlist:beta' }
    stubFile(tc, 'docker-ps', `${blue.id}\n${green.id}\n`)
    stubFile(tc, 'docker-mounts', `${containerMount(blue, dataDir, '/opt/openlist/data')}\n${containerMount(green, dataDir, '/data')}\n`)

    const ambiguous = await runDeploy(['--dir', dataDir, '--dry-run'], tc)
    expect(ambiguous.code).not.toBe(0)
    expect(ambiguous.stderr).toContain('--container')

    const named = await runDeploy(['--dir', dataDir, '--dry-run', '--container', 'openlist-green'], tc)
    expect(named.code).toBe(0)
    expect(named.stdout).toContain('"/data/openlist-web"')
    expect(named.stdout).toContain('docker restart openlist-green')

    const picked = await runDeploy(['--dir', dataDir, '--dry-run'], tc, { tty: '2\n' })
    expect(picked.code).toBe(0)
    expect(picked.stderr).toContain('openlist-blue（镜像 openlistteam/openlist:latest，运行中）')
    expect(picked.stdout).toContain('docker restart openlist-green')

    const unknown = await runDeploy(['--dir', dataDir, '--dry-run', '--container', 'nope'], tc)
    expect(unknown.code).not.toBe(0)
    expect(unknown.stderr).toContain('nope')
  })

  it('--service restarts the given unit even when detection finds nothing', async () => {
    const tc = newCase()
    const installDir = join(tc.root, 'custom')
    const config = writeConfig(join(installDir, 'data'))

    const res = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/v1`, '--yes', '--service', 'drive.service'], tc)
    expect(res.code).toBe(0)
    expect(readConfig(config).dist_dir).toBe(join(installDir, 'data', 'openlist-web'))
    expect(restartCalls(tc)).toEqual(['systemctl restart drive.service'])
  })

  it('interactive: asks again after an invalid directory, then asks for confirmation', async () => {
    const tc = newCase()
    const { installDir, config } = binaryInstall(tc)

    const res = await runDeploy(['--base-url', `${baseOrigin}/v1`], tc, {
      tty: `${join(tc.root, 'missing')}\n"${installDir}/"\ny\n`,
    })
    expect(res.code).toBe(0)
    expect(res.stderr).toContain('OpenList 部署目录')
    expect(res.stderr).toContain(`目录不存在: ${join(tc.root, 'missing')}`)
    expect(res.stderr).toContain('是否继续？')
    expect(readConfig(config).dist_dir).toBe(join(installDir, 'data', 'openlist-web'))
    expect(restartCalls(tc)).toEqual(['systemctl restart openlist.service'])
  })

  it('interactive: offers the data directory of a running OpenList container as the default', async () => {
    const tc = newCase()
    const { dataDir, config } = dockerInstall(tc)

    const res = await runDeploy(['--base-url', `${baseOrigin}/v1`], tc, { tty: '\n\n' })
    expect(res.code).toBe(0)
    expect(res.stderr).toContain(`OpenList 部署目录 [${dataDir}]`)
    expect(readConfig(config).dist_dir).toBe('/opt/openlist/data/openlist-web')
  })

  it('interactive: answering no cancels without changing anything', async () => {
    const tc = newCase()
    const { installDir, dataDir, config } = binaryInstall(tc)
    const original = readFileSync(config, 'utf8')

    const res = await runDeploy(['--base-url', `${baseOrigin}/v1`], tc, { tty: `${installDir}\nn\n` })
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('已取消')
    expect(readFileSync(config, 'utf8')).toBe(original)
    expect(existsSync(join(dataDir, 'openlist-web'))).toBe(false)
    expect(restartCalls(tc)).toEqual([])
  })

  it('requires --dir when there is no terminal to ask on', async () => {
    const tc = newCase()
    const res = await runDeploy(['--base-url', `${baseOrigin}/v1`], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('--dir')
  })

  it('works when piped through bash -s -- (curl | bash mode)', async () => {
    const tc = newCase()
    const { installDir, dataDir } = binaryInstall(tc)

    const res = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc, { piped: true })
    expect(res.code).toBe(0)
    expect(existsSync(join(dataDir, 'openlist-web', 'index.html'))).toBe(true)
    expect(restartCalls(tc)).toEqual(['systemctl restart openlist.service'])
  })

  it('accepts the data directory itself or the path of config.json', async () => {
    const tc = newCase()
    const { dataDir } = binaryInstall(tc)

    for (const dir of [dataDir, join(dataDir, 'config.json')]) {
      const res = await runDeploy(['--dir', dir, '--dry-run'], tc)
      expect(res.code).toBe(0)
      expect(res.stdout).toContain(`OpenList 数据目录: ${dataDir}`)
      expect(res.stdout).toContain('systemctl restart openlist.service')
    }

    const missing = await runDeploy(['--dir', tc.root, '--dry-run'], tc)
    expect(missing.code).not.toBe(0)
    expect(missing.stderr).toContain('config.json')
  })

  it('dry run prints mirror and version URLs and changes nothing', async () => {
    const tc = newCase()
    const { installDir, dataDir, config } = binaryInstall(tc)
    const original = readFileSync(config, 'utf8')

    const pinned = await runDeploy(['--dir', installDir, '--dry-run', '--version', '0.1.0', '--mirror', 'https://gh-proxy.com/'], tc)
    expect(pinned.code).toBe(0)
    expect(pinned.stdout).toContain(
      'https://gh-proxy.com/https://github.com/FlintyLemming/openlist-web/releases/download/v0.1.0/openlist-web-dist.tar.gz',
    )

    const proxied = await runDeploy(['--dir', installDir, '--dry-run'], tc, { env: { GITHUB_PROXY: 'https://gh-proxy.com' } })
    expect(proxied.code).toBe(0)
    expect(proxied.stdout).toContain(
      'https://gh-proxy.com/https://github.com/FlintyLemming/openlist-web/releases/latest/download/openlist-web-dist.tar.gz',
    )

    expect(readFileSync(config, 'utf8')).toBe(original)
    expect(existsSync(join(dataDir, 'openlist-web'))).toBe(false)
    expect(backups(dataDir)).toEqual([])
    expect(restartCalls(tc)).toEqual([])
  })

  it('upgrades in place: replaces files, drops stale ones and keeps a single config backup', async () => {
    const tc = newCase()
    const { installDir, dataDir } = binaryInstall(tc)
    const webDir = join(dataDir, 'openlist-web')

    const first = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(first.code).toBe(0)
    expect(existsSync(join(webDir, 'assets/stale-v1.js'))).toBe(true)

    const second = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/v2`, '--yes'], tc)
    expect(second.code).toBe(0)
    expect(second.stdout).toContain('替换已安装的 v0.1.0')
    expect(readFileSync(join(webDir, 'VERSION'), 'utf8').trim()).toBe('v0.2.0')
    expect(existsSync(join(webDir, 'assets/new-v2.js'))).toBe(true)
    expect(existsSync(join(webDir, 'assets/stale-v1.js'))).toBe(false)
    expect(backups(dataDir)).toHaveLength(1)
    expect(restartCalls(tc)).toHaveLength(2)
  })

  it('leaves everything untouched when the checksum does not match or the archive is invalid', async () => {
    const tc = newCase()
    const { installDir, dataDir, config } = binaryInstall(tc)
    const original = readFileSync(config, 'utf8')

    const bad = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/bad-checksum`, '--yes'], tc)
    expect(bad.code).not.toBe(0)
    expect(bad.stderr).toMatch(/SHA256/)

    const invalid = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/invalid-archive`, '--yes'], tc)
    expect(invalid.code).not.toBe(0)
    expect(invalid.stderr).toMatch(/index\.html/)

    expect(readFileSync(config, 'utf8')).toBe(original)
    expect(readdirSync(dataDir).sort()).toEqual(['config.json'])
    expect(restartCalls(tc)).toEqual([])

    // --no-verify is the explicit escape hatch.
    const unverified = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/bad-checksum`, '--yes', '--no-verify'], tc)
    expect(unverified.code).toBe(0)
    expect(readConfig(config).dist_dir).toBe(join(dataDir, 'openlist-web'))
  })

  it('--revert empties dist_dir and restarts, and is a no-op when already reverted', async () => {
    const tc = newCase()
    const { dataDir, config } = dockerInstall(tc)

    const install = await runDeploy(['--dir', dataDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(install.code).toBe(0)

    const revert = await runDeploy(['--dir', dataDir, '--revert', '--yes'], tc)
    expect(revert.code).toBe(0)
    expect(readConfig(config).dist_dir).toBe('')
    expect(existsSync(join(dataDir, 'openlist-web', 'index.html'))).toBe(true)
    expect(revert.stdout).toContain('仍保留在')
    expect(restartCalls(tc)).toHaveLength(2)

    const again = await runDeploy(['--dir', dataDir, '--revert', '--yes'], tc)
    expect(again.code).toBe(0)
    expect(again.stdout).toContain('无需切换')
    expect(restartCalls(tc)).toHaveLength(2)
  })

  it('--no-restart and an undetected runtime leave the restart to the user', async () => {
    const tc = newCase()
    const { dataDir, config } = dockerInstall(tc)

    const noRestart = await runDeploy(['--dir', dataDir, '--base-url', `${baseOrigin}/v1`, '--yes', '--no-restart'], tc)
    expect(noRestart.code).toBe(0)
    expect(noRestart.stdout).toContain('请手动执行 docker restart openlist')
    expect(readConfig(config).dist_dir).toBe('/opt/openlist/data/openlist-web')
    expect(restartCalls(tc)).toEqual([])

    const plain = newCase()
    const plainData = join(plain.root, 'openlist', 'data')
    const plainConfig = writeConfig(plainData)
    const res = await runDeploy(['--dir', join(plain.root, 'openlist'), '--base-url', `${baseOrigin}/v1`, '--yes'], plain)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('未检测到')
    expect(res.stdout).toContain('请手动重启 OpenList')
    expect(readConfig(plainConfig).dist_dir).toBe(join(plainData, 'openlist-web'))
    expect(restartCalls(plain)).toEqual([])
  })

  it('refuses to guess when Docker is installed but not accessible', async () => {
    const tc = newCase()
    const dataDir = join(tc.root, 'openlist-data')
    const config = writeConfig(dataDir)
    const original = readFileSync(config, 'utf8')
    stubFile(
      tc,
      'docker-ps-error',
      'permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock\n',
    )

    const res = await runDeploy(['--dir', dataDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('sudo')
    expect(readFileSync(config, 'utf8')).toBe(original)
    expect(existsSync(join(dataDir, 'openlist-web'))).toBe(false)
  })

  it('reports an OpenList that does not stay up after the restart', async () => {
    const tc = newCase()
    const { dataDir } = dockerInstall(tc)
    stubFile(tc, 'docker-state', 'false|false|1\n')

    const container = await runDeploy(['--dir', dataDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(container.code).not.toBe(0)
    expect(container.stderr).toContain('docker logs --tail 50 openlist')
    expect(container.stdout).toContain('--revert')

    const service = newCase()
    const { installDir } = binaryInstall(service)
    stubFile(service, 'systemctl-active-rc', '3\n')
    const res = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/v1`, '--yes'], service)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('journalctl -u openlist.service')
  })

  it('edits config.json with awk when jq, python3 and node are all missing', async () => {
    const tc = newCase()
    const { installDir, config } = binaryInstall(tc)
    const minimalBin = join(tc.root, 'min-bin')
    mkdirSync(minimalBin)
    const tools = ['bash', 'awk', 'cat', 'chmod', 'chown', 'cp', 'curl', 'date', 'gzip', 'head', 'id', 'ls', 'mkdir', 'mktemp', 'mv', 'rm', 'sha256sum', 'sleep', 'stat', 'tar', 'tr']
    for (const tool of tools) {
      const found = findExecutable(tool)
      if (found) symlinkSync(found, join(minimalBin, tool))
    }

    const res = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc, { path: minimalBin })
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    const updated = readConfig(config)
    expect(updated.dist_dir).toBe(join(installDir, 'data', 'openlist-web'))
    expect({ ...updated, dist_dir: '' }).toEqual(BASE_CONFIG)
  })

  it('refuses to replace an existing openlist-web directory that holds something else', async () => {
    const tc = newCase()
    const { installDir, dataDir, config } = binaryInstall(tc)
    mkdirSync(join(dataDir, 'openlist-web'))
    writeFileSync(join(dataDir, 'openlist-web', 'notes.txt'), 'keep me\n')
    const original = readFileSync(config, 'utf8')

    const res = await runDeploy(['--dir', installDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('openlist-web')
    expect(readFileSync(join(dataDir, 'openlist-web', 'notes.txt'), 'utf8')).toBe('keep me\n')
    expect(readFileSync(config, 'utf8')).toBe(original)
  })

  it('rejects config.json that is not a JSON object without modifying it', async () => {
    const tc = newCase()
    const dataDir = join(tc.root, 'broken')
    mkdirSync(dataDir)
    writeFileSync(join(dataDir, 'config.json'), '{ not valid json', 'utf8')

    const res = await runDeploy(['--dir', dataDir, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toMatch(/JSON/)
    expect(readFileSync(join(dataDir, 'config.json'), 'utf8')).toBe('{ not valid json')
    expect(existsSync(join(dataDir, 'openlist-web'))).toBe(false)
  })
})

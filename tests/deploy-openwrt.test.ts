// @vitest-environment node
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
import { createTarGzFixture, findExecutable, runCommand, type RunResult } from './deploy-helpers'

const OPENWRT_SCRIPT = resolve('scripts/deploy-openwrt.sh')
const DEPLOY_SCRIPT = resolve('scripts/deploy.sh')
const HANDOFF_NOTICE = '检测到 OpenWrt 上用软件包安装的 OpenList'

// OpenWrt runs BusyBox ash; dash is the closest stand-in where busybox is missing.
const SHELLS: string[][] = [
  ...(findExecutable('busybox') ? [['busybox', 'sh']] : []),
  ...(findExecutable('dash') ? [['dash']] : []),
]
if (SHELLS.length === 0) SHELLS.push(['sh'])
const SHELL = SHELLS[0]!
const shellName = (shell: string[]) => shell.join(' ')

// Stand-in for uci, backed by "key=value" lines in $STUB_DIR/uci. Like uci, it resolves
// @openlist[-1] to the last openlist section.
const UCI_STUB = String.raw`#!/bin/sh
printf 'uci %s\n' "$*" >> "$STUB_DIR/calls.log"
store="$STUB_DIR/uci"
touch "$store"
if [ "$1" = "-q" ]; then shift; fi
last=$(sed -n 's/^openlist\.@openlist\[\([0-9][0-9]*\)\]=.*/\1/p' "$store" | sort -n | tail -n 1)
arg=$(printf '%s' "$2" | sed "s/@openlist\[-1\]/@openlist[$last]/")
case "$1" in
  get)
    exec awk -v k="$arg" 'index($0, k "=") == 1 { print substr($0, length(k) + 2); found = 1; exit } END { exit !found }' "$store"
    ;;
  set)
    awk -v kv="$arg" 'BEGIN { k = substr(kv, 1, index(kv, "=") - 1) } index($0, k "=") != 1 { print } END { print kv }' "$store" > "$store.new"
    mv "$store.new" "$store"
    ;;
  delete)
    awk -v k="$arg" 'index($0, k "=") == 1 { found = 1; next } { print } END { exit !found }' "$store" > "$store.new"
    rc=$?
    mv "$store.new" "$store"
    exit $rc
    ;;
  commit)
    if [ -f "$STUB_DIR/uci-commit-fails" ]; then exit 1; fi
    ;;
  *) exit 1 ;;
esac
`

// procd's view of the service: jsonfilter answers with the PID the fake init wrote.
const UBUS_STUB = String.raw`#!/bin/sh
printf 'ubus %s\n' "$*" >> "$STUB_DIR/calls.log"
echo '{}'
`
// With $STUB_DIR/pid-flaps every read sees a new PID, as after procd respawned a crash.
const JSONFILTER_STUB = String.raw`#!/bin/sh
cat >/dev/null
if [ -f "$STUB_DIR/pid-flaps" ] && [ -f "$STUB_DIR/openlist-pid" ]; then
  echo $(( $(cat "$STUB_DIR/openlist-pid") + 1 )) > "$STUB_DIR/openlist-pid"
fi
cat "$STUB_DIR/openlist-pid" 2>/dev/null
exit 0
`
// Stands in for curl in the hand-off: records the URL and "downloads" deploy-openwrt.sh.
const CURL_HANDOFF_STUB = String.raw`#!/bin/sh
out=""
url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o|--retry|--retry-delay|--max-time) [ "$1" = "-o" ] && out="$2"; shift 2 ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
printf '%s\n' "$url" >> "$STUB_DIR/fetched-urls"
cp "$OPENWRT_SCRIPT_COPY" "$out"
`
const LOGGER_STUB = String.raw`#!/bin/sh
printf 'logger %s\n' "$*" >> "$STUB_DIR/calls.log"
`

// Shared tail of the fake init scripts: the rc.common / functions.sh helpers they use,
// and "restart", which emulates procd starting OpenList with the generated config.json:
// it records the dist_dir written there and logs what OpenList would log, or a fatal
// error with $STUB_DIR/crash. (The real scripts run through /etc/rc.common, which the
// test host does not have.)
const INIT_TAIL = String.raw`
config_get() {
	if [ "$2" = "config" ]; then _key="openlist.config.$3"; else _key="openlist.@openlist[-1].$3"; fi
	_value="$(uci -q get "$_key")" || _value="$4"
	eval "$1=\$_value"
}
config_get_bool() { config_get "$@"; }
config_load() { :; }
json_add_object() { :; }
json_add_string() {
	case "$1" in dist_*) dist="$2" ;; esac
}

case "$1" in
	restart)
		printf 'init restart\n' >> "$STUB_DIR/calls.log"
		dist=""
		emulate_start
		printf '%s' "$dist" > "$STUB_DIR/config-dist"
		: > "$log_path"
		# The old process can still log while it shuts down.
		if [ -f "$STUB_DIR/old-fata" ]; then
			printf 'FATA HTTP server shutdown err: context deadline exceeded\n' >> "$log_path"
		fi
		if [ -f "$STUB_DIR/crash" ]; then
			printf 'FATA failed to read index.html\n' >> "$log_path"
			rm -f "$STUB_DIR/openlist-pid"
			exit 0
		fi
		if [ -n "$dist" ] && [ ! -f "$STUB_DIR/ignore-dist" ]; then
			printf 'INFO Using custom dist directory: %s\n' "$dist" >> "$log_path"
		fi
		printf 'INFO start HTTP server @ 0.0.0.0:5244\n' >> "$log_path"
		if [ -f "$STUB_DIR/bind-fail" ]; then
			printf 'ERRO failed to start http: listen tcp 0.0.0.0:5244: bind: address already in use\n' >> "$log_path"
		fi
		echo $(( $(cat "$STUB_DIR/openlist-pid" 2>/dev/null || echo 100) + 1 )) > "$STUB_DIR/openlist-pid"
		;;
esac
`

// OpenList-OpenWRT 4.2.10: the lines the deploy script looks for and patches, as shipped.
const OPENWRT_HEAD = String.raw`#!/bin/sh

START=99
USE_PROCD=1
PROG=/usr/bin/openlist

get_config() {
	config_get_bool enabled $1 enabled 1
	config_get port $1 port 5244
	config_get jwt_secret $1 jwt_secret ""
	config_get data_dir $1 data_dir "/etc/openlist"
	config_get temp_dir $1 temp_dir "/tmp/openlist"
	config_get log_path $1 log_path '/var/log/openlist.log'
}
`
const OPENWRT_START = String.raw`
start_service() {
	json_add_string "temp_dir" "$temp_dir"
	json_add_string "bleve_dir" "$data_dir/bleve"
	json_add_string "dist_dir" ""
}

emulate_start() {
	get_config cfg
	start_service
}
`
/** The init script as shipped by OpenList-OpenWRT 4.2.10. */
const STOCK_INIT = OPENWRT_HEAD + OPENWRT_START + INIT_TAIL
/** An init script that already reads dist_dir from UCI (upstream support, or the README's manual edit). */
const SUPPORTED_INIT =
  OPENWRT_HEAD.replace(
    'config_get data_dir $1 data_dir "/etc/openlist"',
    'config_get data_dir $1 data_dir "/etc/openlist"\n\tconfig_get dist_dir $1 dist_dir ""',
  ) +
  OPENWRT_START.replace('json_add_string "dist_dir" ""', 'json_add_string "dist_dir" "$dist_dir"') +
  INIT_TAIL
/** A half-done manual edit: the config_get line is there, the JSON line is not changed yet. */
const HALF_PATCHED_INIT =
  OPENWRT_HEAD.replace(
    'config_get data_dir $1 data_dir "/etc/openlist"',
    'config_get data_dir $1 data_dir "/etc/openlist"\n\tconfig_get dist_dir $1 dist_dir ""',
  ) +
  OPENWRT_START +
  INIT_TAIL
/** A layout the script does not know: dist_dir is never written. */
const UNKNOWN_INIT = OPENWRT_HEAD + OPENWRT_START.replace('\tjson_add_string "dist_dir" ""\n', '') + INIT_TAIL

// ImmortalWrt's openlist package: helpers that read the UCI section "config", and no
// dist_dir at all. @ROOT@ is replaced with the test case's directory.
const IMMORTALWRT_INIT =
  String.raw`#!/bin/sh

USE_PROCD=1
START=99

CONF="openlist"
PROG="/usr/bin/openlist"
CONF_DIR="@ROOT@/etc-openlist"
RUN_DIR="@ROOT@/run-openlist"

uci_json_add_string() {
	local value
	config_get value "config" "$2" $3
	json_add_string "$1" "$value"
}

start_service() {
	config_load "$CONF"
	uci_json_add_string "site_url" "site_url"
	json_add_string "temp_dir" "$RUN_DIR/temp"
	json_add_string "bleve_dir" "$CONF_DIR/bleve"
	json_add_object "log"
}

emulate_start() {
	rm -rf "$RUN_DIR"
	mkdir -p "$RUN_DIR/log"
	log_path="$RUN_DIR/log/openlist.log"
	start_service
}
` + INIT_TAIL

const MARK = '# openlist-web'
const GUARD_LINE =
  '[ -z "$dist_dir" ] || [ -f "$dist_dir/index.html" ] || { logger -t openlist "openlist-web: no index.html in $dist_dir, using the built-in frontend"; dist_dir=""; } # openlist-web'

const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>\n'
const LOGO_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const POLYFILL = '/* polyfill */\n'

interface TestCase {
  root: string
  stub: string
  init: string
  dataDir: string
  webDir: string
  logPath: string
}

interface CaseOptions {
  layout?: 'openwrt' | 'immortalwrt'
  /** Init script content (default: the stock script of the layout). */
  init?: string
  uci?: Record<string, string>
}

interface RunOptions {
  shell?: string[]
  tty?: string
  /** Run with the script on stdin, like `wget -qO- ... | sh`. */
  piped?: boolean
  /** Replace PATH entirely (the stub directory is still put first). */
  path?: string
  env?: Record<string, string>
}

function uciStore(tc: TestCase): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of readFileSync(join(tc.stub, 'uci'), 'utf8').split('\n')) {
    const i = line.indexOf('=')
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1)
  }
  return out
}

function calls(tc: TestCase): string[] {
  const log = join(tc.stub, 'calls.log')
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []
}

function restarts(tc: TestCase): number {
  return calls(tc).filter((line) => line === 'init restart').length
}

/** uci writes, without the reads the fake init script does. */
function uciWrites(tc: TestCase): string[] {
  return calls(tc).filter((line) => /^uci (-q )?(set|delete|commit) /.test(line))
}

describe('scripts/deploy-openwrt.sh', () => {
  let rootTmp: string
  let stubBin: string
  let busyboxBin: string | undefined
  let server: Server
  let baseOrigin: string
  let port: number

  function newCase(options: CaseOptions = {}): TestCase {
    const layout = options.layout ?? 'openwrt'
    const root = realpathSync(mkdtempSync(join(rootTmp, 'case-')))
    const stub = join(root, '.stub')
    mkdirSync(stub)
    const initDir = join(root, 'init.d')
    mkdirSync(initDir)
    const init = join(initDir, 'openlist')
    const dataDir = join(root, 'etc-openlist')
    mkdirSync(dataDir)
    writeFileSync(join(dataDir, 'data.db'), 'sqlite', 'utf8')
    const stock = layout === 'immortalwrt' ? IMMORTALWRT_INIT.replaceAll('@ROOT@', root) : STOCK_INIT
    writeFileSync(init, options.init ?? stock, 'utf8')
    chmodSync(init, 0o755)

    let logPath: string
    let uci: Record<string, string>
    if (layout === 'immortalwrt') {
      logPath = join(root, 'run-openlist', 'log', 'openlist.log')
      uci = {
        'openlist.@openlist[0]': 'openlist',
        'openlist.config': 'openlist',
        'openlist.config.enabled': '1',
        'openlist.config.listen_http_port': String(port),
        'openlist.config.log_enable': '1',
      }
    } else {
      logPath = join(root, 'openlist.log')
      uci = {
        'openlist.@openlist[0]': 'openlist',
        'openlist.@openlist[0].enabled': '1',
        'openlist.@openlist[0].port': String(port),
        'openlist.@openlist[0].data_dir': dataDir,
        'openlist.@openlist[0].log': '1',
        'openlist.@openlist[0].log_path': logPath,
      }
    }
    Object.assign(uci, options.uci)
    writeFileSync(
      join(stub, 'uci'),
      Object.entries(uci)
        .map(([k, v]) => `${k}=${v}\n`)
        .join(''),
      'utf8',
    )
    writeFileSync(join(stub, 'openlist-pid'), '100\n', 'utf8')
    return { root, stub, init, dataDir, webDir: join(dataDir, 'openlist-web'), logPath }
  }

  function scriptEnv(tc: TestCase, options: RunOptions): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = { ...process.env }
    delete env.GITHUB_PROXY
    delete env.OPENLIST_WEB_TTY
    env.PATH = `${stubBin}${delimiter}${options.path ?? process.env.PATH ?? ''}`
    env.STUB_DIR = tc.stub
    env.OPENLIST_WEB_INIT_SCRIPT = tc.init
    env.OPENLIST_WEB_HEALTH_WAIT = '0'
    env.TMPDIR = tc.root
    if (options.tty !== undefined) {
      const ttyFile = join(tc.stub, 'tty')
      writeFileSync(ttyFile, options.tty, 'utf8')
      env.OPENLIST_WEB_TTY = ttyFile
    }
    Object.assign(env, options.env)
    return env
  }

  function runOpenwrt(args: string[], tc: TestCase, options: RunOptions = {}): Promise<RunResult> {
    const shell = options.shell ?? SHELL
    const env = scriptEnv(tc, options)
    if (options.piped) {
      return runCommand(shell[0]!, [...shell.slice(1), '-s', '--', ...args], {
        cwd: tc.root,
        env,
        stdin: readFileSync(OPENWRT_SCRIPT, 'utf8'),
      })
    }
    return runCommand(shell[0]!, [...shell.slice(1), OPENWRT_SCRIPT, ...args], { cwd: tc.root, env })
  }

  /** Runs the (possibly patched) init script directly, as procd would at boot. */
  function runInit(tc: TestCase): Promise<RunResult> {
    return runCommand(tc.init, ['restart'], { cwd: tc.root, env: scriptEnv(tc, {}) })
  }

  beforeAll(async () => {
    rootTmp = mkdtempSync(join(tmpdir(), 'openlist-web-openwrt-test-'))

    stubBin = join(rootTmp, 'stub-bin')
    mkdirSync(stubBin)
    for (const [name, content] of [
      ['uci', UCI_STUB],
      ['ubus', UBUS_STUB],
      ['jsonfilter', JSONFILTER_STUB],
      ['logger', LOGGER_STUB],
    ] as const) {
      writeFileSync(join(stubBin, name), content, 'utf8')
      chmodSync(join(stubBin, name), 0o755)
    }

    // A userland made only of BusyBox applets, like a stock OpenWrt image.
    const busybox = findExecutable('busybox')
    if (busybox) {
      const list = await runCommand(busybox, ['--list'])
      if (list.code === 0) {
        busyboxBin = join(rootTmp, 'busybox-bin')
        mkdirSync(busyboxBin)
        for (const applet of list.stdout.split('\n').filter(Boolean)) {
          symlinkSync(busybox, join(busyboxBin, applet))
        }
      }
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
      'images/.keep': '',
      'static/.keep': '',
      'streamer/.keep': '',
      VERSION: 'v0.2.0\n',
    })

    const html = Buffer.from('<!doctype html><html><body>index</body></html>\n', 'utf8')
    const routes = new Map<string, Buffer>([
      ['/v1/openlist-web-dist.tar.gz', v1.archive],
      ['/v1/SHA256SUMS.txt', Buffer.from(`${v1.sha256}  openlist-web-dist.tar.gz\n`, 'utf8')],
      ['/v2/openlist-web-dist.tar.gz', v2.archive],
      ['/v2/SHA256SUMS.txt', Buffer.from(`${v2.sha256} *openlist-web-dist.tar.gz\r\n`, 'utf8')],
      ['/bad-checksum/openlist-web-dist.tar.gz', v1.archive],
      ['/bad-checksum/SHA256SUMS.txt', Buffer.from(`${'0'.repeat(64)}  openlist-web-dist.tar.gz\n`, 'utf8')],
      // The built-in frontend of OpenList-OpenWRT, at the root of the (fake) OpenList.
      ['/assets/logo.svg', Buffer.from(LOGO_SVG, 'utf8')],
      ['/assets/logo.png', LOGO_PNG],
      ['/assets/polyfill.min.js', Buffer.from(POLYFILL, 'utf8')],
      // An OpenList under site_url /spa that answers every missing file with index.html.
      ['/spa/assets/logo.svg', html],
      ['/spa/assets/logo.png', html],
      ['/spa/assets/polyfill.min.js', html],
    ])

    server = createServer((req, res) => {
      // Served fresh so the hand-off tests run the script as it is on disk.
      const payload =
        req.url === '/raw/scripts/deploy-openwrt.sh'
          ? readFileSync(OPENWRT_SCRIPT)
          : req.url
            ? routes.get(req.url)
            : undefined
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
    port = addr.port
    baseOrigin = `http://127.0.0.1:${addr.port}`
  })

  afterAll(async () => {
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose())
    })
    rmSync(rootTmp, { recursive: true, force: true })
  })

  function expectDeployed(tc: TestCase, version: string, uciKey = 'openlist.@openlist[0].dist_dir'): void {
    expect(readFileSync(join(tc.webDir, 'index.html'), 'utf8')).toContain(version)
    expect(readFileSync(join(tc.webDir, 'VERSION'), 'utf8').trim()).toBe(version)
    for (const dir of ['assets', 'images', 'static', 'streamer']) {
      expect(existsSync(join(tc.webDir, dir))).toBe(true)
    }
    expect(readdirSync(tc.dataDir).filter((f) => f.startsWith('.openlist-web'))).toEqual([])
    expect(readdirSync(join(tc.init, '..')).filter((f) => f.startsWith('.'))).toEqual([])
    expect(uciStore(tc)[uciKey]).toBe(tc.webDir)
    // What the (patched) init script now writes into config.json on start.
    expect(readFileSync(join(tc.stub, 'config-dist'), 'utf8')).toBe(tc.webDir)
    // config.json belongs to the init script on OpenWrt; the deploy script leaves it alone.
    expect(existsSync(join(tc.dataDir, 'config.json'))).toBe(false)
  }

  function expectOpenwrtPatch(tc: TestCase): void {
    const init = readFileSync(tc.init, 'utf8')
    expect(init).toContain(`\tconfig_get data_dir $1 data_dir "/etc/openlist"\n\tconfig_get dist_dir $1 dist_dir "" ${MARK}\n`)
    expect(init).toContain(`\t${GUARD_LINE}\n\tjson_add_string "dist_dir" "$dist_dir" ${MARK}\n`)
    expect(init).not.toContain('json_add_string "dist_dir" ""')
    expect(statSync(tc.init).mode & 0o777).toBe(0o755)
  }

  for (const shell of SHELLS) {
    it(`passes ${shellName(shell)} -n syntax check`, async () => {
      const res = await runCommand(shell[0]!, [...shell.slice(1), '-n', OPENWRT_SCRIPT])
      expect(res.stderr).toBe('')
      expect(res.code).toBe(0)
    })

    it(`${shellName(shell)}: installs the files, adds a dist_dir UCI option to the init script and restarts`, async () => {
      const tc = newCase()
      const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc, { shell })
      expect(res.stderr).toBe('')
      expect(res.code).toBe(0)
      expect(res.stdout).toContain('OpenList-OpenWRT 软件包')
      expect(res.stdout).toContain(`日志确认正在使用 ${tc.webDir}`)
      expectDeployed(tc, 'v0.1.0')
      expectOpenwrtPatch(tc)
      const backup = join(tc.dataDir, 'openlist.init.orig')
      expect(readFileSync(backup, 'utf8')).toBe(STOCK_INIT)
      expect(statSync(backup).mode & 0o111).toBe(0)

      expect(uciWrites(tc)).toEqual([`uci set openlist.@openlist[-1].dist_dir=${tc.webDir}`, 'uci commit openlist'])
      expect(restarts(tc)).toBe(1)
    })
  }

  it('keeps every script small enough to pass to sh -c as one argument', () => {
    // Linux limits a single argument to 128 KiB: sh -c "$(wget -qO- ...)".
    for (const script of [OPENWRT_SCRIPT, DEPLOY_SCRIPT]) {
      expect(statSync(script).size).toBeLessThan(120 * 1024)
    }
  })

  it('prints usage for --help and rejects options that only make sense for deploy.sh', async () => {
    const tc = newCase()
    const help = await runOpenwrt(['--help'], tc)
    expect(help.code).toBe(0)
    for (const flag of ['--version', '--mirror', '--no-restart', '--revert', '--yes', '--dry-run', '--base-url', '--allow-cdn']) {
      expect(help.stdout).toContain(flag)
    }

    const container = await runOpenwrt(['--container', 'openlist'], tc)
    expect(container.code).not.toBe(0)
    expect(container.stderr).toContain('--container')
    expect(container.stderr).toContain('deploy.sh')

    const positional = await runOpenwrt([tc.root], tc)
    expect(positional.code).not.toBe(0)
    expect(calls(tc)).toEqual([])
  })

  it('works with the script on stdin (wget -qO- ... | sh)', async () => {
    const tc = newCase()
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc, { piped: true })
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expectDeployed(tc, 'v0.1.0')
  })

  it.skipIf(!findExecutable('busybox'))('runs on a userland made only of BusyBox applets', async () => {
    const tc = newCase()
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc, {
      shell: ['sh'],
      path: busyboxBin!,
    })
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expectDeployed(tc, 'v0.1.0')
    expectOpenwrtPatch(tc)
    expect(readFileSync(join(tc.webDir, 'assets', 'logo.svg'), 'utf8')).toBe(LOGO_SVG)
  })

  it('the patched init script falls back to the built-in frontend when the files are gone', async () => {
    const tc = newCase()
    expect((await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)).code).toBe(0)
    rmSync(tc.webDir, { recursive: true })

    const res = await runInit(tc)
    expect(res.code).toBe(0)
    expect(readFileSync(join(tc.stub, 'config-dist'), 'utf8')).toBe('')
    expect(calls(tc)).toContain(
      `logger -t openlist openlist-web: no index.html in ${tc.webDir}, using the built-in frontend`,
    )
  })

  it('carries over the assets the default settings of the package point at', async () => {
    const tc = newCase()
    expect((await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)).code).toBe(0)
    expect(readFileSync(join(tc.webDir, 'assets', 'logo.svg'), 'utf8')).toBe(LOGO_SVG)
    expect(readFileSync(join(tc.webDir, 'assets', 'logo.png'))).toEqual(LOGO_PNG)
    expect(readFileSync(join(tc.webDir, 'assets', 'polyfill.min.js'), 'utf8')).toBe(POLYFILL)

    // Now OpenList serves openlist-web, which answers every missing file with index.html:
    // the update keeps the files from the previous install.
    const store = readFileSync(join(tc.stub, 'uci'), 'utf8')
    writeFileSync(join(tc.stub, 'uci'), `${store}openlist.@openlist[0].site_url=http://router.lan/spa/\n`, 'utf8')
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v2`, '--yes'], tc)
    expect(res.code).toBe(0)
    expect(res.stdout).not.toContain('logo.svg')
    expect(readFileSync(join(tc.webDir, 'assets', 'logo.svg'), 'utf8')).toBe(LOGO_SVG)
    expect(readFileSync(join(tc.webDir, 'assets', 'polyfill.min.js'), 'utf8')).toBe(POLYFILL)
  })

  it('does not take index.html for a missing asset, and says how to fix the logo', async () => {
    const tc = newCase({ uci: { 'openlist.@openlist[0].site_url': '/spa' } })
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).toBe(0)
    for (const name of ['logo.svg', 'logo.png', 'polyfill.min.js']) {
      expect(existsSync(join(tc.webDir, 'assets', name))).toBe(false)
    }
    expect(res.stdout).toContain('https://res.oplist.org/logo/logo.svg')
  })

  it('updates in place on a second run without patching the init script again', async () => {
    const tc = newCase()
    expect((await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)).code).toBe(0)
    const patched = readFileSync(tc.init, 'utf8')

    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v2`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('替换已安装的 v0.1.0')
    expect(res.stdout).toContain('已经是')
    expectDeployed(tc, 'v0.2.0')
    expect(existsSync(join(tc.webDir, 'assets', 'stale-v1.js'))).toBe(false)
    expect(readFileSync(tc.init, 'utf8')).toBe(patched)
    // The backup still holds the init script as the package shipped it.
    expect(readFileSync(join(tc.dataDir, 'openlist.init.orig'), 'utf8')).toBe(STOCK_INIT)
    expect(restarts(tc)).toBe(2)
    // uci get also sees uncommitted changes, so the value is committed even when it matches.
    expect(uciWrites(tc).filter((line) => line === 'uci commit openlist')).toHaveLength(2)
  })

  it('leaves an init script alone when it already reads dist_dir from UCI', async () => {
    const tc = newCase({ init: SUPPORTED_INIT })
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(res.stdout).not.toContain('修改 ' + tc.init)
    expectDeployed(tc, 'v0.1.0')
    expect(readFileSync(tc.init, 'utf8')).toBe(SUPPORTED_INIT)
    expect(existsSync(join(tc.dataDir, 'openlist.init.orig'))).toBe(false)
  })

  it('finishes a half-done manual edit that quotes its arguments', async () => {
    const quoted = HALF_PATCHED_INIT.replace(
      'config_get dist_dir $1 dist_dir ""',
      'config_get dist_dir "$1" "dist_dir" ""',
    )
    const tc = newCase({ init: quoted })
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(readFileSync(tc.init, 'utf8')).toContain(`json_add_string "dist_dir" "$dist_dir" ${MARK}`)
    expectDeployed(tc, 'v0.1.0')
  })

  it('finishes a half-done manual edit without adding a second config_get', async () => {
    const tc = newCase({ init: HALF_PATCHED_INIT })
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    const init = readFileSync(tc.init, 'utf8')
    expect(init.match(/config_get dist_dir/g)).toHaveLength(1)
    expect(init).toContain(`json_add_string "dist_dir" "$dist_dir" ${MARK}`)
    expectDeployed(tc, 'v0.1.0')
  })

  it('patches again after an opkg upgrade replaced the init script, and says why', async () => {
    const tc = newCase()
    expect((await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)).code).toBe(0)
    writeFileSync(tc.init, STOCK_INIT, 'utf8') // what `opkg upgrade openlist` does

    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('本次会重新修改')
    expectOpenwrtPatch(tc)
    expectDeployed(tc, 'v0.1.0')
  })

  it('adopts the init script an apk upgrade left in openlist.apk-new', async () => {
    const tc = newCase()
    expect((await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)).code).toBe(0)
    const kept = readFileSync(tc.init, 'utf8')
    // apk keeps the changed init script and puts the packaged one next to it.
    const newer = STOCK_INIT.replace('START=99', 'START=98')
    writeFileSync(`${tc.init}.apk-new`, newer, 'utf8')
    chmodSync(`${tc.init}.apk-new`, 0o755)

    const plan = await runOpenwrt(['--dry-run'], tc)
    expect(plan.stdout).toContain(`${tc.init}.apk-new`)

    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(existsSync(`${tc.init}.apk-new`)).toBe(false)
    expect(readFileSync(tc.init, 'utf8')).toContain('START=98')
    expectOpenwrtPatch(tc)
    expect(readFileSync(join(tc.dataDir, 'openlist.init.orig'), 'utf8')).toBe(newer)
    // The file apk kept (it may hold the user's own changes) is saved too.
    expect(readFileSync(join(tc.dataDir, 'openlist.init.replaced'), 'utf8')).toBe(kept)
    expect(res.stdout).toContain(join(tc.dataDir, 'openlist.init.replaced'))
    expectDeployed(tc, 'v0.1.0')
  })

  it('adopts an openlist.apk-new that already reads dist_dir as it is', async () => {
    const tc = newCase()
    writeFileSync(`${tc.init}.apk-new`, SUPPORTED_INIT, 'utf8')
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(readFileSync(tc.init, 'utf8')).toBe(SUPPORTED_INIT)
    expect(statSync(tc.init).mode & 0o777).toBe(0o755)
    expect(existsSync(`${tc.init}.apk-new`)).toBe(false)
    expect(readFileSync(join(tc.dataDir, 'openlist.init.replaced'), 'utf8')).toBe(STOCK_INIT)
    expectDeployed(tc, 'v0.1.0')
  })

  it('stops before changing anything when it does not recognise the init script', async () => {
    const tc = newCase({ init: UNKNOWN_INIT })
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('无法识别')
    expect(res.stderr).toContain('config_get dist_dir $1 dist_dir ""')
    expect(existsSync(tc.webDir)).toBe(false)
    expect(readFileSync(tc.init, 'utf8')).toBe(UNKNOWN_INIT)
    expect(uciWrites(tc)).toEqual([])
    expect(restarts(tc)).toBe(0)
  })

  it('writes to the last openlist section, which is the one the init script uses', async () => {
    const tc = newCase({
      uci: {
        'openlist.@openlist[1]': 'openlist',
        'openlist.@openlist[1].enabled': '1',
        'openlist.@openlist[1].port': '1',
      },
    })
    // The last section wins in get_config, also for data_dir and log_path.
    const store = readFileSync(join(tc.stub, 'uci'), 'utf8')
    writeFileSync(
      join(tc.stub, 'uci'),
      `${store}openlist.@openlist[1].data_dir=${tc.dataDir}\nopenlist.@openlist[1].log_path=${tc.logPath}\n`,
      'utf8',
    )
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).toBe(0)
    expect(res.stderr).toContain('多个 openlist 配置段')
    expectDeployed(tc, 'v0.1.0', 'openlist.@openlist[1].dist_dir')
  })

  it('refuses to switch while UCI sets a CDN, unless told to', async () => {
    const tc = newCase({ uci: { 'openlist.@openlist[0].cdn': 'https://cdn.example/openlist' } })
    const dry = await runOpenwrt(['--dry-run'], tc)
    expect(dry.code).toBe(0)
    expect(dry.stderr).toContain('CDN')

    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('https://cdn.example/openlist')
    expect(res.stderr).toContain('uci delete openlist.@openlist[-1].cdn')
    expect(res.stderr).toContain('--allow-cdn')
    expect(existsSync(tc.webDir)).toBe(false)
    expect(readFileSync(tc.init, 'utf8')).toBe(STOCK_INIT)

    const forced = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes', '--allow-cdn'], tc)
    expect(forced.code).toBe(0)
    expectDeployed(tc, 'v0.1.0')
  })

  it('does not restart an OpenList that is not enabled in UCI', async () => {
    const tc = newCase({ uci: { 'openlist.@openlist[0].enabled': '0' } })
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('没有启用')
    expect(restarts(tc)).toBe(0)
    expect(uciStore(tc)['openlist.@openlist[0].dist_dir']).toBe(tc.webDir)
    expectOpenwrtPatch(tc)
  })

  it('--no-restart leaves the restart to the user, and warns when it replaces files in use', async () => {
    const tc = newCase()
    const first = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes', '--no-restart'], tc)
    expect(first.code).toBe(0)
    expect(first.stdout).toContain(`请执行 ${tc.init} restart`)
    expect(first.stderr).toBe('')
    expect(restarts(tc)).toBe(0)

    const update = await runOpenwrt(['--base-url', `${baseOrigin}/v2`, '--yes', '--no-restart'], tc)
    expect(update.code).toBe(0)
    expect(update.stderr).toContain('无法正常加载')
  })

  it('--revert deletes the UCI option and restarts, and is a no-op when it is not set', async () => {
    const tc = newCase()
    expect((await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)).code).toBe(0)

    const res = await runOpenwrt(['--revert', '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('已切回 OpenList 内置前端')
    expect(uciStore(tc)['openlist.@openlist[0].dist_dir']).toBeUndefined()
    expect(readFileSync(join(tc.stub, 'config-dist'), 'utf8')).toBe('')
    expect(existsSync(join(tc.webDir, 'index.html'))).toBe(true)
    expect(restarts(tc)).toBe(2)

    const again = await runOpenwrt(['--revert', '--yes'], tc)
    expect(again.code).toBe(0)
    expect(again.stdout).toContain('无需切换')
    expect(restarts(tc)).toBe(2)
  })

  it('reports an OpenList that does not come back up after the restart', async () => {
    const tc = newCase()
    writeFileSync(join(tc.stub, 'crash'), '', 'utf8')
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).toBe(1)
    expect(res.stderr).toContain('没有正常运行')
    expect(res.stdout).toContain('--revert')
  })

  it('reports an OpenList that restarted without picking up dist_dir', async () => {
    const tc = newCase()
    writeFileSync(join(tc.stub, 'ignore-dist'), '', 'utf8')
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).toBe(1)
    expect(res.stderr).toContain(`没有使用 ${tc.webDir}`)
  })

  it('reports an OpenList that procd keeps restarting (a new PID on every look)', async () => {
    const tc = newCase()
    writeFileSync(join(tc.stub, 'pid-flaps'), '', 'utf8')
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).toBe(1)
    expect(res.stderr).toContain('没有正常运行')
  })

  it('reports an OpenList whose listener failed although it logged the start', async () => {
    const tc = newCase()
    writeFileSync(join(tc.stub, 'bind-fail'), '', 'utf8')
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).toBe(1)
    expect(res.stderr).toContain('没有正常运行')
  })

  it('does not take a fatal error of the old process for a failed start', async () => {
    const tc = newCase()
    writeFileSync(join(tc.stub, 'old-fata'), '', 'utf8')
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.stderr).toBe('')
    expect(res.code).toBe(0)
    expect(res.stdout).toContain(`日志确认正在使用 ${tc.webDir}`)
  })

  it('removes directories an interrupted run left in the data directory', async () => {
    const tc = newCase()
    mkdirSync(join(tc.dataDir, '.openlist-web.new.AbC123'))
    mkdirSync(join(tc.dataDir, '.openlist-web.old.4242'))
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).toBe(0)
    expectDeployed(tc, 'v0.1.0')
  })

  it('changes nothing when the checksum does not match', async () => {
    const tc = newCase()
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/bad-checksum`, '--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('SHA256 校验失败')
    expect(existsSync(tc.webDir)).toBe(false)
    expect(readFileSync(tc.init, 'utf8')).toBe(STOCK_INIT)
    expect(uciWrites(tc)).toEqual([])
    expect(restarts(tc)).toBe(0)
  })

  it('stops without restarting when the UCI change cannot be saved', async () => {
    const tc = newCase()
    writeFileSync(join(tc.stub, 'uci-commit-fails'), '', 'utf8')
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('uci commit')
    expect(restarts(tc)).toBe(0)
  })

  it('dry run shows the plan, including the init script change, and changes nothing', async () => {
    const tc = newCase()
    const res = await runOpenwrt(['--dry-run', '--version', '0.2.0', '--mirror', 'https://mirror.example/'], tc)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain(
      'https://mirror.example/https://github.com/FlintyLemming/openlist-web/releases/download/v0.2.0/openlist-web-dist.tar.gz',
    )
    expect(res.stdout).toContain(`修改 ${tc.init}`)
    expect(res.stdout).toContain(`dist_dir='${tc.webDir}'`)
    expect(res.stdout).toContain(`${tc.init} restart`)
    expect(existsSync(tc.webDir)).toBe(false)
    expect(readFileSync(tc.init, 'utf8')).toBe(STOCK_INIT)
    expect(uciWrites(tc)).toEqual([])
  })

  it('interactive: answering no cancels without changing anything', async () => {
    const tc = newCase()
    const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`], tc, { tty: 'n\n' })
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('已取消')
    expect(existsSync(tc.webDir)).toBe(false)
    expect(readFileSync(tc.init, 'utf8')).toBe(STOCK_INIT)
  })

  it('accepts --dir only when it is the data directory of the package', async () => {
    const tc = newCase()
    const same = await runOpenwrt(['--dir', `${tc.dataDir}/`, '--dry-run'], tc)
    expect(same.code).toBe(0)

    const other = join(tc.root, 'opt-openlist')
    mkdirSync(other)
    const res = await runOpenwrt(['--dir', other, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain(tc.dataDir)
    expect(existsSync(tc.webDir)).toBe(false)
  })

  it('refuses to run without the package and points at deploy.sh', async () => {
    const tc = newCase()
    rmSync(tc.init)
    const res = await runOpenwrt(['--yes'], tc)
    expect(res.code).not.toBe(0)
    expect(res.stderr).toContain('deploy.sh')
  })

  describe('ImmortalWrt openlist package', () => {
    it('adds dist_dir next to bleve_dir, sets the "config" section and confirms from its log', async () => {
      const tc = newCase({ layout: 'immortalwrt' })
      const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
      expect(res.stderr).toBe('')
      expect(res.code).toBe(0)
      expect(res.stdout).toContain('ImmortalWrt')
      expect(res.stdout).toContain(`日志确认正在使用 ${tc.webDir}`)
      expectDeployed(tc, 'v0.1.0', 'openlist.config.dist_dir')

      const init = readFileSync(tc.init, 'utf8')
      expect(init).toContain(
        [
          '\tjson_add_string "bleve_dir" "$CONF_DIR/bleve"',
          `\tlocal dist_dir ${MARK}`,
          `\tconfig_get dist_dir "config" "dist_dir" "" ${MARK}`,
          `\t${GUARD_LINE}`,
          `\tjson_add_string "dist_dir" "$dist_dir" ${MARK}`,
          '',
        ].join('\n'),
      )
      // Its defaults point the logo at res.oplist.org: nothing to carry over.
      expect(existsSync(join(tc.webDir, 'assets', 'logo.svg'))).toBe(false)
      expect(res.stdout).not.toContain('res.oplist.org')

      const again = await runOpenwrt(['--base-url', `${baseOrigin}/v2`, '--yes'], tc)
      expect(again.code).toBe(0)
      expect(readFileSync(tc.init, 'utf8')).toBe(init)
      expectDeployed(tc, 'v0.2.0', 'openlist.config.dist_dir')
    })

    it('--revert deletes openlist.config.dist_dir', async () => {
      const tc = newCase({ layout: 'immortalwrt' })
      expect((await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)).code).toBe(0)
      const res = await runOpenwrt(['--revert', '--yes'], tc)
      expect(res.code).toBe(0)
      expect(uciStore(tc)['openlist.config.dist_dir']).toBeUndefined()
      expect(readFileSync(join(tc.stub, 'config-dist'), 'utf8')).toBe('')
    })

    it('does not restart when enabled is unset (its default is off)', async () => {
      const tc = newCase({ layout: 'immortalwrt' })
      const store = readFileSync(join(tc.stub, 'uci'), 'utf8')
      writeFileSync(join(tc.stub, 'uci'), store.replace('openlist.config.enabled=1\n', ''), 'utf8')
      const res = await runOpenwrt(['--base-url', `${baseOrigin}/v1`, '--yes'], tc)
      expect(res.code).toBe(0)
      expect(res.stdout).toContain('没有启用')
      expect(restarts(tc)).toBe(0)
    })
  })

  describe('hand-off from deploy.sh', () => {
    function runDeploy(
      cmd: string[],
      tc: TestCase,
      options: RunOptions & { stdin?: string; holdStdin?: boolean; scriptUrl?: boolean } = {},
    ): Promise<RunResult> {
      const env = scriptEnv(tc, options)
      if (options.scriptUrl !== false) {
        env.OPENLIST_WEB_OPENWRT_SCRIPT_URL = `${baseOrigin}/raw/scripts/deploy-openwrt.sh`
      }
      return runCommand(cmd[0]!, cmd.slice(1), { cwd: tc.root, env, stdin: options.stdin, holdStdin: options.holdStdin })
    }

    function curlStubPath(tc: TestCase): string {
      const dir = join(tc.root, 'curl-stub')
      mkdirSync(dir)
      writeFileSync(join(dir, 'curl'), CURL_HANDOFF_STUB, 'utf8')
      chmodSync(join(dir, 'curl'), 0o755)
      return `${dir}${delimiter}${process.env.PATH ?? ''}`
    }

    it('downloads deploy-openwrt.sh through the mirror given with -m, --mirror= or GITHUB_PROXY', async () => {
      const raw = 'https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy-openwrt.sh'
      for (const [args, env, expected] of [
        [['-m', 'https://m.example/'], {}, `https://m.example/${raw}`],
        [['--mirror=https://m.example//'], {}, `https://m.example/${raw}`],
        [[], { GITHUB_PROXY: 'https://g.example/' }, `https://g.example/${raw}`],
        [[], {}, raw],
      ] as const) {
        const tc = newCase()
        const res = await runDeploy([...SHELL, '-s', '--', ...args, '--dry-run'], tc, {
          stdin: readFileSync(DEPLOY_SCRIPT, 'utf8'),
          scriptUrl: false,
          path: curlStubPath(tc),
          env: { ...env, OPENWRT_SCRIPT_COPY: OPENWRT_SCRIPT },
        })
        expect(res.code).toBe(0)
        expect(readFileSync(join(tc.stub, 'fetched-urls'), 'utf8').trim()).toBe(expected)
        expect(res.stdout).toContain('--dry-run')
      }
    })

    it('sh -c "$(curl ...)" returns when deploy-openwrt.sh is done, even with stdin left open', async () => {
      const tc = newCase()
      const res = await runDeploy(
        [...SHELL, '-c', readFileSync(DEPLOY_SCRIPT, 'utf8'), '_', '--base-url', `${baseOrigin}/v1`, '--yes'],
        tc,
        { holdStdin: true },
      )
      expect(res.code).toBe(0)
      expectDeployed(tc, 'v0.1.0')
    })

    it('under sh, --container with the package installed explains that it needs bash', async () => {
      const tc = newCase()
      const res = await runDeploy([...SHELL, '-s', '--', '--container', 'openlist'], tc, {
        stdin: readFileSync(DEPLOY_SCRIPT, 'utf8'),
      })
      expect(res.code).toBe(1)
      expect(res.stderr).not.toContain(HANDOFF_NOTICE)
      expect(res.stderr).toContain('--container / --service')
      expect(res.stderr).not.toContain('没有检测到')
    })

    it('bash scripts/deploy.sh hands off to the deploy-openwrt.sh next to it', async () => {
      const tc = newCase()
      const res = await runDeploy(['bash', DEPLOY_SCRIPT, '--base-url', `${baseOrigin}/v1`, '--yes'], tc)
      expect(res.code).toBe(0)
      expect(res.stderr).toContain(HANDOFF_NOTICE)
      expectDeployed(tc, 'v0.1.0')
    })

    for (const shell of [...SHELLS, ['bash']]) {
      it(`curl ... | ${shellName(shell)}: downloads deploy-openwrt.sh and runs it`, async () => {
        const tc = newCase()
        const res = await runDeploy([...shell, '-s', '--', '--base-url', `${baseOrigin}/v1`, '--yes'], tc, {
          stdin: readFileSync(DEPLOY_SCRIPT, 'utf8'),
        })
        expect(res.code).toBe(0)
        expect(res.stderr).toContain(HANDOFF_NOTICE)
        expectDeployed(tc, 'v0.1.0')
      })
    }

    it('passes the exit status of deploy-openwrt.sh through', async () => {
      const tc = newCase()
      const res = await runDeploy([...SHELL, '-s', '--', '--base-url', `${baseOrigin}/bad-checksum`, '--yes'], tc, {
        stdin: readFileSync(DEPLOY_SCRIPT, 'utf8'),
      })
      expect(res.code).toBe(1)
      expect(res.stderr).toContain('SHA256 校验失败')
    })

    it('--container keeps the generic flow', async () => {
      const tc = newCase()
      const res = await runDeploy(['bash', DEPLOY_SCRIPT, '--container', 'openlist', '--dir', tc.dataDir, '--yes'], tc)
      expect(res.code).not.toBe(0)
      expect(res.stderr).not.toContain(HANDOFF_NOTICE)
      expect(res.stderr).toContain('config.json')
      expect(existsSync(tc.webDir)).toBe(false)
    })

    it('does not hand off without the package', async () => {
      const tc = newCase()
      rmSync(tc.init)
      const res = await runDeploy([...SHELL, '-s', '--', '--yes'], tc, {
        stdin: readFileSync(DEPLOY_SCRIPT, 'utf8'),
      })
      expect(res.code).toBe(1)
      expect(res.stderr).not.toContain(HANDOFF_NOTICE)
      expect(res.stderr).toContain('bash')
    })
  })
})

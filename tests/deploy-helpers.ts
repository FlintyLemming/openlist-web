// Shared by the tests of scripts/deploy.sh and scripts/deploy-openwrt.sh.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'

export interface RunResult {
  code: number | null
  stdout: string
  stderr: string
}

export function runCommand(
  cmd: string,
  args: string[],
  options: {
    cwd?: string
    env?: NodeJS.ProcessEnv
    stdin?: string
    /** Leave stdin open (like a terminal-less pipe nobody writes to) until the command exits. */
    holdStdin?: boolean
  } = {},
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
      child.stdin.destroy()
      resolvePromise({ code, stdout, stderr })
    })
    if (options.stdin !== undefined) {
      child.stdin.write(options.stdin)
    }
    if (!options.holdStdin) {
      child.stdin.end()
    }
  })
}

export async function createTarGzFixture(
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

export function findExecutable(name: string): string | undefined {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    const candidate = join(dir, name)
    if (dir && existsSync(candidate)) return candidate
  }
  return undefined
}

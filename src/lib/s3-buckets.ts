export interface S3Bucket {
  name: string
  path: string
}

export type S3BucketValidationError = 'empty_name' | 'empty_path' | 'duplicate_name'

export function parseS3Buckets(raw: string): { ok: true; buckets: S3Bucket[] } | { ok: false; error: string } {
  const trimmed = raw.trim()
  if (trimmed === '') return { ok: true, buckets: [] }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invalid JSON' }
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, error: 'Expected a JSON array' }
  }
  const buckets: S3Bucket[] = []
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'Each bucket must be an object' }
    }
    const rec = item as Record<string, unknown>
    if (typeof rec.name !== 'string' || typeof rec.path !== 'string') {
      return { ok: false, error: 'Each bucket must have string name and path' }
    }
    buckets.push({ name: rec.name, path: rec.path })
  }
  return { ok: true, buckets }
}

export function validateS3Buckets(buckets: readonly S3Bucket[]): S3BucketValidationError | null {
  const seen = new Set<string>()
  for (const b of buckets) {
    const name = b.name.trim()
    if (!name) return 'empty_name'
    if (!b.path.trim()) return 'empty_path'
    if (seen.has(name)) return 'duplicate_name'
    seen.add(name)
  }
  return null
}

export function serializeS3Buckets(buckets: readonly S3Bucket[]): string {
  return JSON.stringify(buckets.map((b) => ({ name: b.name, path: b.path })))
}

function bytesToBase64(buf: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]!)
  return btoa(bin)
}

/** Generates random 15-byte Base64 (20-char) Access Key ID and 30-byte Base64 (40-char) Secret Access Key. */
export function generateS3KeyPair(fill?: (buf: Uint8Array) => void): { accessKeyId: string; secretAccessKey: string } {
  const ak = new Uint8Array(15)
  const sk = new Uint8Array(30)
  if (fill) {
    fill(ak)
    fill(sk)
  } else {
    crypto.getRandomValues(ak)
    crypto.getRandomValues(sk)
  }
  return {
    accessKeyId: bytesToBase64(ak),
    secretAccessKey: bytesToBase64(sk),
  }
}

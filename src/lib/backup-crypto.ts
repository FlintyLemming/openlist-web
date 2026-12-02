// RFC 1321 MD5 + OpenSSL 1-round EVP_BytesToKey + double-Base64 AES-256-CBC compatible with OpenList-Frontend@v4.2.10.
import { aes256CbcDecrypt, aes256CbcEncrypt } from './aes256'

const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { fatal: true })
const SALTED_PREFIX = enc.encode('Salted__')

const MD5_S = new Uint8Array([
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
])

const MD5_K = new Uint32Array(64)
for (let i = 0; i < 64; i++) {
  MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0
}

export function md5(data: Uint8Array): Uint8Array {
  const len = data.length
  const paddedLen = ((len + 8) >> 6) * 64 + 64
  const buf = new Uint8Array(paddedLen)
  buf.set(data)
  buf[len] = 0x80
  const bitLo = (len * 8) >>> 0
  const bitHi = Math.floor(len / 0x20000000) >>> 0
  const view = new DataView(buf.buffer)
  view.setUint32(paddedLen - 8, bitLo, true)
  view.setUint32(paddedLen - 4, bitHi, true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476
  const m = new Uint32Array(16)

  for (let off = 0; off < paddedLen; off += 64) {
    for (let j = 0; j < 16; j++) m[j] = view.getUint32(off + j * 4, true)
    let a = a0, b = b0, c = c0, d = d0
    for (let i = 0; i < 64; i++) {
      let f: number
      let g: number
      if (i < 16) {
        f = (b & c) | (~b & d)
        g = i
      } else if (i < 32) {
        f = (d & b) | (~d & c)
        g = (5 * i + 1) & 15
      } else if (i < 48) {
        f = b ^ c ^ d
        g = (3 * i + 5) & 15
      } else {
        f = c ^ (b | ~d)
        g = (7 * i) & 15
      }
      const sum = (a + f + MD5_K[i]! + m[g]!) >>> 0
      const s = MD5_S[i]!
      const rot = ((sum << s) | (sum >>> (32 - s))) >>> 0
      a = d
      d = c
      c = b
      b = (b + rot) >>> 0
    }
    a0 = (a0 + a) >>> 0
    b0 = (b0 + b) >>> 0
    c0 = (c0 + c) >>> 0
    d0 = (d0 + d) >>> 0
  }

  const out = new Uint8Array(16)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, a0, true)
  outView.setUint32(4, b0, true)
  outView.setUint32(8, c0, true)
  outView.setUint32(12, d0, true)
  return out
}

function concatBytes(...parts: readonly Uint8Array[]): Uint8Array {
  let total = 0
  for (const p of parts) total += p.length
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) {
    out.set(p, off)
    off += p.length
  }
  return out
}

export function evpBytesToKey(
  passwordUtf8: Uint8Array,
  salt8: Uint8Array,
): { key: Uint8Array; iv: Uint8Array } {
  if (salt8.length !== 8) throw new Error('Salt must be 8 bytes')
  const d1 = md5(concatBytes(passwordUtf8, salt8))
  const d2 = md5(concatBytes(d1, passwordUtf8, salt8))
  const d3 = md5(concatBytes(d2, passwordUtf8, salt8))
  return { key: concatBytes(d1, d2), iv: d3 }
}

function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x2000
  let bin = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function randomSalt8(): Uint8Array {
  const salt = new Uint8Array(8)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(salt)
  } else {
    for (let i = 0; i < 8; i++) salt[i] = Math.floor(Math.random() * 256)
  }
  return salt
}

export function encryptBackupValue(value: unknown, password: string, salt8?: Uint8Array): string {
  const salt = salt8 ?? randomSalt8()
  if (salt.length !== 8) throw new Error('Salt must be 8 bytes')
  const plain = enc.encode(JSON.stringify(value))
  const { key, iv } = evpBytesToKey(enc.encode(password), salt)
  const cipher = aes256CbcEncrypt(plain, key, iv)
  const inner = bytesToBase64(concatBytes(SALTED_PREFIX, salt, cipher))
  return btoa(inner)
}

export function decryptBackupRaw(encoded: string, password: string): string {
  const inner = atob(encoded)
  const raw = base64ToBytes(inner)
  if (raw.length < 32) throw new Error('Invalid backup ciphertext')
  for (let i = 0; i < 8; i++) {
    if (raw[i] !== SALTED_PREFIX[i]) throw new Error('Missing OpenSSL Salted__ header')
  }
  const salt8 = raw.subarray(8, 16)
  const cipher = raw.subarray(16)
  const { key, iv } = evpBytesToKey(enc.encode(password), salt8)
  return dec.decode(aes256CbcDecrypt(cipher, key, iv))
}

export function decryptBackupValue(encoded: string, password: string): unknown {
  return JSON.parse(decryptBackupRaw(encoded, password))
}

export function verifyBackupSentinel(encryptedField: string, password: string): boolean {
  if (!encryptedField || !password) return false
  try {
    return decryptBackupRaw(encryptedField, password) === '"encrypted"'
  } catch {
    return false
  }
}

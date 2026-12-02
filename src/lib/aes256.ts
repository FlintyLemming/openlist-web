// Pure JS FIPS 197 AES-256-CBC with PKCS#7 padding (zero dependencies; works on plain HTTP LAN).

const xtime = (a: number): number => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff

const SBOX = new Uint8Array(256)
const INV_SBOX = new Uint8Array(256)
{
  const exp = new Uint8Array(256)
  const log = new Uint8Array(256)
  let p = 1
  for (let i = 0; i < 255; i++) {
    exp[i] = p
    log[p] = i
    p ^= xtime(p)
  }
  exp[255] = 1
  for (let x = 0; x < 256; x++) {
    const inv = x === 0 ? 0 : exp[255 - log[x]!]!
    const s =
      inv ^
      (((inv << 1) | (inv >>> 7)) & 0xff) ^
      (((inv << 2) | (inv >>> 6)) & 0xff) ^
      (((inv << 3) | (inv >>> 5)) & 0xff) ^
      (((inv << 4) | (inv >>> 4)) & 0xff) ^
      0x63
    SBOX[x] = s
    INV_SBOX[s] = x
  }
}

function expandKey256(key: Uint8Array): Uint8Array {
  const w = new Uint8Array(240)
  w.set(key)
  let rcon = 1
  for (let i = 32; i < 240; i += 4) {
    let t0 = w[i - 4]!
    let t1 = w[i - 3]!
    let t2 = w[i - 2]!
    let t3 = w[i - 1]!
    if (i % 32 === 0) {
      const tmp = t0
      t0 = SBOX[t1]! ^ rcon
      t1 = SBOX[t2]!
      t2 = SBOX[t3]!
      t3 = SBOX[tmp]!
      rcon = xtime(rcon)
    } else if (i % 32 === 16) {
      t0 = SBOX[t0]!
      t1 = SBOX[t1]!
      t2 = SBOX[t2]!
      t3 = SBOX[t3]!
    }
    w[i] = w[i - 32]! ^ t0
    w[i + 1] = w[i - 31]! ^ t1
    w[i + 2] = w[i - 30]! ^ t2
    w[i + 3] = w[i - 29]! ^ t3
  }
  return w
}

function addRoundKey(s: Uint8Array, rk: Uint8Array, off: number): void {
  for (let i = 0; i < 16; i++) s[i] = s[i]! ^ rk[off + i]!
}

function subBytes(s: Uint8Array, box: Uint8Array): void {
  for (let i = 0; i < 16; i++) s[i] = box[s[i]!]!
}

function shiftRows(s: Uint8Array): void {
  let t = s[1]!
  s[1] = s[5]!; s[5] = s[9]!; s[9] = s[13]!; s[13] = t
  t = s[2]!; s[2] = s[10]!; s[10] = t
  t = s[6]!; s[6] = s[14]!; s[14] = t
  t = s[15]!
  s[15] = s[11]!; s[11] = s[7]!; s[7] = s[3]!; s[3] = t
}

function invShiftRows(s: Uint8Array): void {
  let t = s[13]!
  s[13] = s[9]!; s[9] = s[5]!; s[5] = s[1]!; s[1] = t
  t = s[2]!; s[2] = s[10]!; s[10] = t
  t = s[6]!; s[6] = s[14]!; s[14] = t
  t = s[3]!
  s[3] = s[7]!; s[7] = s[11]!; s[11] = s[15]!; s[15] = t
}

function mixColumns(s: Uint8Array): void {
  for (let c = 0; c < 16; c += 4) {
    const a0 = s[c]!, a1 = s[c + 1]!, a2 = s[c + 2]!, a3 = s[c + 3]!
    const t = a0 ^ a1 ^ a2 ^ a3
    s[c] = a0 ^ t ^ xtime(a0 ^ a1)
    s[c + 1] = a1 ^ t ^ xtime(a1 ^ a2)
    s[c + 2] = a2 ^ t ^ xtime(a2 ^ a3)
    s[c + 3] = a3 ^ t ^ xtime(a3 ^ a0)
  }
}

function invMixColumns(s: Uint8Array): void {
  for (let c = 0; c < 16; c += 4) {
    const u = xtime(xtime(s[c]! ^ s[c + 2]!))
    const v = xtime(xtime(s[c + 1]! ^ s[c + 3]!))
    s[c] = s[c]! ^ u
    s[c + 1] = s[c + 1]! ^ v
    s[c + 2] = s[c + 2]! ^ u
    s[c + 3] = s[c + 3]! ^ v
  }
  mixColumns(s)
}

function encryptBlock(s: Uint8Array, rk: Uint8Array): void {
  addRoundKey(s, rk, 0)
  for (let r = 1; r < 14; r++) {
    subBytes(s, SBOX)
    shiftRows(s)
    mixColumns(s)
    addRoundKey(s, rk, r * 16)
  }
  subBytes(s, SBOX)
  shiftRows(s)
  addRoundKey(s, rk, 224)
}

function decryptBlock(s: Uint8Array, rk: Uint8Array): void {
  addRoundKey(s, rk, 224)
  for (let r = 13; r >= 1; r--) {
    invShiftRows(s)
    subBytes(s, INV_SBOX)
    addRoundKey(s, rk, r * 16)
    invMixColumns(s)
  }
  invShiftRows(s)
  subBytes(s, INV_SBOX)
  addRoundKey(s, rk, 0)
}

export function aes256CbcEncrypt(plain: Uint8Array, key32: Uint8Array, iv16: Uint8Array): Uint8Array {
  if (key32.length !== 32) throw new Error('Invalid AES-256 key length')
  if (iv16.length !== 16) throw new Error('Invalid AES IV length')
  const rk = expandKey256(key32)
  const pad = 16 - (plain.length % 16)
  const total = plain.length + pad
  const out = new Uint8Array(total)
  const block = new Uint8Array(16)
  let prev = iv16
  for (let off = 0; off < total; off += 16) {
    for (let i = 0; i < 16; i++) {
      const idx = off + i
      const b = idx < plain.length ? plain[idx]! : pad
      block[i] = b ^ prev[i]!
    }
    encryptBlock(block, rk)
    out.set(block, off)
    prev = out.subarray(off, off + 16)
  }
  return out
}

export function aes256CbcDecrypt(cipher: Uint8Array, key32: Uint8Array, iv16: Uint8Array): Uint8Array {
  if (key32.length !== 32) throw new Error('Invalid AES-256 key length')
  if (iv16.length !== 16) throw new Error('Invalid AES IV length')
  if (cipher.length === 0 || cipher.length % 16 !== 0) {
    throw new Error('Invalid AES-CBC ciphertext length')
  }
  const rk = expandKey256(key32)
  const out = new Uint8Array(cipher.length)
  const block = new Uint8Array(16)
  let prev = iv16
  for (let off = 0; off < cipher.length; off += 16) {
    block.set(cipher.subarray(off, off + 16))
    decryptBlock(block, rk)
    for (let i = 0; i < 16; i++) out[off + i] = block[i]! ^ prev[i]!
    prev = cipher.subarray(off, off + 16)
  }
  const pad = out[out.length - 1]!
  if (pad < 1 || pad > 16) throw new Error('Invalid PKCS#7 padding')
  let bad = 0
  for (let i = out.length - pad; i < out.length; i++) bad |= out[i]! ^ pad
  if (bad !== 0) throw new Error('Invalid PKCS#7 padding')
  return out.subarray(0, out.length - pad)
}

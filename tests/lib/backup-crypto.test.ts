// @vitest-environment node
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { aes256CbcDecrypt, aes256CbcEncrypt } from '~/lib/aes256'
import {
  decryptBackupRaw,
  decryptBackupValue,
  encryptBackupValue,
  evpBytesToKey,
  md5,
  verifyBackupSentinel,
} from '~/lib/backup-crypto'

function nodeEvpBytesToKey(passwordUtf8: Buffer, salt8: Buffer): { key: Buffer; iv: Buffer } {
  const d1 = createHash('md5').update(Buffer.concat([passwordUtf8, salt8])).digest()
  const d2 = createHash('md5').update(Buffer.concat([d1, passwordUtf8, salt8])).digest()
  const d3 = createHash('md5').update(Buffer.concat([d2, passwordUtf8, salt8])).digest()
  return { key: Buffer.concat([d1, d2]), iv: d3 }
}

/** Independent reference matching OpenList-Frontend@v4.2.10 crypto-js AES.encrypt + double Base64. */
function nodeEncryptBackupValue(value: unknown, password: string, salt8 = randomBytes(8)): string {
  const { key, iv } = nodeEvpBytesToKey(Buffer.from(password, 'utf8'), salt8)
  const cipher = createCipheriv('aes-256-cbc', key, iv)
  const enc = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(value), 'utf8')), cipher.final()])
  const salted = Buffer.concat([Buffer.from('Salted__', 'ascii'), salt8, enc])
  const innerB64 = salted.toString('base64')
  return Buffer.from(innerB64, 'utf8').toString('base64')
}

function nodeDecryptBackupRaw(encoded: string, password: string): string {
  const innerB64 = Buffer.from(encoded, 'base64').toString('utf8')
  const raw = Buffer.from(innerB64, 'base64')
  if (raw.subarray(0, 8).toString('ascii') !== 'Salted__') throw new Error('bad header')
  const salt8 = raw.subarray(8, 16)
  const ct = raw.subarray(16)
  const { key, iv } = nodeEvpBytesToKey(Buffer.from(password, 'utf8'), salt8)
  const decipher = createDecipheriv('aes-256-cbc', key, iv)
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
}

describe('md5 & evpBytesToKey', () => {
  it('matches node:crypto MD5 across empty, boundary, UTF-8, and multi-block inputs', () => {
    const samples = [
      Buffer.from(''),
      Buffer.from('abc'),
      Buffer.from('a'.repeat(55)),
      Buffer.from('a'.repeat(56)),
      Buffer.from('a'.repeat(64)),
      Buffer.from('你好 OpenList 备份加密', 'utf8'),
      randomBytes(1024),
    ]
    for (const s of samples) {
      const expected = createHash('md5').update(s).digest()
      expect(Buffer.from(md5(new Uint8Array(s))).toString('hex')).toBe(expected.toString('hex'))
    }
  })

  it('derives identical 32-byte key and 16-byte iv as OpenSSL EVP_BytesToKey', () => {
    const pwd = Buffer.from('p3-密码-!@#', 'utf8')
    const salt = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8])
    const expected = nodeEvpBytesToKey(pwd, salt)
    const got = evpBytesToKey(new Uint8Array(pwd), new Uint8Array(salt))
    expect(Buffer.from(got.key).toString('hex')).toBe(expected.key.toString('hex'))
    expect(Buffer.from(got.iv).toString('hex')).toBe(expected.iv.toString('hex'))
  })
})

describe('aes256CbcEncrypt & aes256CbcDecrypt', () => {
  it('matches node:crypto aes-256-cbc across block boundaries and rejects invalid padding', () => {
    const key = randomBytes(32)
    const iv = randomBytes(16)
    for (const len of [0, 1, 15, 16, 17, 31, 32, 100]) {
      const plain = randomBytes(len)
      const cipher = createCipheriv('aes-256-cbc', key, iv)
      const expectedCt = Buffer.concat([cipher.update(plain), cipher.final()])
      const gotCt = aes256CbcEncrypt(new Uint8Array(plain), new Uint8Array(key), new Uint8Array(iv))
      expect(Buffer.from(gotCt).toString('hex')).toBe(expectedCt.toString('hex'))

      const gotPlain = aes256CbcDecrypt(gotCt, new Uint8Array(key), new Uint8Array(iv))
      expect(Buffer.from(gotPlain).toString('hex')).toBe(plain.toString('hex'))
    }

    // Invalid lengths
    expect(() => aes256CbcDecrypt(new Uint8Array(0), new Uint8Array(key), new Uint8Array(iv))).toThrow()
    expect(() => aes256CbcDecrypt(new Uint8Array(15), new Uint8Array(key), new Uint8Array(iv))).toThrow()

    // Tampered PKCS#7 padding in last block
    const ct = aes256CbcEncrypt(new Uint8Array([1, 2, 3]), new Uint8Array(key), new Uint8Array(iv))
    const tampered = new Uint8Array(ct)
    tampered[tampered.length - 1] ^= 0xff
    expect(() => aes256CbcDecrypt(tampered, new Uint8Array(key), new Uint8Array(iv))).toThrow()
  })
})

describe('backup-crypto OpenList-Frontend@v4.2.10 bidirectional interop', () => {
  const cases: Array<[string, unknown]> = [
    ['empty string', ''],
    ['ascii string', 'hello/world?a=1&b=2'],
    ['number zero', 0],
    ['number int', 29183],
    ['number float', -3.14159],
    ['boolean true', true],
    ['boolean false', false],
    ['null value', null],
    ['nested arrays and objects', [1, 'two', { nested: [true, false, null, '中文'] }]],
    ['UTF-8 Chinese & emoji', '本地存储/中文目录/说明文档 🔒✅'],
    ['>80 KB long text (chunked base64)', 'OpenList长文本-中文内容-'.repeat(4200)],
  ]

  it('produces byte-identical ciphertext to node:crypto and roundtrips both directions', () => {
    const password = 'my-secret-密码-2026'
    const fixedSalt = Buffer.from([0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88])

    for (const [name, value] of cases) {
      const nodeOut = nodeEncryptBackupValue(value, password, fixedSalt)
      const jsOut = encryptBackupValue(value, password, new Uint8Array(fixedSalt))
      expect(jsOut, `${name}: byte-identical to node:crypto`).toBe(nodeOut)

      // Node -> JS
      expect(decryptBackupValue(nodeOut, password), `${name}: node->js`).toEqual(value)
      // JS (random salt) -> Node
      const jsRandomOut = encryptBackupValue(value, password)
      expect(JSON.parse(nodeDecryptBackupRaw(jsRandomOut, password)), `${name}: js->node`).toEqual(value)
    }
  })

  it('verifies sentinel and rejects wrong password, missing header, or corrupted ciphertext', () => {
    const sentinel = encryptBackupValue('encrypted', 'pw123')
    expect(verifyBackupSentinel(sentinel, 'pw123')).toBe(true)
    expect(verifyBackupSentinel(sentinel, 'wrong')).toBe(false)
    expect(verifyBackupSentinel(sentinel, '')).toBe(false)
    expect(verifyBackupSentinel('', 'pw123')).toBe(false)

    const nodeSentinel = nodeEncryptBackupValue('encrypted', 'pw123')
    expect(verifyBackupSentinel(nodeSentinel, 'pw123')).toBe(true)
    expect(verifyBackupSentinel(nodeSentinel, 'nope')).toBe(false)

    // Non-sentinel plaintext encrypted with right password returns false
    const wrongText = encryptBackupValue('other', 'pw123')
    expect(verifyBackupSentinel(wrongText, 'pw123')).toBe(false)

    // Corrupted outer base64 / missing Salted__ header / tampered padding
    expect(verifyBackupSentinel('not-base64!!!', 'pw123')).toBe(false)
    const noSaltHeader = Buffer.from(Buffer.from('NoHeader123456789012345678901234').toString('base64')).toString('base64')
    expect(() => decryptBackupRaw(noSaltHeader, 'pw123')).toThrow()
    expect(verifyBackupSentinel(noSaltHeader, 'pw123')).toBe(false)

    // Flip last byte of inner ciphertext -> bad PKCS#7 padding
    const inner = Buffer.from(Buffer.from(sentinel, 'base64').toString('utf8'), 'base64')
    inner[inner.length - 1] ^= 0x01
    const badPad = Buffer.from(inner.toString('base64'), 'utf8').toString('base64')
    expect(() => decryptBackupRaw(badPad, 'pw123')).toThrow()
    expect(verifyBackupSentinel(badPad, 'pw123')).toBe(false)
  })

  it('works over plain HTTP LAN when globalThis.crypto.subtle is undefined', () => {
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
    const realCrypto = globalThis.crypto
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: (arr: Uint8Array<ArrayBuffer>) => realCrypto.getRandomValues(arr),
        subtle: undefined,
      },
    })
    try {
      expect(globalThis.crypto.subtle).toBeUndefined()
      const enc = encryptBackupValue({ path: '/中文', n: 42 }, 'lan-pw')
      expect(decryptBackupValue(enc, 'lan-pw')).toEqual({ path: '/中文', n: 42 })
      expect(verifyBackupSentinel(encryptBackupValue('encrypted', 'lan-pw'), 'lan-pw')).toBe(true)
    } finally {
      if (desc) Object.defineProperty(globalThis, 'crypto', desc)
    }
  })
})

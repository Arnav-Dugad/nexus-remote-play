import crypto, { type KeyObject } from 'node:crypto'

/**
 * Proof-of-possession request signing used by Xbox Live device/SISU/XSTS endpoints.
 *
 * Algorithm as documented by the MIT-licensed projects xal-node (UnknownSKL) and prismarine-auth
 * (PrismarineJS); this is an independent TypeScript implementation of that public description.
 * See THIRD_PARTY_NOTICES.md.
 */
export interface SigningKey {
  privateKey: KeyObject
  publicJwk: { kty: 'EC'; crv: 'P-256'; x: string; y: string; alg: 'ES256'; use: 'sig' }
}

export function generateSigningKey(): SigningKey {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  return { privateKey, publicJwk: toPublicJwk(publicKey) }
}

export type Jwk = Record<string, unknown>

export function exportSigningKey(key: SigningKey): Jwk {
  return key.privateKey.export({ format: 'jwk' }) as Jwk
}

export function importSigningKey(jwk: Jwk): SigningKey {
  const privateKey = crypto.createPrivateKey({ key: jwk as never, format: 'jwk' })
  const publicKey = crypto.createPublicKey(privateKey)
  return { privateKey, publicJwk: toPublicJwk(publicKey) }
}

function toPublicJwk(publicKey: KeyObject): SigningKey['publicJwk'] {
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string }
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, alg: 'ES256', use: 'sig' }
}

/** Windows FILETIME (100 ns intervals since 1601-01-01) for the current second. */
export function windowsTimestamp(nowMs = Date.now()): bigint {
  return (BigInt(Math.floor(nowMs / 1000)) + 11644473600n) * 10000000n
}

/** Builds the exact byte sequence that is signed. Exported for unit tests. */
export function buildSigningPayload(method: string, url: string, authorization: string, body: string, ts: bigint): Buffer {
  const pathAndQuery = new URL(url).pathname
  const parts = [Buffer.from(method), Buffer.from(pathAndQuery), Buffer.from(authorization), Buffer.from(body)]
  const header = Buffer.alloc(14)
  header.writeInt32BE(1, 0) // signature policy version
  header.writeUInt8(0, 4)
  header.writeBigUInt64BE(ts, 5)
  header.writeUInt8(0, 13)
  const chunks: Buffer[] = [header]
  for (const p of parts) chunks.push(p, Buffer.from([0]))
  return Buffer.concat(chunks)
}

export function signRequest(key: SigningKey, url: string, authorization: string, body: string, nowMs = Date.now()): string {
  const ts = windowsTimestamp(nowMs)
  const payload = buildSigningPayload('POST', url, authorization, body, ts)
  const signature = crypto.sign('sha256', payload, { key: key.privateKey, dsaEncoding: 'ieee-p1363' })
  const out = Buffer.alloc(12 + signature.length)
  out.writeInt32BE(1, 0)
  out.writeBigUInt64BE(ts, 4)
  signature.copy(out, 12)
  return out.toString('base64')
}

export function verifySignatureForTest(key: SigningKey, url: string, authorization: string, body: string, headerB64: string): boolean {
  const buf = Buffer.from(headerB64, 'base64')
  const ts = buf.readBigUInt64BE(4)
  const sig = buf.subarray(12)
  const payload = buildSigningPayload('POST', url, authorization, body, ts)
  const pub = crypto.createPublicKey(key.privateKey)
  return crypto.verify('sha256', payload, { key: pub, dsaEncoding: 'ieee-p1363' }, sig)
}

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(32).toString('base64url')
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

/**
 * Privacy redaction for logs and diagnostic reports.
 * Removes tokens, authorization headers, e-mail addresses, Xbox user identifiers and public IP addresses.
 * Private (RFC1918 / link-local / loopback) addresses are kept because they are useful for LAN diagnostics
 * and do not identify the user on the internet.
 */

const SECRET_KEYS =
  /("?(?:access_token|refresh_token|id_token|token|Token|gsToken|lpt|DeviceToken|UserToken|TitleToken|AuthorizationToken|Signature|signature|code_verifier|device_code|user_code|credential|password|uhs|xid|xuid|userToken)"?\s*[:=]\s*)("[^"]*"|[^\s,;&}]+)/g

const PATTERNS: [RegExp, string][] = [
  // JWT / JWE-looking blobs
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_\-.]+)*/g, '[redacted-jwt]'],
  // Authorization headers
  [/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]'],
  [/XBL3\.0\s+x=[^\s"',]+/gi, 'XBL3.0 x=[redacted]'],
  // Microsoft refresh tokens (MSA "M.R3_..." style) and long opaque tokens
  [/\bM\.[A-Z0-9]{1,4}_[A-Za-z0-9!*$.\-_]{20,}/g, '[redacted-msa-token]'],
  [/\b[A-Za-z0-9+/_-]{120,}={0,2}/g, '[redacted-blob]'],
  // OAuth authorization codes in URLs
  [/([?&#](?:code|state)=)[^&\s"']+/g, '$1[redacted]'],
  // e-mail
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]'],
  // Xbox user IDs inside service addresses, e.g. /users/xuid(2535…)/ (found in a real report)
  [/xuid\(\d+\)/gi, 'xuid([redacted])'],
  // Console IDs (16 upper-case hex characters, e.g. in ?deviceId=… or console paths)
  [/\b[0-9A-F]{16}\b/g, '[redacted-id]']
]

function isPrivateIPv4(ip: string): boolean {
  const p = ip.split('.').map(Number)
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return false
  return (
    p[0] === 10 ||
    p[0] === 127 ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) // CGNAT
  )
}

export function redactIp(ip: string): string {
  if (ip.includes(':')) {
    const lower = ip.toLowerCase()
    if (lower.startsWith('fe80') || lower === '::1' || lower.startsWith('fd') || lower.startsWith('fc')) return ip
    const parts = ip.split(':')
    return parts.slice(0, 2).join(':') + ':x:x:x:x'
  }
  if (isPrivateIPv4(ip)) return ip
  const p = ip.split('.')
  return `${p[0]}.${p[1]}.x.x`
}

export function redactString(input: string): string {
  let out = input.replace(SECRET_KEYS, (_m, k: string) => `${k}"[redacted]"`)
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep)
  // Public IPv4 addresses
  out = out.replace(/\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/g, (ip) => redactIp(ip))
  // Global IPv6 addresses (2xxx:/3xxx: prefixes)
  out = out.replace(/\b([23][0-9a-f]{3}(?::[0-9a-f]{0,4}){2,7})\b/gi, (ip) => redactIp(ip))
  return out
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[depth]'
  if (typeof value === 'string') return redactString(value)
  if (Array.isArray(value)) return value.map((v) => redactValue(v, depth + 1))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (/token|secret|password|credential|signature|authorization|cookie|verifier|^code$|uhs|xuid|xid|gamertag|email|ssid|consoleid|serverid/i.test(k)) {
        out[k] = '[redacted]'
      } else {
        out[k] = redactValue(v, depth + 1)
      }
    }
    return out
  }
  return value
}

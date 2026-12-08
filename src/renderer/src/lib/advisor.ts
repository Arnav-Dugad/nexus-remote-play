/** The connection advisor: plain-language verdicts and one-click fixes after a session (pure, tested). */
export interface Advice {
  tone: 'good' | 'tip' | 'warn'
  text: string
  /** Switch to this profile id when the user accepts the fix. */
  action?: { label: string; profileId: string }
}

export interface AdvisorSession {
  profileId: string
  summary: {
    medianRttMs: number | null
    lossPct: number | null
    stabilityScore?: number | null
    candidateType?: string | null
    requestedTier?: string
    resolution?: string
    resolutionsSeen?: { resolution: string; seconds: number }[]
  }
}

export interface AdvisorContext {
  connection: 'wifi' | 'ethernet' | 'unknown'
  band?: string
  /** Available profiles, to suggest a fitting one. */
  profiles: { id: string; name: string; resolution: string }[]
}

export function adviseSession(rec: AdvisorSession, ctx: AdvisorContext): Advice[] {
  const s = rec.summary
  const out: Advice[] = []
  const wifi = ctx.connection === 'wifi'
  let measured = 0
  let hd = 0
  for (const r of s.resolutionsSeen ?? []) {
    const h = Number(r.resolution.split('x')[1])
    if (!Number.isFinite(h)) continue
    measured += r.seconds
    if (h >= 1000) hd += r.seconds
  }
  const rtt = s.medianRttMs ?? 0
  const loss = s.lossPct ?? 0
  const stability = s.stabilityScore ?? 100

  if (measured >= 30 && hd / measured < 0.5) {
    const hq = ctx.profiles.find((p) => p.resolution === '1080p-hq' && p.id !== rec.profileId)
    if (s.requestedTier !== '1080p-hq' && hq)
      out.push({ tone: 'warn', text: 'Most of this session came through at 720p. Asking for the 1080p HQ tier usually gets the full picture.', action: { label: `Use ${hq.name}`, profileId: hq.id } })
    else
      out.push({ tone: 'warn', text: `Most of this session came through at 720p. The console picks the resolution from its own bandwidth estimate${wifi ? '; a wired connection usually brings 1080p back' : ''}.` })
  }
  if (loss > 1) out.push({ tone: 'warn', text: `${loss.toFixed(1)}% of the video was lost on the way${wifi ? '. Moving closer to the router or using Ethernet fixes most of this' : '. Check for other heavy downloads on the network'}.` })
  if (stability < 80 && loss <= 1) {
    if (wifi && ctx.band && /2\.4/.test(ctx.band)) out.push({ tone: 'tip', text: 'Delivery was uneven on 2.4 GHz Wi-Fi. Switching to 5 GHz (or Ethernet) gives a much steadier stream.' })
    else if (wifi) out.push({ tone: 'tip', text: 'Wi-Fi delivered the stream unevenly. Ethernet removes most of this stutter.' })
    else out.push({ tone: 'tip', text: 'Delivery was uneven. Another device using the network heavily is the usual cause.' })
  }
  if (s.candidateType === 'relay') out.push({ tone: 'tip', text: 'The stream went through a relay server, which adds delay. Turning on UPnP (or opening NAT) on the console’s router lets it connect directly.' })
  if (rtt > 60 && !/long/i.test(rec.profileId)) {
    const ld = ctx.profiles.find((p) => /long/i.test(p.id))
    out.push({ tone: 'tip', text: `The console is far away (${Math.round(rtt)} ms round trip). The Long Distance profile adds a little buffering to keep it smooth.`, action: ld ? { label: `Use ${ld.name}`, profileId: ld.id } : undefined })
  }
  if (!out.length) {
    // Only celebrate the resolution when it was full HD; a short low-res session is not "great" for its picture.
    const height = measured ? (hd / measured >= 0.5 ? 1080 : 720) : Number(s.resolution?.split('x')[1])
    const res = height >= 1000 ? '1080p, ' : ''
    out.push({ tone: 'good', text: `Great session: ${res}${Math.round(rtt)} ms round trip and no stutter${wifi ? ' on Wi-Fi' : ''}.` })
  }
  return out.slice(0, 2)
}

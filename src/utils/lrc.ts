export interface LyricWord {
  t: number
  d: number
  text: string
}

export interface LyricLine {
  time: number
  duration: number
  text: string
  words: LyricWord[]
}

const KRC_LINE = /^\[(\d+),(\d+)\](.*)$/
const KRC_WORD = /<(\d+),(\d+),-?\d+>([^<]*)/g
const LRC_STAMP = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/

export function parseLyrics(raw: string): LyricLine[] {
  if (!raw) return []
  const lines: LyricLine[] = []
  let offset = 0
  const source = raw.replace(/\r/g, '').split('\n')

  for (const row of source) {
    const meta = row.match(/^\[(ti|ar|al|by|offset):(.*)\]$/i)
    if (meta && meta[1].toLowerCase() === 'offset') {
      offset = (Number(meta[2]) || 0) / 1000
    }
  }

  for (const row of source) {
    if (!row || !row.trim()) continue
    const krc = row.match(KRC_LINE)
    if (krc) {
      const start = Number(krc[1]) / 1000
      const dur = Number(krc[2]) / 1000
      const body = krc[3]
      const words: LyricWord[] = []
      let matched = false
      KRC_WORD.lastIndex = 0
      let wm: RegExpExecArray | null
      while ((wm = KRC_WORD.exec(body))) {
        matched = true
        const text = wm[3].replace(/&apos;/g, "'").replace(/&quot;/g, '"')
        words.push({ t: start + Number(wm[1]) / 1000, d: Number(wm[2]) / 1000, text })
      }
      if (!matched) {
        const text = body.replace(/<[^>]+>/g, '')
        if (text.trim()) words.push({ t: start, d: dur, text })
      }
      const text = words.map((w) => w.text).join('').trim()
      if (text) {
        lines.push({
          time: Math.max(0, start + offset),
          duration: dur,
          text,
          words: words.filter((w) => w.text.length > 0).map((w) => ({ ...w, t: Math.max(0, w.t + offset) })),
        })
      }
      continue
    }

    const stamps: number[] = []
    let rest = row
    let sm: RegExpMatchArray | null
    while ((sm = rest.match(LRC_STAMP))) {
      const mm = Number(sm[1])
      const ss = Number(sm[2])
      const frac = sm[3] ? Number(sm[3].padEnd(3, '0')) / 1000 : 0
      stamps.push(mm * 60 + ss + frac)
      rest = rest.slice(sm[0].length)
    }
    if (stamps.length) {
      const text = rest.trim()
      if (!text) continue
      for (const t of stamps) {
        lines.push({ time: Math.max(0, t + offset), duration: 0, text, words: [] })
      }
    }
  }

  lines.sort((a, b) => a.time - b.time)
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].duration) {
      const next = lines[i + 1]?.time ?? lines[i].time + 5
      lines[i].duration = Math.max(0.6, next - lines[i].time)
    }
  }
  return lines
}

export function findActiveLine(lines: LyricLine[], time: number): number {
  if (!lines.length) return -1
  let lo = 0
  let hi = lines.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].time <= time + 0.15) {
      ans = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return ans
}

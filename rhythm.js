/* All pattern positions are sixteenths, four beats per bar. */
const Rhythm = (() => {
  const bpm = 115
  const beat = 60 / bpm
  const bar = 4 * beat
  const length = 41 * bar
  const keys = 'dfjk'
  const levels = ['簡單', '普通', '困難']
  const sections = [
    [0, '前奏'], [4, '主歌'], [12, '預副歌'], [16, '副歌'],
    [24, '間奏'], [28, '漸強'], [32, '最後副歌'], [40, '尾奏']
  ]
  const phrases = [
    'in in in up',
    'a b a c a b c fill',
    'b c up fill',
    'p q p r p q r fill',
    'in b in c',
    'b c up roll',
    'p q r fill p r q roll',
    'end'
  ].join(' ').split(' ')

  // Lowercase for a single stroke. Uppercase adds a second hand.
  const patterns = {
    in:   ['j...f...j...f...', 'j...f.d.j...f...', 'J.d.f.d.j.d.f..d'],
    a:    ['j...f...j...f...', 'j.d.f...j.d.f...', 'J.d.f.dj..d.F.d.'],
    b:    ['j...f...d...f...', 'j...f.d...j.f.d.', 'j.d.F.d.j.j.F.dk'],
    c:    ['j...d...j...k...', 'j.d.f..j..d.f.k.', 'J..dj.d.F.d.j.kk'],
    up:   ['j...f...k...k...', 'j...d.f.j...k.k.', 'j.djF.d.j.dfK.kk'],
    p:    ['j...f...j...f.d.', 'j.d.f.d.j.d.f.d.', 'J.d.F.d.J.d.F.dd'],
    q:    ['j...f...j...k...', 'j.d.f...j.j.f.k.', 'J.d.f.djJ.j.F.kk'],
    r:    ['d...f...j...f...', 'd.j.f.d.j..df.d.', 'd.j.F.d.J..df.J.'],
    fill: ['j...f...k...f.k.', 'j.d.f...f.f.k.k.', 'J.d.F.d.f.fkfk.k'],
    roll: ['j...f...f.k.k...', 'j...f.d.f.k.f.k.', 'J.d.f.d.ffkkfkfk'],
    end:  ['j...............', 'j...............', 'J...............']
  }
  function chart(level) {
    const notes = []
    phrases.forEach((name, measure) => {
      const pattern = patterns[name][level]
      if (pattern.length !== 16) throw Error('Invalid bar ' + name)
      Array.from(pattern).forEach((symbol, step) => {
        if (symbol === '.') return
        const time = (measure * 16 + step) * beat / 4
        const lane = keys.indexOf(symbol.toLowerCase())
        if (lane < 0) throw Error('Invalid note')
        if (symbol !== symbol.toLowerCase()) notes.push({ time, lane: 0 })
        notes.push({ time, lane })
      })
    })
    return notes
  }

  const weights = [100, 75, 45, 0]
  class Round {
    constructor(level) {
      this.notes = chart(level)
      this.level = level
      this.windows = [[.085, .145, .2], [.06, .11, .16], [.045, .09, .135]][level]
      this.counts = [0, 0, 0, 0]
      this.combo = this.maxCombo = this.extra = this.cursor = this.earned = 0
    }
    get score() {
      return Math.max(0, Math.round((this.earned - this.extra * 25) * 10000 / this.notes.length))
    }
    get grade() {
      const s = this.score
      return s === 1000000 ? 'S+' : s >= 950000 ? 'S' : s >= 900000 ? 'A'
        : s >= 800000 ? 'B' : s >= 700000 ? 'C' : 'D'
    }
    judge(note, result) {
      note.result = result
      this.counts[result]++
      this.earned += weights[result]
      this.combo = result === 3 ? 0 : this.combo + 1
      this.maxCombo = Math.max(this.combo, this.maxCombo)
    }
    advance(now) {
      const misses = []
      while (this.cursor < this.notes.length) {
        const note = this.notes[this.cursor]
        if (note.result === undefined) {
          if (note.time >= now - this.windows[2]) break
          this.judge(note, 3)
          misses.push(note)
        }
        this.cursor++
      }
      return misses
    }
    strike(lane, now) {
      this.advance(now)
      let nearest
      const limit = this.windows[2]
      let distance = limit + 1e-9
      for (let i = this.cursor; i < this.notes.length; i++) {
        const note = this.notes[i]
        if (note.time > now + limit) break
        const error = Math.abs(now - note.time)
        if (note.result === undefined && note.lane === lane && error < distance) {
          nearest = note
          distance = error
        }
      }
      if (nearest) {
        const result = distance <= this.windows[0] ? 0 : distance <= this.windows[1] ? 1 : 2
        this.judge(nearest, result)
        return { result, delta: now - nearest.time }
      }
      if (now < 0 || now > this.notes.at(-1).time + limit) return null
      this.combo = 0
      this.extra++
      return { result: 4 }
    }
  }
  return { bpm, beat, bar, length, levels, keys, sections, phrases, chart, Round }
})()
if (typeof module !== 'undefined') module.exports = Rhythm

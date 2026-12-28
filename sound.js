/* A small sample bank synthesized in memory, an original score and its audio clock. */
const Sound = ((R) => {
  const rate = 32000
  const tau = 2 * Math.PI
  const { sin, cos, exp, min, max } = Math
  const { beat, bar } = R
  const drums = ['hat', 'snare', 'kick', 'tom']
  // [sample length, reference MIDI pitch]. Unpitched hits play at their native rate.
  const bank = {
    kick: [.55], snare: [.34], tom: [.49], hat: [.11], open: [.32], splash: [1.75],
    click: [.085], sweep: [1.1], bass: [1.3, 40], keys: [2.3, 64], brass: [1.6, 76],
    glass: [2.1, 81], guitar: [.43, 69], strings: [3.5, 66], meow: [.32]
  }
  function sample(kind) {
    const [duration, pitch] = bank[kind]
    const data = new Float32Array(Math.round(rate * duration))
    const freq = 440 * 2 ** (((pitch || 69) - 69) / 12)
    let seed = 12345, lp = 0, prev = 0
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, phase = tau * freq * t
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const noise = seed / 2147483648 - 1
      const hp = (noise - prev) * .65
      prev = noise
      lp += (noise - lp) * .31
      let v
      switch (kind) {
        case 'kick':
          v = .96 * sin(tau * (50 * t + 3.1 * (1 - exp(-42*t)))) * exp(-8*t)
            + .18 * hp * exp(-300*t)
          break
        case 'snare':
          v = .44 * sin(tau * (178*t + .48*(1-exp(-120*t)))) * exp(-24*t)
            + (.47 * noise + .48 * lp) * exp(-13*t)
          // The two short noise bursts give the backbeat a handclap.
          if (t > .012 && t < .047) v += hp * .26 * exp(-75 * ((t-.012) % .014))
          break
        case 'tom': {
          const p = tau * (97*t + 1.1 * (1-exp(-42*t)))
          v = (.74 * sin(p) + .16 * sin(1.55*p)) * exp(-9*t) + noise * .17 * exp(-120*t)
          break
        }
        case 'hat': case 'open': case 'splash': {
          const cym = hp + .09*sin(6100*tau*t + 3*sin(2771*tau*t)) + .1*sin(7803*tau*t)
          const decay = kind === 'hat' ? 55 : kind === 'open' ? 13 : 2.7
          v = cym * .47 * exp(-decay*t)
          break
        }
        case 'sweep':
          v = (lp + hp*.32) * t*t * .65
          break
        case 'click':
          v = sin(tau*1100*t) * exp(-61*t)
          break
        case 'bass':
          v = Math.tanh(1.34*sin(phase) + .55*exp(-4*t)*sin(phase*2+.3)
            + .34*exp(-9*t)*sin(phase*3) + .16*exp(-20*t)*sin(phase*5))
          v *= exp(-1.4*t) * min(1,t*350)
          break
        case 'keys':
          v = .77 * sin(phase + .63 * exp(-5.1*t) * sin(phase*3.005))
            + .22 * sin(phase*2.003 + .5*sin(phase))
          v *= exp(-1.7*t) * min(1,t*270)
          break
        case 'guitar':
          v = sin(phase + 1.8 * sin(phase*2) * exp(-19*t)) * .7
            + .23*sin(phase*3.01) + .22*hp*exp(-70*t)
          v *= exp(-13*t) * min(1,t*700)
          break
        case 'brass': {
          const p = phase + .11 * sin(5*tau*t) - .47 * (1-exp(-88*t))
          v = (.49*sin(p) + .36*sin(p*1.005) + .24*sin(2*p) + .14*sin(3*p)
            + .09*sin(4*p) + .05*sin(5*p)) * min(1, t*58) * exp(-1.65*t)
          break
        }
        case 'glass':
          v = (.62*sin(phase) + .28*sin(phase*2.008) + .09*sin(phase*4.16))
            * exp(-3.8*t) * min(1,t*500)
          break
        case 'strings':
          v = (.32*sin(phase) + .3*sin(phase*1.007) + .28*sin(phase*.995)
            + .13*sin(2*phase) + .07*sin(3*phase)) * min(1,t*4) * exp(-.45*t)
          break
        case 'meow': {
          const p = tau * (530*t - 9*cos(14*t))
          v = (sin(p) + .32*sin(2*p) + .21*sin(3*p)) * min(1,25*t) * (1-t/duration)
        }
      }
      data[i] = v * min(1, i/12, (data.length-i)/300)
    }
    return data
  }

  // Bass roots and keyboard voicings for "Afterglow", in MIDI pitch numbers.
  const chords = {
    Bb: [34,53,57,60,62], A7: [33,55,58,61,64], Dm: [38,53,57,60,64],
    Cm: [36,55,58,62,63], F7: [29,53,57,62,63], C: [36,52,55,57,62],
    Am: [33,52,55,59,60], Gm: [31,53,57,58,62], F: [29,52,55,57,60],
    D7: [38,54,57,60,65], G7: [31,53,57,59,64], Eb: [39,55,58,62,65]
  }
  const harmony = [
    'Bb C Am Dm', 'Bb A7 Dm Cm/F7 Bb Am/D7 Gm C', 'Am Dm Gm C',
    'Bb C Am Dm Gm Am Bb C', 'Dm G7 Gm C',
    'Am Dm Eb C', 'Bb C Am Dm Gm Am Bb/C C', 'F'
  ].join(' ').split(' ')

  // Each triple is [sixteenth position, pitch, gate in sixteenths].
  const hook = [
    [[0,77,3],[3,81,2],[6,84,4],[11,81,1],[12,79,3]],
    [[2,76,2],[5,79,4],[10,81,2],[12,79,3]],
    [[0,76,3],[3,79,2],[6,83,4],[11,84,1],[12,83,3]],
    [[0,81,6],[8,77,3],[11,76,1],[14,72,2]],
    [[0,74,3],[3,77,2],[6,81,4],[11,79,1],[12,77,3]],
    [[2,76,2],[5,79,3],[8,84,3],[12,83,2],[14,81,2]],
    [[0,79,3],[4,77,3],[8,81,3],[12,84,2],[14,86,2]],
    [[2,84,3],[6,79,4],[12,76,2],[14,79,1]]
  ]
  const verse = [
    [[2,72,3],[6,74,2],[10,77,4]], [[0,76,3],[3,73,3],[8,69,4]],
    [[6,69,2],[9,72,2],[12,76,2]], [[0,75,6],[12,72,2],[14,69,2]],
    [[0,65,3],[6,69,3],[10,72,4]], [[4,71,2],[8,69,2],[12,72,3]],
    [[0,70,5],[6,69,2],[10,65,4]], [[4,67,4],[8,64,2],[12,67,2]]
  ]
  const lift = [
    [[2,72,3],[6,76,4],[12,79,2]], [[0,77,5],[8,76,2],[11,72,3]],
    [[0,74,5],[6,77,3],[10,81,4]], [[0,79,4],[4,76,2],[8,74,2],[12,72,2]]
  ]

  function compose() {
    const events = []
    harmony.forEach((name, m) => {
      const add = (step, voice, volume, pitch, gate, pan=0) => {
        const root = bank[voice][1]
        const speed = root && pitch ? 2 ** ((pitch-root)/12) : 1
        const duration = gate ? gate*beat/4 : bank[voice][0]
        events.push({ time: m*bar+step*beat/4, voice, volume, speed, duration, pan })
      }
      const hot = (m>=16 && m<24) || (m>=32 && m<40)
      const rising = (m>=12 && m<16) || (m>=28 && m<32)
      const quiet = m<2 || m===24 || m===26
      const final = m===40
      const fill = ['roll','fill'].includes(R.phrases[m])
      const changes = name.split('/')
      changes.forEach((key,i) => {
        const [root,...voicing] = chords[key]
        const offset = i*8
        const span = 16 / changes.length
        const bassline = quiet || final ? [[0,0,7],[10,12,2]]
          : m%2 ? [[0,0,3],[3,12,2],[6,0,2],[8,0,2],[10,7,2],[14,12,1.8]]
          : [[0,0,3.5],[4,0,1.5],[6,12,2],[9,7,2],[12,0,2],[15,12,.9]]
        for (const [pos, interval, length] of bassline) {
          if (pos>=span || (final && pos>0)) continue
          add(offset+pos,'bass',interval===0?.235:.172,root+interval,length)
        }
        voicing.forEach((p,j) => {
          const pan = (j-1.5)*.24
          add(offset+j*.025,'keys',.086,p,quiet || final ? 12 : 4.8,pan)
          if (hot || rising || quiet || final) add(offset,'strings',.048,p+12,span-.3,-pan)
          if (final) return
          if (!quiet) {
            for (const t of [6,10,14]) {
              if (t<span) add(offset+t+j*.02,'keys',.054,p,t===6?3:1.6,pan)
            }
          }
          for (const t of (hot ? [2,7,10,14] : quiet ? [] : [2,10])) {
            if (t<span) add(offset+t+j*.048,'guitar',t===7?.032:.049,p+12,1.3,.48)
          }
        })
      })
      if (final) {
        add(0,'kick',.29)
        add(0,'splash',.21)
        add(0,'brass',.13,77,6)
        add(0,'glass',.14,89,10)
        return
      }
      const melody = hot ? hook[m%8] : rising ? lift[m%4]
        : m<4 ? hook[m] : m>=24 ? verse[[2,5,6,7][m-24]] : verse[m-4]
      for (const [t,p,g] of melody) {
        if (hot || rising) add(t,'brass',.163,p,g,-.09)
        add(t,'glass',hot?.09:.123,p+(hot || m<4 ? 12:0),g+1.2,.13)
        add(t+3,'glass',.037,p+(hot ? 12:0),g+1,.56)
        if (m>=32) add(t,'brass',.061,p-12,g,-.38)
      }
      // Quieter guide percussion leaves space for the player's own drum sounds.
      for (let t=0;t<16;t+=2) {
        if (t%4===0 && (!quiet || t%8===0)) add(t,'kick',.265)
        if (t%8===4) add(t,'snare',quiet?.096:.17,0,0,-.1)
        if (!quiet || t%4===2) add(t,t%4===2 && hot?'open':'hat',t%4===2?.14:.077,0,0,-.33)
        if (hot && t%4===0) add(t+1,'hat',.058,0,0,.47)
      }
      if (fill) {
        for (const t of [8,10,12,14]) add(t,t<12?'snare':'tom',.147)
        add(8,'sweep',.13)
      }
      if ([0,4,16,24,32].includes(m)) add(0,'splash',.165,0,0,.17)
    })
    return events.sort((a,b)=>a.time-b.time)
  }
  const score = compose()
  // Leave room for two simultaneous hits. Below the knee the gain stays linear.
  function limit(x) {
    const a = Math.abs(x)
    return a <= .72 ? x : Math.sign(x)*(.72+.265*Math.tanh((a-.72)/.265))
  }
  const curve = Float32Array.from({length:4097},(_,i)=>limit(i/1024-2))

  class Engine {
    constructor() {
      this.buffers = {}
      this.mix = { music: .82, drums: .85, muted: false }
      this.timer = null
    }
    async unlock() {
      if (!this.ctx) {
        const Context = window.AudioContext || window.webkitAudioContext
        this.ctx = new Context({ latencyHint:'interactive' })
        const limiter = this.ctx.createWaveShaper()
        limiter.curve = curve
        limiter.connect(this.ctx.destination)
        this.master = this.bus(limiter)
        this.players = this.bus(this.master)
        this.backing = this.bus(this.master)
        this.setMix(this.mix)
      }
      if (this.ctx.state !== 'running') await this.ctx.resume()
      if (this.ctx.state !== 'running') throw Error('Audio unavailable')
    }
    bus(destination) {
      const gain = this.ctx.createGain()
      gain.connect(destination)
      return gain
    }
    setMix(values) {
      Object.assign(this.mix,values)
      if (!this.ctx) return
      const now = this.ctx.currentTime
      this.master.gain.setTargetAtTime(this.mix.muted ? 0 : .44, now, .008)
      this.players.gain.setTargetAtTime(this.mix.drums, now, .008)
      this.backing.gain.setTargetAtTime(this.mix.music, now, .008)
    }
    buffer(kind) {
      if (!this.buffers[kind]) {
        const pcm = sample(kind)
        const buf = this.ctx.createBuffer(1,pcm.length,rate)
        buf.getChannelData(0).set(pcm)
        this.buffers[kind] = buf
      }
      return this.buffers[kind]
    }
    play(bus, kind, when, volume, speed=1, duration=2, pan=0, elapsed=0) {
      const ctx = this.ctx
      const source = ctx.createBufferSource()
      source.buffer = this.buffer(kind)
      source.playbackRate.value = speed
      const envelope = ctx.createGain()
      source.connect(envelope)
      if (pan && ctx.createStereoPanner) {
        const stereo = ctx.createStereoPanner()
        stereo.pan.value = pan
        envelope.connect(stereo).connect(bus)
      } else envelope.connect(bus)
      const end = when + min(source.buffer.duration/speed,duration) - elapsed
      if (end <= when) return
      const attack = elapsed ? min(.006,(end-when)/2) : 0
      envelope.gain.setValueAtTime(attack ? 0 : volume,when)
      if (attack) envelope.gain.linearRampToValueAtTime(volume,when+attack)
      envelope.gain.setValueAtTime(volume,max(when+attack,end-.04))
      envelope.gain.linearRampToValueAtTime(0,end)
      source.start(when,elapsed*speed)
      source.stop(end+.001)
    }
    strike(lane) {
      this.play(this.players,drums[lane],this.ctx.currentTime,[.72,.64,.65,.65][lane])
    }
    meow() {
      this.play(this.players,'meow',this.ctx.currentTime,.25)
    }
    get time() { return this.ctx.currentTime - this.origin }
    start(from=0, clicks=4) {
      this.stop()
      for (const voice of Object.keys(bank)) this.buffer(voice)
      this.transport = this.bus(this.backing)
      this.origin = this.ctx.currentTime + .055 + clicks*beat - from
      for (let i=clicks;i>0;i--) {
        const when = this.origin + from - i*beat
        this.play(this.transport,'click',when,.38,i===clicks?1.4:1)
      }
      let cursor = score.findIndex(e=>e.time >= from-.00001)
      if (cursor<0) cursor=score.length
      if (clicks && from>0) {
        // Restore notes that are still ringing at the pause position.
        for (let i=cursor-1;i>=0 && score[i].time>from-4;i--) {
          const e = score[i]
          const elapsed = from-e.time
          if (elapsed < min(this.buffer(e.voice).duration/e.speed,e.duration)) {
            this.play(this.transport,e.voice,this.origin+from,e.volume,e.speed,e.duration,e.pan,elapsed)
          }
        }
      }
      const schedule = () => {
        const now = this.time
        while (cursor<score.length && score[cursor].time < now+.2) {
          const e = score[cursor++]
          if (e.time < now-.055) continue
          this.play(this.transport,e.voice,this.origin+e.time,e.volume,e.speed,e.duration,e.pan)
        }
      }
      schedule()
      this.timer = setInterval(schedule,35)
    }
    stop() {
      clearInterval(this.timer)
      if (!this.transport) return
      const old = this.transport
      this.transport = null
      old.gain.setTargetAtTime(0,this.ctx.currentTime,.006)
      setTimeout(()=>old.disconnect(),60)
    }
  }
  return { Engine, score, sample, rate, bank, limit }
})(typeof module !== 'undefined' ? require('./rhythm.js') : Rhythm)
if (typeof module !== 'undefined') module.exports = Sound

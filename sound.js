// Original acoustic percussion models and in-memory playback of user-selected audio.
const Drums = (() => {
  const rate = 32000
  const tau = 2 * Math.PI
  const cymbals = {
    // Length (s), wash center (Hz), decay (s), mode pairs, peak
    hat:   [.15, 6200, .023, 44, .34],
    open:  [1.1, 5500, .155, 72, .37],
    crash: [3.0, 3650, .43, 104, .34],
    splash:[1.5, 4700, .235, 72, .38],
    ride:  [2.5, 3900, .33, 76, .33],
    bell:  [2.1, 3200, .31, 62, .41]
  }
  const skins = {
    // Length (s), settled pitch (Hz), decay (s), stick level, peak
    kick: [.63, 54, .082, .83, .92], snare: [.42, 190, .045, 1.20, .89],
    rim: [.39, 318, .042, .95, .73], tom1:[.78,154,.108,.72,.78],
    tom2:[.92,116,.128,.77,.80], floor:[1.12,86,.157,.82,.83]
  }
  function random(seed) {
    return ()=> {
      seed = Math.imul(1664525,seed) + 1013904223 | 0
      return seed / 2147483648
    }
  }
  // A bank of damped resonant modes excited by a stick impulse.
  function mode(out, frequency, amplitude, decay, phase=0, attack=.00055) {
    const w = tau*frequency/rate
    const k = Math.cos(w)*2
    const g = Math.exp(-1/(decay*rate))
    const rise = Math.exp(-1/(attack*rate))
    let a = Math.sin(phase-w), b = Math.sin(phase), env=1, gate=1
    for (let i=0;i<out.length && env>.0003;i++) {
      out[i] += b*amplitude*env*(1-gate)
      const next = k*b-a
      a=b
      b=next
      env*=g
      gate*=rise
    }
  }
  // Unity-peak bandpass biquad. Build once per rendered voice, outside the
  // audio callback, so the Worker and synchronous fallback produce the same PCM.
  function bandpass(hz,q) {
    const w=tau*hz/rate
    const alpha=Math.sin(w)/(2*q)
    const b=alpha/(1+alpha),a1=2*Math.cos(w)/(1+alpha),a2=(1-alpha)/(1+alpha)
    let x1=0,x2=0,y1=0,y2=0
    return x=>{
      const y=b*(x-x2)+a1*y1-a2*y2
      x2=x1
      x1=x
      y2=y1
      y1=y
      return y
    }
  }
  function membrane(id,rand) {
    const [length,f,decay,stick] = skins[id]
    const out = new Float32Array(Math.ceil(length*rate))
    const bass = id==='kick'
    const snare = id==='snare' || id==='rim'
    const bend=bass ? 1.65 : snare ? .19 : .32
    const settle=bass ? .012 : snare ? .009 : .021
    const impact=bandpass(bass ? 2450 : snare ? 3150 : 1870,.9)
    const wires=bandpass(2350,.82),sizzle=bandpass(4750,1.12)
    for (let i=0; i<out.length; i++) {
      const t=i/rate
      // Integrate the pitch drop of a flexing head. Dampen the upper modes
      // faster than the fundamental to avoid a pitched metallic tail.
      const p=tau*f*(t+bend*settle*(1-Math.exp(-t/settle)))
      const env=Math.exp(-t/decay)
      const skin=Math.sin(p)+env*(.19*Math.sin(2.03*p+.2)+.08*Math.sin(3.08*p))
      let value=skin*env*(1-Math.exp(-t/.0008))*(snare ? .84 : 1)
      value+=stick*impact(rand())*Math.exp(-t/(bass ? .005 : .0032))
      if (snare) {
        // The lower head drives the wires just after the stick hits. The
        // bright snap dies first, followed by a short, uneven wire response.
        const age=Math.max(0,t-.0014)
        const noise=rand()
        const rattle=wires(noise)*Math.exp(-age/.055)
        const snap=sizzle(noise)*Math.exp(-age/.026)
        const buzz=(1-Math.exp(-age/.0012))*(.87+.13*Math.cos(2*p))
        const release=Math.min(1,Math.max(0,(.23-t)/.055))
        value+=(1.47*rattle+.94*snap)*buzz*release*(id==='rim' ? .24 : 1)
      }
      out[i]=value
    }
    if (bass) {
      mode(out,103,.34,.036)
      mode(out,177,.24,.018)
      mode(out,830,.22,.006)
      mode(out,2170,.37,.004)
    } else {
      for (const [ratio,gain,damping] of [[1.59,.34,.73],[2.14,.21,.57],[2.31,.16,.42],[2.92,.10,.33]]) {
        mode(out,f*ratio,gain,decay*damping,rand()*3)
      }
      if (snare) {
        mode(out,760,.39,.008,.4,.0002)
        mode(out,1640,.46,.0036,1,.00014)
      } else {
        mode(out,6.18*f,.25,.018)
        mode(out,10.5*f,.20,.009)
      }
      if (id==='rim') {
        for (const freq of [564,901,1470,2374]) mode(out,freq,.43,.03,rand()*3)
      }
    }
    return out
  }
  function bronze(id,rand) {
    const [length,center,decay,count] = cymbals[id]
    const out = new Float32Array(Math.ceil(length*rate))
    const bell=id==='bell', ride=id==='ride' || bell
    const hats=id==='hat'||id==='open'
    const shimmer=bandpass(center,.78),edge=bandpass(hats?8100:6100,1.15)
    const min=hats?2900:ride?1040:820
    const max=hats?11600:9600
    // Unequal, closely spaced mode pairs create the beating of a flexing cymbal.
    for (let j=0;j<count;j++) {
      const f = min+(max-min)*((1+rand())/2)**1.18
      const gain = (.84+.25*rand())/(1+(f/center)**2)/Math.sqrt(count)
      const tail = decay*(.94+.2*rand())/(.72+.42*f/center)
      const rise = id==='crash' ? .004+Math.abs(rand())*.022 : .0007
      mode(out,f,gain,tail,rand()*3,rise)
      mode(out,f*(1.005+.004*rand()),gain*.57,tail*.79,rand()*3,rise)
    }
    for (let i=0;i<out.length;i++) {
      const t=i/rate
      const v=rand()
      const fizz=shimmer(v),click=edge(v)
      const wash=(ride ? .28 : hats ? .83 : .69)*Math.exp(-t/(decay*.84))
      out[i]=out[i]*(ride ? .52 : 1)+fizz*wash+click*.52*Math.exp(-t/.005)
    }
    if (ride) {
      const f=bell ? 823:641
      for (const ratio of [1,1.47,2.09,3.64,4.81]) {
        mode(out,f*ratio,(bell ? .27 : .14)/Math.sqrt(ratio),.26/ratio,rand()*2)
      }
      mode(out,3420,.35,.016)
    }
    return out
  }
  function render(id) {
    const rand = random(17341+id.charCodeAt(0)*11+id.length)
    let peak=.01, out
    if (id==='tick') {
      out=new Float32Array(2800)
      mode(out,1430,.7,.014)
      mode(out,2050,.23,.008)
    } else {
      out=cymbals[id] ? bronze(id,rand) : membrane(id,rand)
    }
    const drive=id==='tick' ? 1.28 : .78
    for (let i=0;i<out.length;i++) {
      out[i]=Math.tanh(out[i]*drive)*Math.min(1,i/12,(out.length-1-i)/500)
      peak=Math.max(peak,Math.abs(out[i]))
    }
    const gain=(id==='tick' ? .42 : (cymbals[id]||skins[id])[4])/peak
    for (let i=0;i<out.length;i++) out[i]*=gain
    return out
  }
  // A source is single-use. Pausing or seeking always retires its end callback.
  class LocalTrack {
    constructor(kit) {
      this.kit=kit
      this.position=0
    }
    get duration() { return this.buffer?.duration || 0 }
    get time() {
      // This clock also runs before a scheduled start, during the count-in.
      return this.source ? Math.min(this.end,this.kit.ctx.currentTime-this.origin) : this.position
    }
    pause() {
      if (!this.source) return
      this.position=Math.max(0,this.time)
      this.source.onended=null
      this.source.stop()
      this.source.disconnect()
      this.source=null
    }
    clear() {
      this.pause()
      this.buffer=null
      this.position=0
    }
    play(when,from,end,onEnd) {
      this.pause()
      const source=this.kit.ctx.createBufferSource()
      source.buffer=this.buffer
      source.connect(this.kit.music)
      this.origin=when-from
      this.end=end
      this.source=source
      source.onended=()=>{
        if (this.source!==source) return
        this.source=null
        source.disconnect()
        this.position=end
        onEnd()
      }
      source.start(when,from,end-from)
    }
  }
  class Kit {
    constructor() {
      this.data={}
      this.buffers={}
      this.volume=.95
      this.musicVolume=.35
      this.room=.24
      this.hats=new Set()
      this.active=new Set()
    }
    prepare() {
      const queue=['kick','snare','hat','crash','tom1','tom2','floor','ride','open','splash','rim','bell','tick']
      if (typeof Worker!=='undefined' && location.protocol.startsWith('http')) {
        // Warm the bank away from the input thread, especially the longer cymbals.
        try {
          const worker=new Worker('./sound.js')
          worker.onmessage=({data})=>{
            if (!data) { worker.terminate(); return }
            this.data[data.id]=data.pcm
          }
          worker.postMessage(queue)
          return
        } catch { /* The synchronous hit path works without workers too. */ }
      }
      const next=()=>{
        const id=queue.shift()
        if (!this.data[id]) this.data[id]=render(id)
        if (queue.length) setTimeout(next,18)
      }
      next()
    }
    unlock() {
      if (!this.ctx) {
        const c=this.ctx=new (window.AudioContext || window.webkitAudioContext)({latencyHint:'interactive'})
        this.music=c.createGain()
        this.music.connect(c.destination)
        this.bus=c.createGain()
        this.wet=c.createGain()
        const clip=c.createWaveShaper()
        clip.curve=Float32Array.from({length:2049},(_,i)=>Math.tanh((i/1024-1)*1.65))
        this.bus.connect(clip).connect(c.destination)
        // Keep sub-bass and bright wire noise out of the room reflections.
        const highpass=c.createBiquadFilter(),lowpass=c.createBiquadFilter()
        highpass.type='highpass'
        highpass.frequency.value=180
        lowpass.type='lowpass'
        lowpass.frequency.value=5100
        this.wet.connect(highpass).connect(lowpass)
        for (const [delay,pan,level] of [[.013,-.7,.51],[.021,.65,.41],[.033,-.2,.38],[.052,.45,.24],[.077,-.45,.13]]) {
          const echo=c.createDelay(.1)
          echo.delayTime.value=delay
          const tap=c.createGain()
          tap.gain.value=level
          lowpass.connect(echo).connect(tap)
          this.pan(tap,pan).connect(this.bus)
        }
        this.mix(this.volume,this.room,this.musicVolume)
      }
      if (this.ctx.state!=='running') return this.ctx.resume()
      return Promise.resolve()
    }
    mix(volume,room,musicVolume=this.musicVolume) {
      this.volume=volume
      this.room=room
      this.musicVolume=musicVolume
      if (this.ctx) {
        this.music.gain.value=musicVolume
        this.bus.gain.value=volume*.66
        this.wet.gain.value=room*.72
      }
    }
    pan(input,pos) {
      if (!this.ctx.createStereoPanner) return input
      const p=this.ctx.createStereoPanner()
      p.pan.value=pos
      input.connect(p)
      return p
    }
    hit(id,velocity=1,pan=0,at=0,accent=false) {
      const c=this.ctx
      const time=Math.max(c.currentTime,at)
      if (id==='hat' || id==='open') {
        for (const stop of this.hats) stop()
        this.hats.clear()
      }
      if (!this.buffers[id]) {
        const data=this.data[id] || (this.data[id]=render(id))
        const buffer=c.createBuffer(1,data.length,rate)
        buffer.getChannelData(0).set(data)
        this.buffers[id]=buffer
      }
      const src=c.createBufferSource(), env=c.createGain()
      src.buffer=this.buffers[id]
      src.playbackRate.value=id==='tick' ? (accent?1.5:1) : 1+(Math.random()-.5)*.037+(velocity-.9)*.033
      // Keep the count-in near its previous level while bringing the kit forward.
      env.gain.value=id==='tick'?velocity*.55:velocity
      const filter=c.createBiquadFilter()
      filter.type='lowpass'
      filter.frequency.value=3600+Math.min(1,velocity)*12100
      src.connect(filter).connect(env)
      this.pan(env,pan).connect(this.bus)
      if (id!=='tick') env.connect(this.wet)
      const stop=()=>{
        if (!this.active.delete(stop)) return
        env.gain.setTargetAtTime(0,c.currentTime,.008)
        src.stop(id==='tick'?c.currentTime:c.currentTime+.04)
      }
      src.onended=()=>{
        this.active.delete(stop)
        this.hats.delete(stop)
      }
      if (id==='open' || id==='hat') this.hats.add(stop)
      this.active.add(stop)
      if (this.active.size>36) this.active.values().next().value()
      src.start(time)
      return stop
    }
  }
  return {Kit,LocalTrack,render,rate,cymbals,skins}
})()
if (typeof module!=='undefined') module.exports=Drums
if (typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage=({data})=>{
    for (const id of data) {
      const pcm=Drums.render(id)
      self.postMessage({id,pcm},[pcm.buffer])
    }
    self.postMessage(null)
  }
}

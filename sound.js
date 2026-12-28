// Original acoustic percussion models. No backing track, recordings or samples.
const Drums = (() => {
  const rate = 32000
  const tau = 2 * Math.PI
  const cymbals = {
    hat:   [.18, 5500, .045, 34, .43],
    open:  [1.1, 5000, .21, 62, .46],
    crash: [3.7, 3000, .73, 96, .6],
    splash:[1.6, 4500, .32, 74, .52],
    ride:  [3.1, 3150, .64, 80, .5],
    bell:  [2.4, 2880, .54, 62, .54]
  }
  const skins = {
    // length, fundamental, decay, stick attack
    kick: [.85, 53, .134, .23], snare: [.68, 182, .094, .31],
    rim: [.44, 332, .061, .6], tom1:[1,148,.156,.18],
    tom2:[1.12,119,.184,.19], floor:[1.4,87,.236,.21]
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
  function membrane(id,rand) {
    const [length,f,decay,attack] = skins[id]
    const out = new Float32Array(Math.ceil(length*rate))
    const bass = id==='kick'
    const snare = id==='snare' || id==='rim'
    const pitch = bass ? 1.26 : snare ? .2 : .44
    const stick = bass ? .009 : .0038
    let lo=0, mid=0, high=0, bright=0
    for (let i=0; i<out.length; i++) {
      const t=i/rate
      const p=tau*f*(t+pitch*.019*(1-Math.exp(-t/.019)))
      const v=rand()
      lo+=.09*(v-lo)
      mid+=.41*(v-mid)
      high+=.8*(v-high)
      bright+=.93*(v-bright)
      const body = Math.sin(p) + .28*Math.sin(p*1.012) + .11*Math.sin(p*2.04)
      const stickNoise = (mid-lo)*1.4 + (bright-high)*.6
      let value = body*Math.exp(-t/decay)*(bass ? 1.2:snare?.55:.84)
      value += attack*stickNoise*Math.exp(-t/stick)*4
      if (snare) {
        const wire = (high-mid)*2.3 + .42*(v-lo)+.41*bright
        const buzz = .86+.14*Math.cos(2*p+.41)
        value += wire*buzz*(.68*Math.exp(-t/.087)+.35*Math.exp(-t/.028))*(id==='rim'?.33:1)
      }
      out[i]=value
    }
    const frequencies=[1.59,2.136,2.298,2.65,2.91,3.16,3.64,4.11,4.79,5.53,6.8,7.4,8.16]
    frequencies.forEach((ratio,i)=>{
      const gain = (snare?.53:bass?.16:.32) / (1+i*.52)
      mode(out,f*ratio,gain,decay*(.8+.2*rand())/(1+.19*i),rand()*3)
    })
    if (id==='rim') {
      for (const freq of [564,901,1470,1820,2374]) mode(out,freq,.45,.068,rand()*3)
    }
    if (bass) {
      mode(out,95,.46,.049)
      mode(out,2830,.25,.006)
    }
    return out
  }
  function bronze(id,rand) {
    const [length,center,decay,count] = cymbals[id]
    const out = new Float32Array(Math.ceil(length*rate))
    const bell=id==='bell', ride=id==='ride' || bell
    // Unequal, closely spaced mode pairs create the beating of a flexing cymbal.
    for (let j=0;j<count;j++) {
      const f = center*(.19+Math.pow((1+rand())/2,1.42)*2.35)
      const gain = (.72+.24*rand())/(1+f/center)/Math.sqrt(count)
      const tail = decay*(.8+.28*rand())/(.62+.44*f/center)
      const rise = id==='crash' ? .009+Math.abs(rand())*.04 : .001
      mode(out,f,gain,tail,rand()*3,rise)
      mode(out,f*(1.005+.004*rand()),gain*.57,tail*.79,rand()*3,rise)
    }
    let low=0, mid=0
    for (let i=0;i<out.length;i++) {
      const t=i/rate
      const v=rand()
      low+=.17*(v-low)
      mid+=.63*(v-mid)
      const fizz=(v-mid)+.33*(mid-low)
      const wash=(ride?.26:.82)*(Math.exp(-t/(decay*.69))+.48*Math.exp(-t/.008))
      out[i]=out[i]*(ride?.5:1)+fizz*wash
    }
    if (ride) {
      const f=bell ? 823:641
      for (const ratio of [1,1.47,2.09,3.64,4.81]) {
        mode(out,f*ratio,(bell?.31:.18)/Math.sqrt(ratio),.51/ratio,rand()*2)
      }
      mode(out,3420,.35,.027)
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
    for (let i=0;i<out.length;i++) {
      out[i]=Math.tanh(out[i]*1.28)*Math.min(1,i/12,(out.length-1-i)/500)
      peak=Math.max(peak,Math.abs(out[i]))
    }
    const gain=(cymbals[id]?.[4] || (id==='tick'?.42:.91))/peak
    for (let i=0;i<out.length;i++) out[i]*=gain
    return out
  }
  class Kit {
    constructor() {
      this.data={}
      this.buffers={}
      this.volume=.86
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
        this.bus=c.createGain()
        this.wet=c.createGain()
        const clip=c.createWaveShaper()
        clip.curve=Float32Array.from({length:2049},(_,i)=>Math.tanh((i/1024-1)*2.1))
        this.bus.connect(clip).connect(c.destination)
        // Short, decorrelated room reflections, well below the dry attack.
        for (const [delay,pan,level] of [[.013,-.7,.51],[.021,.65,.41],[.033,-.2,.38],[.052,.45,.24],[.077,-.45,.13]]) {
          const echo=c.createDelay(.1)
          echo.delayTime.value=delay
          const tap=c.createGain()
          tap.gain.value=level
          this.wet.connect(echo).connect(tap)
          this.pan(tap,pan).connect(this.bus)
        }
        this.mix(this.volume,this.room)
      }
      if (this.ctx.state!=='running') return this.ctx.resume()
      return Promise.resolve()
    }
    mix(volume,room) {
      this.volume=volume
      this.room=room
      if (this.ctx) {
        this.bus.gain.value=volume*.48
        this.wet.gain.value=room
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
      env.gain.value=velocity
      const filter=c.createBiquadFilter()
      filter.type='lowpass'
      filter.frequency.value=3600+Math.min(1,velocity)*12100
      src.connect(filter).connect(env)
      this.pan(env,pan).connect(this.bus)
      if (id!=='tick') env.connect(this.wet)
      const stop=()=>{
        env.gain.setTargetAtTime(0,c.currentTime,.008)
        src.stop(c.currentTime+.04)
        this.active.delete(stop)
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
  return {Kit,render,rate,cymbals,skins}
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

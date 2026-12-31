'use strict'
// A fake browser clock and a Player-compatible test double. No external requests.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const assert=require('node:assert/strict')
const R=require('../rhythm.js')
const S=require('../songs.js')
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
let now=0,audioLag=0,frame,shared,stored,youtube,drumBus,musicBus,offline=false,requests=0
const sounds=[],velocities=[],backing=[]
class AudioNode {
  constructor(kind,context) { this.kind=kind; this.context=context }
  connect(dest) {
    this.output=dest
    if (this.kind==='Gain' && dest===this.context.destination) musicBus=this
    if (dest?.kind==='WaveShaper') drumBus=this
    if (this.kind==='BiquadFilter' && dest?.kind==='Gain') velocities.push(dest.gain.value)
    return dest
  }
  get gain(){return this}
  get pan(){return this}
  get delayTime(){return this}
  get frequency(){return this}
  get playbackRate(){return this}
  setTargetAtTime(){}
  start(t,offset,duration) {
    assert(t>=this.context.currentTime)
    if (offset===undefined) { sounds.push(t); return }
    assert(offset>=0 && duration>0 && offset+duration<=this.buffer.duration+1e-8)
    Object.assign(this,{when:t,offset,duration,end:t+duration})
    backing.push(this)
  }
  stop(t=this.context.currentTime) { assert(t>=this.context.currentTime); this.stopped=true }
  disconnect() { this.disconnected=true }
}
class Context {
  state='suspended'
  destination={}
  get currentTime(){return now-audioLag}
  resume(){this.state='running';return Promise.resolve()}
  async decodeAudioData(bytes){
    const duration=new Float64Array(bytes)[0]
    if (!duration) throw Error('undecodable')
    return {duration}
  }
  createBuffer(n,length){return {getChannelData:()=>new Float32Array(length)}}
}
for(const type of ['Gain','BufferSource','Delay','WaveShaper','StereoPanner','BiquadFilter']) Context.prototype['create'+type]=function(){return new AudioNode(type,this)}
class Element {
  tagName='DIV'
  children=[]
  style={setProperty(k,v){this[k]=v}}
  textContent=''
  listeners={}
  classes=new Set()
  classList={
    add:k=>this.classes.add(k), remove:k=>this.classes.delete(k),
    toggle:(k,b)=>b?this.classes.add(k):this.classes.delete(k)
  }
  append(...els){
    for (const el of els) el.parentElement=this
    this.children.push(...els)
  }
  remove(){this.parentElement.children=this.parentElement.children.filter(el=>el!==this)}
  scrollIntoView(){}
  replaceChildren(...els){this.children=els}
  querySelector(q){return this.children.find(e=>e.tagName===q.toUpperCase()||e.className===q.slice(1))}
  setAttribute(k,v){this[k]=v}
  addEventListener(name,cb){this.listeners[name]=cb}
  click(){this.clicked=true}
  send(type='click',extra={}) {
    return this.listeners[type]({target:this,button:0,preventDefault(){},...extra})
  }
  showModal(){this.open=true}
  close(){this.open=false}
  getBoundingClientRect(){return {top:25,left:30,width:600,height:385}}
}
const html=read('index.html')
let ids
function loadGame() {
  ids=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]))
  for (const [,id,min,max] of html.matchAll(/<input type="range" id="([^"]+)" min="(-?\d+)" max="(\d+)"/g)) {
    Object.assign(ids[id],{min,max})
  }
  ids.kit.append(Object.assign(new Element(),{className:'hardware'}))
  ids.listen.append(...['span','use'].map(t=>Object.assign(new Element(),{tagName:t.toUpperCase()})))
  vm.runInContext(read('game.js'),ctx,{filename:'game.js'})
}
const list=len=>Array.from({length:len},()=>new Element())
const levels=list(3), beats=list(4)
const document=Object.assign(new Element(),{
  body:new Element(),
  createElement:t=>Object.assign(new Element(),{tagName:t.toUpperCase()}),
  getElementById:id=>ids[id],
  querySelectorAll:sel=>({'.beats i':beats,'#levels button':levels})[sel]
})
class Player {
  constructor(el,params) {
    youtube=this
    this.opts=params
    this.position=0
    this.duration=214
    this.seeks=[]
    this.state=-1
    this.rate=1
    queueMicrotask(()=>this.fire('onReady'))
  }
  getCurrentTime(){return this.missing?undefined:this.position}
  getDuration(){return this.duration}
  setVolume(value){
    assert(Number.isInteger(value) && value>=0 && value<=100)
    this.volume=value
  }
  seekTo(seconds,allowSeekAhead){
    assert.equal(allowSeekAhead,true)
    this.seeks.push(seconds)
    this.position=seconds
  }
  getPlaybackRate(){return this.rate}
  fire(k,data){this.opts.events[k]({target:this,data})}
  change(n){this.state=n;this.fire('onStateChange',n)}
  playVideo(){this.change(1)}
  pauseVideo(){this.change(2)}
  destroy(){this.destroyed=true}
}
const window=Object.assign(new Element(),{AudioContext:Context,matchMedia:()=>({matches:false}),YT:{Player}})
const sampleId='aAAAAAAAAAA'
const ctx=vm.createContext({
  console, window,document, AbortController,URL,
  location:{protocol:'https:',origin:'https://example.org',href:'https://example.org/lilac-drum-game/'},
  performance:{now:()=>now*1000},
  navigator:{clipboard:{writeText:t=>{shared=t}}},
  localStorage:{
    getItem:key=>key==='lilac-acoustic-v2' && stored?JSON.stringify(stored):null,
    setItem:(key,s)=>{assert.equal(key,'lilac-acoustic-v2'); stored=JSON.parse(s)}
  },
  requestAnimationFrame:fn=>{frame=fn},
  setTimeout:()=>1,clearTimeout(){},
  fetch:async url=>{
    requests++
    if (offline) throw Error('offline')
    let json
    if (url.includes('action=parse')) json={parse:{externallinks:['https://youtu.be/'+sampleId]}}
    else if (url.includes('action=query')) json={query:{pages:[{extract:'tempo of 120 beats per minute'}]}}
    else json={title:url.includes(sampleId)?'IU Blueming MV':'IU LILAC MV',author_name:'IU Official'}
    return {ok:true,json:async()=>json}
  }
})
for(const file of ['sound.js','songs.js','rhythm.js']) vm.runInContext(read(file),ctx,{filename:file})
const key=code=>document.send('keydown',{code})
const flush=()=>new Promise(r=>setImmediate(r))
function runTo(end) {
  while (now<end) {
    const step=Math.min(.016,end-now)
    now+=step
    if (youtube?.state===1 && !youtube.destroyed && !youtube.stalled) {
      youtube.position+=step*youtube.rate
      if (youtube.duration && youtube.position>=youtube.duration) {
        youtube.position=youtube.duration
        youtube.change(0)
      }
    }
    deliverEnds()
    frame()
  }
}
function deliverEnds(){
  for (const src of backing) {
    if (!src.stopped && !src.disconnected && src.context.currentTime>=src.end) src.onended()
  }
}
const touch=(x,y)=>ids.kit.send('pointerdown',{clientX:30+x/2,clientY:25+y/2})
const lanes=()=>ids.highway.children
const lane=id=>lanes().find(l=>l['data-drum']===id)
const pad=id=>ids.kit.children.find(p=>p.className==='pad' &&
  p.children[0]['aria-keyshortcuts']===R.byId[id].key)
const notes=id=>lane(id).querySelector('.rail').children
const offset=n=>parseFloat(n.style.transform.slice('translateY('.length))
const positions=()=>lanes().map(l=>notes(l['data-drum']).map(offset))
function choose(id) {
  assert(ids.section.children.some(o=>o.value===id))
  ids.section.value=id
  ids.section.send('change')
}
const stat=i=>Number(ids.stats.children[i].children[1].textContent)
function waitForStart() {
  assert.equal(youtube.state,2)
  const deadline=now+5
  while (youtube.state!==1 && now<deadline) runTo(now+.016)
  assert.equal(youtube.state,1)
  if (!youtube.position) runTo(now+.001)
  assert.equal(ids.progress.hidden,false)
  return now-youtube.position
}
function checkFreePlay(){
  assert(ids.highway.hidden)
  assert.equal(lanes().length,0)
  assert(!ids.stage.classes.has('playing'))
  for(const drum of R.instruments) {
    const p=pad(drum.id)
    assert(!p.classes.has('in-chart') && !p.classes.has('next') && !p.classes.has('on-beat'))
    assert.equal(p.children[0].textContent,drum.key)
  }
}
function setSlider(id,value) {
  ids[id].value=String(value)
  ids[id].send('input')
  assert.equal(ids[id+'Text'].textContent,value+'%')
  assert.equal(stored.prefs[id],value)
}
async function exercise() {
  loadGame()
  await flush()
  touch(602,707)
  assert.equal(ids.instrument.textContent,'大鼓')
  touch(982,216)
  assert.equal(ids.instrument.textContent,'節奏鈸 · 鈸帽')
  key('KeyS')
  key('KeyD')
  assert.equal(sounds.length,4)
  assert.equal(ids.musicVolume.value,35)
  assert.equal(ids.volume.value,95)
  const defaultGain=drumBus.gain.value
  assert(defaultGain>.84*.41)
  ids.youtubeMode.send()
  ids.listen.send()
  await flush()
  assert.equal(youtube.volume,35)
  ids.settingsBtn.send()
  setSlider('musicVolume',0)
  assert.equal(youtube.volume,0)
  assert.equal(drumBus.gain.value,defaultGain)
  setSlider('volume',0)
  assert.equal(drumBus.gain.value,0)
  ids.reset.send()
  assert.equal(youtube.volume,35)
  assert.equal(drumBus.gain.value,defaultGain)
  setSlider('musicVolume',27)
  setSlider('volume',68)
  assert.equal(youtube.volume,27)
  assert(Math.abs(drumBus.gain.value/defaultGain-68/95)<1e-8)
  ids.close.send()
  ids.eject.send()
  loadGame()
  assert.equal(ids.musicVolume.value,27)
  assert.equal(ids.volume.value,68)
  assert.equal(ids.musicVolumeText.textContent,'27%')
  assert.equal(ids.volumeText.textContent,'68%')
  ids.youtubeMode.send()
  console.log('Independent music and kit gains, mute, reset and localStorage reload OK')
  // All difficulties use the complete arrangement even for metronome practice.
  const album=R.arrangement('iu-lilac',115,214)
  assert.equal(ids.section.value,'full')
  assert.equal(ids.section.children.length,14)
  ids.delay.value=120
  ids.delay.send('input')
  ids.practice.send()
  assert.deepEqual(lanes().map(l=>l['data-drum']),['crash','snare','kick'])
  const first=now+.09+4*60/115+.12
  runTo(first-1.5*60/115)
  const kick=notes('kick')[0]
  assert(Math.abs(offset(kick)+50)<1e-6)
  runTo(first-.12)
  assert(offset(kick)<0 && offset(kick)>-50)
  assert(pad('kick').classes.has('next'))
  assert(!pad('snare').classes.has('next'))
  runTo(first)
  assert(Math.abs(offset(kick))<1e-6)
  key('Space')
  runTo(first+.01)
  assert(!notes('kick').includes(kick))
  assert.equal(ids.verdict.textContent,'完美')
  ids.pauseBtn.send()
  ids.quit.send()
  checkFreePlay()
  ids.delay.value=0
  ids.delay.send('input')
  levels[1].send()
  ids.practice.send()
  assert.deepEqual(lanes().map(l=>l['data-drum']),['hat','crash','snare','kick','floor'])
  runTo(now+2.25)
  assert.equal(notes('hat').length,4)
  assert(!lane('ride'))
  ids.pauseBtn.send()
  ids.quit.send()
  checkFreePlay()
  levels[2].send()
  ids.practice.send()
  const zero=now+.09+4*60/115
  assert.equal(ids.highway.hidden,false)
  assert.equal(lanes().length,9)
  const tones=new Set()
  for (const drum of R.instruments) {
    const track=lane(drum.id)
    const tone=track.style['--tone']
    assert.match(tone,/^#[0-9a-f]{6}$/i)
    assert.equal(tone,pad(drum.id).style['--tone'])
    assert(pad(drum.id).classes.has('in-chart'))
    assert.equal(track.querySelector('.caption').textContent,drum.name)
    tones.add(tone)
  }
  assert.equal(tones.size,9)
  runTo(zero-.15)
  assert.equal(offset(notes('kick')[0]),offset(notes('hat')[0]))
  assert(pad('kick').classes.has('next') && pad('hat').classes.has('next'))
  assert(notes('hat').length>1)
  assert(offset(notes('hat')[0])>offset(notes('hat')[1]))
  ids.toggleKeys.send()
  assert.equal(notes('kick')[0].children[0].textContent,'大鼓')
  assert.equal(pad('kick').children[0].textContent,'大鼓')
  ids.toggleKeys.send()
  assert.equal(pad('kick').children[0].textContent,'J')
  let i=0,openHits=0
  for (const n of new R.Challenge(2,album).notes) {
    runTo(zero+n.beat*60/115)
    const drum=R.byId[n.id]
    const block=notes(n.id)[0]
    assert(Math.abs(offset(block))<1e-6)
    if (n.voice==='open') {
      assert.equal(block.children[0].textContent,'S')
      assert(block.children[0].classes.has('open-hat'))
      assert.equal(pad('hat').children[0].textContent,'S')
      assert(ids.upcoming.textContent.includes('開踩鈸'))
      if (!openHits) {
        ids.toggleKeys.send()
        assert.equal(block.children[0].textContent,'開鈸')
        ids.toggleKeys.send()
      }
      if (openHits++%2) touch(35,470)
      else key('KeyS')
      assert.equal(ids.instrument.textContent,'開踩鈸')
      continue
    }
    assert.equal(block.children[0].textContent,drum.key)
    if (i++%2) touch(drum.x,drum.y)
    else key('Key'+drum.key)
  }
  runTo(zero+214.1)
  assert(openHits>1)
  checkFreePlay()
  assert.equal(ids.rank.textContent,'S+')
  assert.equal(ids.finalScore.textContent,'1,000,000')
  assert.equal(stored.best['04tYkKUPPv4|practice|2|115|full'],1000000)
  await ids.share.send()
  assert(shared.includes('1000000') && shared.includes('lilac-drum-game'))
  ids.close.send()
  ids.practice.send()
  runTo(now+.09+4*60/115+.01)
  assert(pad('hat').classes.has('on-beat') && lane('kick').classes.has('on-beat'))
  runTo(now+.16)
  assert(!notes('crash').length && !pad('hat').classes.has('on-beat'))
  assert.equal(ids.verdict.textContent,'漏接')
  runTo(now+4)
  document.hidden=true
  document.send('visibilitychange')
  assert.equal(ids.break.hidden,false)
  const position=ids.bar.value
  const frozen=positions()
  runTo(now+6)
  assert.equal(ids.bar.value,position)
  assert.deepEqual(positions(),frozen)
  ids.resume.send()
  runTo(now+.02)
  assert.notDeepEqual(positions(),frozen)
  runTo(now+44)
  assert.equal(ids.progress.hidden,false)
  assert.equal(ids.mode.textContent,'副歌 1')
  runTo(now+170)
  assert.equal(ids.finalScore.textContent,'0')
  ids.close.send()
  ids.listen.send()
  await flush()
  assert.equal(youtube.opts.videoId,'04tYkKUPPv4')
  assert.equal(youtube.opts.playerVars.playsinline,1)
  assert.equal(youtube.opts.playerVars.autoplay,1)
  assert.equal(youtube.state,1)
  assert.equal(youtube.volume,27)
  assert(Math.abs(drumBus.gain.value/defaultGain-68/95)<1e-8)
  for(let i=0;i<5;i++) { key('KeyA'); runTo(now+.5) }
  assert.equal(ids.bpm.value,120)
  key('KeyB')
  assert.equal(stored.calibrations['iu-lilac|04tYkKUPPv4'].bpm,120)
  assert(Number.isFinite(stored.calibrations['iu-lilac|04tYkKUPPv4'].offset))
  assert(stored.calibrations['iu-lilac|04tYkKUPPv4'].offset>=0)
  assert(stored.calibrations['iu-lilac|04tYkKUPPv4'].offset<.5)
  ids.start.send()
  assert.deepEqual(youtube.seeks,[0])
  assert.equal(ids.bar.max,214)
  assert.equal(ids.mode.textContent,'前奏')
  youtube.stalled=true
  runTo(now+3)
  assert.equal(youtube.state,1)
  assert.equal(youtube.position,0)
  const waiting=positions()
  key('KeyJ')
  assert.equal(ids.verdict.textContent,'')
  runTo(now+1)
  assert.deepEqual(positions(),waiting)
  youtube.missing=true
  youtube.position=.01
  runTo(now+1)
  assert.deepEqual(positions(),waiting)
  youtube.change(3)
  youtube.missing=false
  runTo(now+.25)
  assert.deepEqual(positions(),waiting)
  youtube.change(1)
  frame()
  assert.equal(ids.bar.value,.01)
  runTo(now+.5)
  assert.equal(ids.bar.value,.01)
  youtube.stalled=false
  runTo(now+6)
  youtube.change(3)
  const pos=ids.bar.value
  const buffered=positions()
  runTo(now+4)
  assert.equal(ids.bar.value,pos)
  assert.deepEqual(positions(),buffered)
  youtube.change(1)
  runTo(now+1)
  assert(ids.bar.value>pos)
  assert.notDeepEqual(positions(),buffered)
  youtube.pauseVideo()
  assert(ids.modal.open)
  ids.pauseMix.send()
  assert.equal(ids.mix.hidden,false)
  setSlider('musicVolume',43)
  assert.equal(youtube.volume,43)
  ids.close.send()
  assert.equal(ids.break.hidden,false)
  assert.equal(youtube.state,2)
  ids.resume.send()
  runTo(now+1)
  assert.equal(youtube.state,1)
  youtube.position+=5
  runTo(now+.1)
  assert.equal(ids.progress.hidden,true)
  checkFreePlay()
  youtube.fire('onError',150)
  assert(ids.playerMsg.textContent.includes('不允許'))
  assert(ids.player.hidden)
  ids.songsBtn.send()
  ids.songs.children[1].send()
  await flush()
  assert.equal(ids.songName.textContent,'Blueming')
  assert(ids.external.href.endsWith('I0_ZXHzKysc'))
  assert.equal(ids.bpm.value,106)
  ids.listen.send()
  await flush()
  assert.equal(youtube.opts.videoId,'I0_ZXHzKysc')
  assert.equal(youtube.volume,43)
  ids.version.send()
  ids.listen.send()
  await flush()
  assert.equal(youtube.opts.videoId,'D1PvIWdJ8xo')
  assert.equal(youtube.volume,43)
  ids.version.send()
  ids.listen.send()
  await flush()
  assert.equal(youtube.opts.videoId,'I0_ZXHzKysc')
  ids.clearCalibration.send()
  assert.equal(stored.calibrations['iu-lilac|04tYkKUPPv4'].bpm,120)
  assert.equal(stored.calibrations['iu-blueming|I0_ZXHzKysc'],undefined)
  const reload=JSON.parse(JSON.stringify(stored))
  assert.equal(reload.calibrations['iu-lilac|04tYkKUPPv4'].bpm,120)
  ids.songsBtn.send()
  ids.songs.children[2].send()
  await flush()
  assert.equal(ids.songName.textContent,'Celebrity')
  assert(ids.external.href.endsWith('0-q1KafFCLU'))
  assert.equal(ids.bpm.value,100)
  ids.songsBtn.send()
  ids.songs.children[0].send()
  assert.equal(ids.bpm.value,120)
  ids.clearCalibration.send()
  assert.equal(ids.bpm.value,115)
  assert.equal(stored.calibrations['iu-lilac|04tYkKUPPv4'],undefined)
  console.log('Simulated tracks, drum colors, timing, delay, input, scoring, share, calibration storage, version switching, visibility, IFrame playback, buffering and seeking OK')

  // Start directly from a fresh selection. Do not guess while getDuration() is 0.
  levels[0].send()
  ids.start.send()
  await flush()
  assert.equal(youtube.opts.playerVars.autoplay,0)
  assert.equal(youtube.volume,43)
  youtube.duration=0
  runTo(now+1)
  assert.equal(ids.progress.hidden,true)
  assert.deepEqual(youtube.seeks,[])
  const duration=youtube.duration=217.35
  const plan=R.arrangement('iu-lilac',115,duration)
  const full=new R.Challenge(0,plan)
  runTo(now+.02)
  assert.equal(ids.bar.max,duration)
  assert.deepEqual(youtube.seeks,[0])
  ids.pauseBtn.send()
  runTo(now+3)
  assert.equal(youtube.state,2)
  ids.resume.send()
  const origin=waitForStart()
  for (const n of full.notes) {
    runTo(origin+n.beat*full.interval)
    key('Key'+R.byId[n.id].key)
  }
  runTo(origin+duration-.05)
  assert.equal(ids.progress.hidden,false)
  assert.equal(ids.mode.textContent,'尾奏')
  assert.equal(ids.songTime.textContent,'3:37 / 3:37')
  runTo(origin+duration+.05)
  assert.equal(youtube.state,0)
  assert.equal(ids.result.hidden,false)
  assert.equal(ids.bar.value,duration)
  assert.equal(ids.finalScore.textContent,'1,000,000')
  assert.equal(stat(0),full.notes.length)
  assert.equal(stat(5),full.notes.length)
  assert.equal(stored.best['04tYkKUPPv4|video|0|115|full'],1000000)
  ids.close.send()
  checkFreePlay()

  // A repeated chorus uses the calibrated absolute start and its own denominator.
  youtube.position=12.23
  youtube.playVideo()
  key('KeyB')
  const phase=stored.calibrations['iu-lilac|04tYkKUPPv4'].offset
  const part=new R.Challenge(0,R.arrangement('iu-lilac',115,duration,phase),'chorus2')
  choose('chorus2')
  ids.start.send()
  assert(Math.abs(youtube.seeks.at(-1)-(53*240/115+phase))<1e-8)
  assert.equal(youtube.seeks.at(-1),part.start)
  assert.equal(ids.bar.value,part.start)
  assert.equal(ids.mode.textContent,'副歌 2')
  assert.equal(ids.bar.max,duration)
  const start=waitForStart()
  key('KeyQ')
  runTo(start+part.end-.05)
  assert.equal(ids.progress.hidden,false)
  assert(Math.abs(ids.bar.value-(part.end-.05))<.001)
  runTo(start+part.end+.05)
  assert.equal(youtube.state,2)
  assert.equal(ids.result.hidden,false)
  assert(ids.summary.textContent.includes('副歌 2'))
  assert.equal(stat(0),1)
  assert.equal(stat(2),part.notes.length-1)
  assert.equal(stat(5),part.notes.length)
  const score=Math.round(1000000/part.notes.length)
  assert.equal(ids.finalScore.textContent,score.toLocaleString('en-US'))
  assert.equal(stored.best['04tYkKUPPv4|video|0|115|chorus2'],score)
  assert.equal(stored.best['04tYkKUPPv4|video|0|115|full'],1000000)
  ids.again.send()
  assert.equal(youtube.seeks.at(-1),part.start)
  assert.equal(youtube.seeks.length,3)
  waitForStart()
  youtube.change(3)
  youtube.position+=6
  youtube.change(1)
  checkFreePlay()
  assert.equal(ids.modal.open,false)

  // The longer MV has its own calibration and the same reference downbeats.
  ids.version.send()
  ids.listen.send()
  await flush()
  assert.equal(youtube.opts.videoId,'v7bnOxV4jAc')
  youtube.duration=325
  youtube.position=8.71
  key('KeyB')
  const mvPhase=stored.calibrations['iu-lilac|v7bnOxV4jAc'].offset
  assert.notEqual(mvPhase,phase)
  choose('pre1')
  ids.start.send()
  assert(Math.abs(youtube.seeks[0]-(12*240/115+mvPhase))<1e-8)
  const mvOrigin=waitForStart()
  runTo(mvOrigin+20*240/115+mvPhase+.02)
  assert.equal(ids.result.hidden,false)
  assert.equal(youtube.state,2)
  assert.equal(stored.calibrations['iu-lilac|04tYkKUPPv4'].offset,phase)
  ids.close.send()

  // Custom URLs have a fresh duration, the generic form and the selected tempo.
  ids.songsBtn.send()
  ids.link.value='https://youtu.be/'+sampleId
  await ids.custom.send('submit')
  assert.equal(ids.section.children.length,12)
  assert.equal(ids.section.value,'full')
  ids.bpm.value=128
  ids.bpm.send('change')
  choose('bridge')
  ids.start.send()
  await flush()
  youtube.duration=185.73
  runTo(now+.02)
  const bridge=new R.Challenge(0,R.arrangement('custom',128,185.73),'bridge')
  assert.equal(youtube.opts.videoId,sampleId)
  assert.equal(youtube.volume,43)
  assert.equal(youtube.seeks[0],bridge.start)
  assert.equal(ids.bar.max,185.73)
  assert.equal(ids.mode.textContent,'橋段')
  const customStart=waitForStart()
  runTo(customStart+bridge.end+.1)
  assert.equal(ids.finalScore.textContent,'0')
  assert.equal(stat(2),bridge.notes.length)
  assert.equal(stat(5),bridge.notes.length)
  assert.equal(ids.result.hidden,false)
  console.log('Duration readiness, perfect full song through ENDED, calibrated chorus seek, partial score, replay and custom bridge OK')

  // PLAYING can arrive while the IFrame still reports the pre-seek position.
  ids.again.send()
  youtube.position=5
  runTo(now+2.4)
  assert.equal(youtube.state,1)
  assert.equal(ids.bar.value,bridge.start)
  assert.equal(ids.progress.hidden,false)
  youtube.position=bridge.start
  frame()
  key('KeyJ')
  assert.equal(ids.verdict.textContent,'完美')
  ids.pauseBtn.send()
  ids.quit.send()
  checkFreePlay()

  // A stale duration from the last run must not silently start a new round.
  const seeks=youtube.seeks.length
  youtube.duration=0
  ids.start.send()
  runTo(now+21)
  assert.equal(youtube.seeks.length,seeks)
  assert(ids.playerMsg.textContent.includes('未取得影片長度'))
  assert.equal(ids.startLabel.textContent,'開始挑戰')
  youtube.duration=185.73
  runTo(now+.04)
  checkFreePlay()
  ids.eject.send()
  assert.equal(ids.practice.hidden,false)
  ids.practice.send()
  assert.equal(ids.mode.textContent,'橋段')
  assert.equal(ids.bar.max,185.73)
  assert.equal(ids.bar.value,bridge.start)
  runTo(now+2.1+bridge.end-bridge.start)
  assert.equal(ids.result.hidden,false)
  assert.equal(stat(5),bridge.notes.length)
  console.log('Delayed seek sample, duration timeout and metronome replay of a selected section OK')

  ids.close.send()
  levels[2].send()
  choose('final')
  const final=new R.Challenge(2,R.arrangement('custom',128,185.73),'final')
  const downbeat=now+.09+4*final.interval
  ids.practice.send()
  assert.deepEqual(final.notes.slice(-4).map(n=>n.id),['snare','tom1','tom2','floor'])
  for (const n of final.notes) {
    runTo(downbeat+n.beat*final.interval)
    assert.equal(ids.progress.hidden,false)
    key('Key'+(n.voice==='open'?'S':R.byId[n.id].key))
  }
  runTo(downbeat+final.beats*final.interval+.01)
  assert.equal(ids.result.hidden,false)
  assert.equal(stat(0),final.notes.length)
  assert.equal(stat(2),0)
  assert.equal(ids.finalScore.textContent,'1,000,000')
  console.log('Advanced section with open hats, two-note chords and the last sixteenth of the fill OK')

  // Play through soft subdivisions and alternating triplets with keyboard input.
  for (const songKey of ['iu-celebrity','blackpink-how-you-like-that']) {
    const index=S.list.findIndex(s=>s.key===songKey)
    const {bpm}=S.list[index]
    ids.close.send()
    ids.songsBtn.send()
    ids.songs.children[index].send()
    choose('chorus1')
    const plan=R.arrangement(songKey,bpm,R.practiceDuration(songKey,bpm))
    const chorus=new R.Challenge(2,plan,'chorus1')
    const firstBeat=now+.09+4*chorus.interval
    ids.practice.send()
    for (const n of chorus.notes) {
      runTo(firstBeat+n.beat*chorus.interval)
      key('Key'+R.byId[n.id].key)
      assert.equal(velocities.at(-1),.95*(n.velocity??1))
    }
    runTo(firstBeat+chorus.beats*chorus.interval+.01)
    assert.equal(stat(0),chorus.notes.length)
    assert.equal(ids.finalScore.textContent,'1,000,000')
  }
  // An older save has no music preference. Preserve its drum level and scores.
  delete stored.prefs.musicVolume
  loadGame()
  assert.equal(ids.musicVolume.value,35)
  assert.equal(ids.volume.value,68)
  assert.equal(stored.best['04tYkKUPPv4|practice|2|115|full'],1000000)
  console.log('Live soft hats, triplet scoring and legacy mix preferences OK')
}
async function localExercise() {
  stored=youtube=undefined
  const before=requests
  loadGame()
  const near=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b)
  const last=()=>backing.at(-1)
  const file=(name,duration)=>({name,size:15000,lastModified:104,
    arrayBuffer:async()=>new Float64Array([duration]).buffer})
  const open=f=>{
    ids.localFile.files=[f]
    return ids.localFile.send('change')
  }
  const preset=key=>{
    ids.localSong.value=key
    ids.localSong.send('change')
  }
  assert.equal(ids.localPanel.hidden,false)
  assert.equal(ids.videoPanel.hidden,true)
  assert.equal(ids.localSong.children.length,S.list.length+1)
  ids.start.send()
  assert(ids.localFile.clicked && !youtube)
  assert.equal(musicBus.context,drumBus.context)
  assert.equal(musicBus.gain.value,.35)
  assert.equal(drumBus.gain.value,.95*.66)
  await open(file('broken.mp3',0))
  assert.match(ids.playerMsg.textContent,/無法解碼/)
  assert(ids.preview.hidden)

  // A slower file read must never replace the more recent selection.
  let resolve
  const stale=open({name:'old.wav',arrayBuffer:()=>new Promise(r=>{resolve=r})})
  assert(ids.start.disabled)
  const duration=216.375
  const current=file('private.m4a',duration)
  await open(current)
  resolve(new Float64Array([20]).buffer)
  await stale
  assert.equal(ids.fileName.textContent,current.name)
  assert.equal(ids.localSeek.max,duration)
  assert(!ids.start.disabled && !ids.preview.hidden)
  for (const song of S.list) {
    preset(song.key)
    assert.equal(ids.bpm.value,song.bpm)
    assert.equal(ids.section.children.length,R.form(song.key).length+1)
  }
  preset('iu-lilac')
  ids.localPlay.send()
  const preview=last()
  assert.equal(preview.output,musicBus)
  assert.equal(preview.context,drumBus.context)
  assert.equal(preview.duration,duration)
  for (const value of [1,0,100,35]) {
    setSlider('musicVolume',value)
    assert.equal(preview.output.gain.value,value/100)
    assert.equal(drumBus.gain.value,.95*.66)
  }
  runTo(now+.8)
  near(ids.localSeek.value,.8)
  ids.localPlay.send()
  assert(preview.stopped && preview.disconnected)
  const lead=2.35
  ids.localSeek.value=lead
  ids.localSeek.send('input')
  ids.align.send()
  assert.equal(+ids.localCue.value,lead)
  ids.localCue.value=duration
  ids.localCue.send('change')
  assert.equal(+ids.localCue.value,lead)
  ids.localCue.value='2.13'
  ids.localCue.send('change')
  assert.match(ids.bpmInfo.textContent,/2\.13/)
  ids.localCue.value=String(lead)
  ids.localCue.send('change')
  assert(!JSON.stringify(stored).includes(current.name))
  assert(Object.values(stored.calibrations).some(v=>v.offset===lead))
  preset('iu-blueming')
  preset('iu-lilac')
  assert.match(ids.bpmInfo.textContent,/2\.35/)
  console.log('Local-only file selection, decode errors, presets, first beat, shared context and 0–100% gain OK')

  choose('chorus2')
  const part=new R.Challenge(0,R.arrangement('iu-lilac',115,duration,lead),'chorus2')
  const clicks=sounds.length
  const count=now+.09
  ids.start.send()
  const chorus=last()
  near(chorus.offset,53*240/115+lead)
  near(chorus.duration,part.end-part.start)
  near(chorus.when,count+4*part.interval)
  assert.equal(sounds.length-clicks,4)
  for (let i=0;i<4;i++) near(sounds[clicks+i],count+i*part.interval)
  assert.equal(ids.bar.max,duration)
  assert.equal(ids.bar.value,part.start)
  assert(ids.localSong.disabled && ids.youtubeMode.disabled)
  runTo(chorus.when-.03)
  key('KeyJ')
  assert.equal(ids.verdict.textContent,'')
  assert(offset(notes('kick')[0])<0)
  runTo(chorus.when)
  near(offset(notes('kick')[0]),0)
  key('KeyJ')
  key('KeyQ')
  assert.equal(ids.verdict.textContent,'完美')
  runTo(now+.2)
  const frozen=positions()
  // Wall time advances, the audio device clock does not.
  now+=3
  audioLag+=3
  frame()
  near(ids.bar.value,part.start+.2)
  assert.deepEqual(positions(),frozen)
  const retired=chorus.onended
  ids.pauseBtn.send()
  assert(chorus.stopped)
  runTo(now+1)
  ids.resume.send()
  const resumed=last()
  near(resumed.offset,part.start+.2)
  near(resumed.duration,part.end-resumed.offset)
  retired()
  assert.equal(ids.progress.hidden,false)
  runTo(resumed.end+audioLag-.01)
  assert.equal(ids.progress.hidden,false)
  runTo(resumed.end+audioLag+.01)
  assert.equal(ids.result.hidden,false)
  assert.equal(ids.bar.value,part.end)
  assert.equal(stat(0),2)
  assert.equal(stat(5),part.notes.length)
  ids.again.send()
  near(last().offset,part.start)
  runTo(now+.3)
  const remaining=last().when-last().context.currentTime
  ids.pauseBtn.send()
  assert(last().stopped)
  runTo(now+2)
  ids.resume.send()
  near(last().when-last().context.currentTime,remaining)
  near(last().offset,part.start)
  ids.pauseBtn.send()
  ids.quit.send()
  assert(last().stopped)
  checkFreePlay()
  console.log('Scheduled count-in, calibrated section seek, audio-clock freeze, pause, replay and exact section finish OK')

  choose('full')
  ids.start.send()
  near(last().offset,lead)
  near(last().duration,duration-lead)
  ids.pauseBtn.send()
  ids.quit.send()
  ids.clearCalibration.send()
  const short=7.73
  await open(file('short.wav',short))
  preset('custom')
  ids.bpm.value=120
  ids.bpm.send('change')
  ids.start.send()
  const src=last(),full=new R.Challenge(0,R.arrangement('custom',120,short))
  assert.equal(src.offset,0)
  assert.equal(src.duration,short)
  assert.equal(ids.bar.max,short)
  for (const n of full.notes) {
    runTo(src.when+audioLag+n.beat*full.interval)
    key('Key'+R.byId[n.id].key)
  }
  runTo(src.end+audioLag-.01)
  assert.equal(ids.progress.hidden,false)
  // Fire onended without delivering any more animation frames.
  now=src.end+audioLag+.001
  deliverEnds()
  assert.equal(ids.result.hidden,false)
  assert.equal(ids.bar.value,short)
  assert.equal(ids.finalScore.textContent,'1,000,000')
  assert.equal(stat(0),full.notes.length)
  assert.equal(stat(2),0)
  checkFreePlay()
  ids.again.send()
  now=last().end+audioLag+.001
  frame() // Conversely, the frame can beat the onended event.
  assert.equal(ids.result.hidden,false)
  assert(last().stopped)
  ids.close.send()
  ids.clearFile.send()
  assert(ids.preview.hidden)
  assert.equal(ids.startLabel.textContent,'選擇音檔')
  assert.equal(requests,before)
  assert.equal(youtube,undefined)
  console.log('Custom BPM, real duration, full score, both end paths and zero network requests for local playback OK')

  // Switching sources retires the old player without mixing the two clocks.
  await open(file('preview.mp3',120))
  preset('iu-eight')
  ids.localPlay.send()
  const previous=last()
  ids.youtubeMode.send()
  assert(previous.stopped && previous.disconnected)
  ids.listen.send()
  await flush()
  assert.equal(youtube.state,1)
  ids.localMode.send()
  assert(youtube.destroyed)
  assert.equal(ids.localSong.value,'iu-eight')
  assert.equal(ids.bpm.value,120)
  assert.equal(ids.localSeek.max,120)
  ids.practice.send()
  assert.equal(last(),previous)
  assert.equal(ids.bar.max,120)
  ids.pauseBtn.send()
  ids.quit.send()
  console.log('Local and YouTube source switching and pure metronome practice OK')
}
exercise().then(localExercise).catch(err=>{console.error(err);process.exitCode=1})

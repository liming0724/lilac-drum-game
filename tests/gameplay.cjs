'use strict'
// A fake browser clock and a Player-compatible test double. No external requests.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const assert=require('node:assert/strict')
const R=require('../rhythm.js')
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
let now=0,frame,shared,stored,youtube,offline=false
const sounds=[]
class AudioNode {
  connect(dest) { return dest }
  get gain(){return this}
  get pan(){return this}
  get delayTime(){return this}
  get frequency(){return this}
  get playbackRate(){return this}
  setTargetAtTime(){}
  start(t) { assert(t>=now); sounds.push(t) }
  stop(t) { assert(t>=now) }
}
class Context {
  state='suspended'
  get currentTime(){return now}
  resume(){this.state='running';return Promise.resolve()}
  createBuffer(n,length){return {getChannelData:()=>new Float32Array(length)}}
}
for(const type of ['Gain','BufferSource','Delay','WaveShaper','StereoPanner','BiquadFilter']) Context.prototype['create'+type]=()=>new AudioNode()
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
  send(type='click',extra={}) {
    return this.listeners[type]({target:this,button:0,preventDefault(){},...extra})
  }
  showModal(){this.open=true}
  close(){this.open=false}
  getBoundingClientRect(){return {top:25,left:30,width:600,height:385}}
}
const html=read('index.html')
const ids=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]))
for(const k of ['volume','room','delay']) {
  ids[k].min=k==='delay'?-150:0
  ids[k].max=k==='delay'?300:100
}
ids.kit.append(Object.assign(new Element(),{className:'hardware'}))
ids.listen.append(...['span','use'].map(t=>Object.assign(new Element(),{tagName:t.toUpperCase()})))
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
    this.state=-1
    this.rate=1
    queueMicrotask(()=>this.fire('onReady'))
  }
  getCurrentTime(){return this.position}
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
  localStorage:{getItem:()=>stored,setItem:(_,s)=>{stored=JSON.parse(s)}},
  requestAnimationFrame:fn=>{frame=fn},
  setTimeout:()=>1,clearTimeout(){},
  fetch:async url=>{
    if (offline) throw Error('offline')
    let json
    if (url.includes('action=parse')) json={parse:{externallinks:['https://youtu.be/'+sampleId]}}
    else if (url.includes('action=query')) json={query:{pages:[{extract:'tempo of 120 beats per minute'}]}}
    else json={title:url.includes(sampleId)?'IU Blueming MV':'IU LILAC MV',author_name:'IU Official'}
    return {ok:true,json:async()=>json}
  }
})
for(const file of ['sound.js','songs.js','rhythm.js','game.js']) vm.runInContext(read(file),ctx,{filename:file})
const key=code=>document.send('keydown',{code})
const flush=()=>new Promise(r=>setImmediate(r))
function runTo(end) {
  while (now<end) {
    const step=Math.min(.016,end-now)
    now+=step
    if (youtube?.state===1) youtube.position+=step*youtube.rate
    frame()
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
async function exercise() {
  await flush()
  touch(602,707)
  assert.equal(ids.instrument.textContent,'大鼓')
  touch(982,216)
  assert.equal(ids.instrument.textContent,'節奏鈸 · 鈸帽')
  key('KeyS')
  key('KeyD')
  assert.equal(sounds.length,4)
  ids.settingsBtn.send()
  ids.volume.value=68
  ids.volume.send('input')
  ids.close.send()
  assert.equal(stored.prefs.volume,68)
  // Two lanes, including a delay adjustment and a second run with six lanes.
  ids.delay.value=120
  ids.delay.send('input')
  ids.start.send()
  assert.deepEqual(lanes().map(l=>l['data-drum']),['snare','kick'])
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
  ids.start.send()
  assert.equal(lanes().length,6)
  runTo(now+2.25)
  assert.equal(notes('hat').length,3)
  assert(!lane('ride'))
  ids.pauseBtn.send()
  ids.quit.send()
  checkFreePlay()
  levels[2].send()
  ids.start.send()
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
  assert.equal(offset(notes('kick')[0]),offset(notes('crash')[0]))
  assert(pad('kick').classes.has('next') && pad('crash').classes.has('next'))
  assert(notes('hat').length>1)
  assert(offset(notes('hat')[0])>offset(notes('hat')[1]))
  ids.toggleKeys.send()
  assert.equal(notes('kick')[0].children[0].textContent,'大鼓')
  assert.equal(pad('kick').children[0].textContent,'大鼓')
  ids.toggleKeys.send()
  assert.equal(pad('kick').children[0].textContent,'J')
  let i=0
  for (const n of R.exercise(2)) {
    runTo(zero+n.beat*60/115)
    const drum=R.byId[n.id]
    const block=notes(n.id)[0]
    assert(Math.abs(offset(block))<1e-6)
    assert.equal(block.children[0].textContent,drum.key)
    if (i++%2) touch(drum.x,drum.y)
    else key('Key'+drum.key)
  }
  runTo(zero+64*60/115+.1)
  checkFreePlay()
  assert.equal(ids.rank.textContent,'S+')
  assert.equal(ids.finalScore.textContent,'1,000,000')
  assert.equal(stored.best['2-115'],1000000)
  await ids.share.send()
  assert(shared.includes('1000000') && shared.includes('lilac-drum-game'))
  ids.close.send()
  ids.start.send()
  runTo(now+.09+4*60/115+.01)
  assert(pad('crash').classes.has('on-beat') && lane('kick').classes.has('on-beat'))
  runTo(now+.16)
  assert(!notes('crash').length && !pad('crash').classes.has('on-beat'))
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
  assert.equal(ids.finalScore.textContent,'0')
  ids.close.send()
  ids.listen.send()
  await flush()
  assert.equal(youtube.opts.videoId,'04tYkKUPPv4')
  assert.equal(youtube.opts.playerVars.playsinline,1)
  assert.equal(youtube.state,1)
  for(let i=0;i<5;i++) { key('KeyA'); runTo(now+.5) }
  assert.equal(ids.bpm.value,120)
  key('KeyB')
  assert.equal(stored.calibrations['iu-lilac|04tYkKUPPv4'].bpm,120)
  assert(Number.isFinite(stored.calibrations['iu-lilac|04tYkKUPPv4'].offset))
  assert(stored.calibrations['iu-lilac|04tYkKUPPv4'].offset>=0)
  assert(stored.calibrations['iu-lilac|04tYkKUPPv4'].offset<.5)
  ids.start.send()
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
  ids.version.send()
  ids.listen.send()
  await flush()
  assert.equal(youtube.opts.videoId,'D1PvIWdJ8xo')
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
}
exercise().catch(err=>{console.error(err);process.exitCode=1})

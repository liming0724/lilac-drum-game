// Headless integration exercise. A virtual clock also lets us verify every scheduled sound.
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const root = path.join(__dirname,'..')
const read = file=>fs.readFileSync(path.join(root,file),'utf8')
const R = require('../rhythm.js')
const S = require('../sound.js')
let now = 0, currentFrame, interval, shared, stored
const sounds = []
class AudioNode {
  connect(to) { return to }
  disconnect() {}
  setTargetAtTime(v,t) { assert(Number.isFinite(v) && Number.isFinite(t)) }
  setValueAtTime(v,t) { this.setTargetAtTime(v,t) }
  linearRampToValueAtTime(v,t) { this.setTargetAtTime(v,t) }
  get gain() { return this }
  get pan() { return this }
  get playbackRate() { return this }
  start(t) {
    assert(t>=now-1e-7,'late scheduling: '+(now-t))
    sounds.push(t)
  }
  stop(t) { assert(t>now) }
}
class AudioContext {
  state = 'suspended'
  get currentTime() { return now }
  resume() { this.state = 'running' }
  createBuffer(ch,n,rate) { return { duration:n/rate, getChannelData:()=>new Float32Array(n) } }
  createGain() { return new AudioNode() }
  createWaveShaper() { return new AudioNode() }
  createBufferSource() { return new AudioNode() }
  createStereoPanner() { return new AudioNode() }
}
class Element {
  listeners = {}
  children = []
  style = {}
  classList = {
    add() {}, remove() {}, toggle() {}
  }
  textContent = ''
  clientHeight = 500
  setAttribute(k,v) { this[k] = v }
  addEventListener(name,fn) { this.listeners[name]=fn }
  dispatch(name='click',extra={}) {
    return this.listeners[name]({target:this,button:0,timeStamp:now*1000,preventDefault(){},...extra})
  }
  focus() {}
  scrollIntoView() {}
  append(el) { this.children.push(el); el.parentElement = this }
  remove() { this.parentElement.children=this.parentElement.children.filter(child=>child!==this) }
  showModal() { this.open=true }
  close() { this.open=false }
  querySelector(sel) { return this.children.find(el=>'.'+el.className===sel) }
}
const html = read('index.html')
const ids = {}
for (const [,id] of html.matchAll(/ id="([^"]+)"/g)) {
  assert(!ids[id],'duplicate id '+id)
  ids[id]=new Element()
}
for (const [,file] of (html+read('style.css')).matchAll(/(?:href="|src="|url\(')(\.\/[^"']+)/g)) {
  assert(fs.existsSync(path.join(root,file)),'missing '+file)
}
const list = n=>Array.from({length:n},()=>new Element())
const selectors = { '.pad':list(4), '.lane':list(4), '[data-level]':list(3), '#stats dd':list(6), '.verdict':[] }
ids.modal.append(Object.assign(new Element(),{className:'sheet'}))
ids.combo.parentElement=new Element()
const document = Object.assign(new Element(),{
  getElementById:id=>ids[id],
  querySelectorAll:sel=>selectors[sel],
  createElement:()=>new Element()
})
const window = Object.assign(new Element(),{ AudioContext, matchMedia:()=>({matches:false}) })
const context = vm.createContext({
  window, document, console,
  location:{protocol:'https:',href:'https://example.org/lilac-drum-game/'},
  navigator:{clipboard:{writeText:text=>{ shared=text }}},
  performance:{now:()=>now*1000},
  localStorage:{getItem:()=>stored,setItem:(_,v)=>{stored=JSON.parse(v)}},
  requestAnimationFrame:fn=>{ currentFrame=fn; return 1 },
  cancelAnimationFrame:()=>{currentFrame=null},
  setInterval:fn=>{interval=fn;return 2},
  clearInterval:()=>{interval=null},
  setTimeout:()=>1, clearTimeout(){}
})
for (const file of ['rhythm.js','sound.js','game.js']) vm.runInContext(read(file),context,{filename:file})
const key = code=>document.dispatch('keydown',{code,key:code})
function runTo(t) {
  while (now<t) {
    now=Math.min(t,now+.016)
    interval?.()
    currentFrame?.()
  }
}
async function exercise() {
  assert.equal(ids.bestScore.textContent,'0000000')
  await ids.listen.dispatch()
  assert.equal(ids.listenLabel.textContent,'停止')
  runTo(now+.4)
  await ids.listen.dispatch()
  assert.equal(interval,null)
  ids.settingsBtn.dispatch()
  ids.music.value=50
  ids.music.dispatch('input')
  assert.equal(stored.settings.music,50)
  ids.done.dispatch()
  ids.helpBtn.dispatch()
  assert.equal(ids.how.hidden,false)
  ids.gotIt.dispatch()
  const hard = selectors['[data-level]'][2]
  hard.dispatch()
  const before=sounds.length
  await ids.start.dispatch()
  assert.equal(ids.countdown.textContent,'4')
  const zero = now+.055+4*R.beat
  runTo(zero-.5)
  assert(selectors['.lane'].some(lane=>lane.children.some(el=>el.className==='drop')))
  const hardChart = R.chart(2)
  let index = 0
  for (const n of hardChart) {
    runTo(zero+n.time)
    if (index%3===0) key('Key'+R.keys[n.lane].toUpperCase())
    else selectors[index%3===1?'.pad':'.lane'][n.lane].dispatch('pointerdown')
    index++
  }
  runTo(zero+R.length+.05)
  assert.equal(ids.finalScore.textContent,'1000000')
  assert.equal(ids.rank.textContent,'S+')
  assert.equal(stored.best[2],1000000)
  assert.equal(sounds.length-before,4+S.score.length+hardChart.length)
  await ids.share.dispatch()
  assert(shared.includes('1000000') && shared.includes('lilac-drum-game/'))
  ids.back.dispatch()
  assert.equal(ids.bestScore.textContent,'1000000')
  selectors['[data-level]'][1].dispatch()
  assert.equal(ids.bestScore.textContent,'0000000')
  await ids.start.dispatch()
  runTo(now+5)
  document.hidden=true
  document.dispatch('visibilitychange')
  assert.equal(interval,null)
  assert.equal(ids.pause.hidden,false)
  document.hidden=false
  ids.pauseSettings.dispatch()
  ids.done.dispatch()
  assert.equal(ids.pause.hidden,false)
  await ids.resume.dispatch()
  assert.equal(ids.countdown.textContent,'3')
  runTo(now+3)
  key('Space')
  assert.equal(interval,null)
  await ids.retry.dispatch()
  runTo(now+R.length+3)
  assert.equal(ids.finalScore.textContent,'0000000')
  assert.equal(selectors['#stats dd'][3].textContent,269)
  assert.equal(interval,null)
  ids.back.dispatch()
  assert.equal(ids.home.hidden,false)
  console.log('Simulated touch, keys, preview, full song, scheduling, pause, resume, retry, settings, sharing and records OK')
}
exercise().catch(err=>{console.error(err); process.exitCode=1})

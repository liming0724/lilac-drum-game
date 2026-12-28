'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const R=require('../rhythm.js')
const S=require('../songs.js')
const D=require('../sound.js')
const read=file=>fs.readFileSync(path.join(__dirname,'..',file))
const html=read('index.html').toString()
const manifest=JSON.parse(read('manifest.webmanifest'))
assert.equal(manifest.display,'standalone')
assert.equal(manifest.start_url,'./')
const ids=Array.from(html.matchAll(/ id="([^"]+)"/g),m=>m[1])
assert.equal(ids.length,new Set(ids).size)
for (const m of html.matchAll(/href="#(.+?)"/g)) assert(ids.includes(m[1]))
const base=new URL('https://example.github.io/lilac-drum-game/')
const files=Array.from((html+read('style.css')).matchAll(/(?:href="|src="|url\(')(\.\/[^"']+)/g),m=>m[1])
for (const f of [...files,...manifest.icons.map(i=>i.src)]) {
  assert(new URL(f,base).href.startsWith(base.href))
  assert(read(f).length>0)
}
for (const w of [180,192,512]) {
  const data=read('studio/icon-'+w+'.png')
  assert.equal(data.readUInt32BE(16),w)
  assert.equal(data.readUInt32BE(20),w)
}
for (const drum of R.instruments) {
  const {id,x,y,ry}=drum
  assert.equal(R.touch(x,y).drum.id,id)
  const center=y+(id==='kick'?35:ry*.35)
  assert.equal(R.touch(x,center).drum.id,id)
  // The challenge badge spans at most 8% of the 1200-unit kit.
  const radius=1200*.08/2
  for (let i=0;i<360;i++) {
    const a=i*Math.PI/180
    assert.equal(R.touch(x+radius*Math.cos(a),center+radius*Math.sin(a))?.drum.id,id)
  }
  if (id!=='kick') {
    const file=read('studio/'+id+'.webp')
    assert.equal(file.toString('ascii',8,12),'WEBP')
    assert.equal(file.readUIntLE(24,3)+1,2*drum.width)
    assert.equal(file.readUIntLE(27,3)+1,2*drum.height)
  }
}
assert.equal(R.touch(602,710).drum.id,'kick')
assert.equal(R.touch(982,216).voice,'bell')
assert.equal(R.touch(35,470).voice,'open')
assert.equal(R.touch(377,662).voice,'rim')
assert.equal(R.touch(0,0),null)
assert.equal(R.bpm([0,.52,1.04]),null)
assert.equal(R.bpm([0,.5,1,1.5]),120)
assert.equal(R.bpm([0,.5,1,2,2.5,3]),120)
assert.equal(R.bpm([0,1,2,3,4].map(n=>n*60/115)),115)
const laneOrder=[
  ['snare','kick'],
  ['hat','snare','tom1','kick','tom2','floor'],
  ['hat','crash','snare','tom1','splash','kick','tom2','floor','ride']
]
for (const level of [0,1,2]) {
  for (const tempo of [40,115,173,240]) {
    const c=new R.Challenge(level,tempo,1000)
    assert.deepEqual(c.lanes.map(d=>d.id),laneOrder[level])
    assert.deepEqual(c.preview(-R.previewBeats-.01),[])
    assert.deepEqual(c.preview(-R.previewBeats),c.notes.filter(n=>n.beat===0))
    const keys=new Set()
    for (const n of c.notes) {
      const key=n.id+'-'+n.beat
      assert(n.beat>=0 && n.beat<64 && R.byId[n.id] && !keys.has(key))
      keys.add(key)
      const t=c.start+n.beat*c.interval
      c.advance(t)
      const visible=c.preview(c.position(t))
      assert.equal(visible[0],n)
      assert(visible.every(v=>v.beat<=n.beat+R.previewBeats && v.grade===undefined))
      assert.equal(c.hit(n.id,t).grade,0)
      assert(!c.preview(c.position(t)).includes(n))
    }
    assert.equal(c.score,1000000)
    assert.equal(c.rank,'S+')
    assert.equal(c.maxCombo,c.notes.length)
    const idle=new R.Challenge(level,tempo,0)
    assert.equal(idle.advance(64*idle.interval).length,c.notes.length)
    assert.deepEqual(idle.preview(64),[])
    assert.equal(idle.score,0)
  }
  console.log(R.levels[level],R.exercise(level).length,'hits, perfect and idle OK')
}
const chord=new R.Challenge(2,120,0)
assert.deepEqual(chord.preview(0).filter(n=>n.id==='hat').map(n=>n.beat),[.5,1,1.5,2,2.5,3])
assert.equal(chord.hit('kick',0).grade,0)
assert.equal(chord.preview(0)[0].id,'crash')
assert.deepEqual(chord.advance(chord.window+.001).map(n=>n.id),['crash'])
assert.equal(chord.preview(.3)[0].id,'hat')
console.log('Track order, preview boundaries, simultaneous and repeated notes OK')
const c=new R.Challenge(0,115,1)
assert.equal(c.hit('snare',.4),null)
assert.equal(c.hit('kick',1.13).grade,1)
assert.equal(c.hit('kick',1.14).grade,3)
assert.equal(c.extra,1)
assert.equal(c.combo,0)
for (const id of [...Object.keys(D.skins),...Object.keys(D.cymbals),'tick']) {
  const pcm=D.render(id)
  assert(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<1))
  assert(pcm.some(x=>Math.abs(x)>.2))
  assert(Math.abs(pcm.at(-1))<1e-6)
}
assert.equal(S.videoId(S.watch(S.list[0].id)),S.list[0].id)
assert.deepEqual(S.list.map(s=>s.id),[
  '04tYkKUPPv4','I0_ZXHzKysc','0-q1KafFCLU','JleoAppaxi0',
  'TgOu00Mf3kI','eOGHYnhEABA','VFo2Y_DqGTk'
])
assert.deepEqual(S.list.map(s=>s.bpm),[115,106,100,101,120,114,130])
assert.equal(S.list[0].mvId,'v7bnOxV4jAc')
assert.equal(S.list[1].mvId,'D1PvIWdJ8xo')
assert.equal(S.list[5].mvId,'gdZLi9oWNZg')
assert.equal(S.list[6].mvId,'ioNng23DkIM')
assert(!S.list[2].audioId && !S.list[3].audioId && !S.list[4].audioId)
assert.equal(S.videoId('https://youtu.be/v7bnOxV4jAc?t=2'),'v7bnOxV4jAc')
for (const s of ['https://fake.youtube.com/watch?v=v7bnOxV4jAc','https://youtu.be/short','javascript:alert(1)']) assert.equal(S.videoId(s),'')
assert.equal(S.tempo('A tempo of 120 beats per minute.'),120)
assert.equal(S.tempo('Released in 1997; 180 charts'),null)
assert.equal(S.tempo('120 bpm and 90 BPM'),null)
const fixture={title:'IU LILAC MV',channel:'IU Official'}
assert(S.matches(S.list[0],fixture))
assert(!S.matches(S.list[0],{...fixture,title:'IU LILAC MV reaction'}))
assert(!S.matches(S.list[0],{...fixture,channel:'fan channel'}))
assert(!S.matches(S.list[1],fixture))
console.log('PWA paths, images, hit regions, scoring, tap tempo, 13 generated sounds and metadata filters OK')

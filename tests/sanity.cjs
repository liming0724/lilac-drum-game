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
  ['crash','snare','kick'],
  ['hat','crash','snare','tom1','kick','tom2','floor'],
  ['hat','crash','snare','tom1','splash','kick','tom2','floor','ride']
]
const lilac=['intro','verse1','pre1','chorus1','post1','verse2','pre2','chorus2','post2','bridge','final','post3','outro']
const pop=lilac.filter(id=>id!=='post2' && id!=='post3')
const album=R.arrangement('iu-lilac',115,214)
assert.deepEqual(album.sections.map(s=>(s.to-s.from)/4).slice(0,-1),[4,12,8,8,8,8,8,8,8,8,8,8])
assert(Math.abs(album.beats-214*115/60)<1e-9)
assert.throws(()=>R.arrangement('custom',120,0),RangeError)
assert.throws(()=>new R.Challenge(0,album,'unknown'),RangeError)
for (const {key,bpm} of [...S.list,{key:'custom',bpm:162}]) {
  for (const duration of [187.35,214,267.123]) {
    const plan=R.arrangement(key,bpm,duration,.23)
    assert.deepEqual(plan.sections.map(s=>s.id),key==='iu-lilac'?lilac:pop)
    const full=new R.Challenge(2,plan)
    assert.equal(full.seekTime,0)
    assert.equal(full.start,.23)
    assert.equal(full.end,duration)
    assert(Math.abs(full.position(duration)-full.beats)<1e-8)
    assert(full.beats>64 && full.beats-full.notes.at(-1).beat<2)
    let end=0
    const joined=[]
    for (const s of plan.sections) {
      assert.equal(s.from%4,0)
      assert.equal(s.start,end)
      assert(s.end>s.start)
      assert.equal(full.sectionAt(s.start).id,s.id)
      assert.equal(full.sectionAt(s.end-1e-6).id,s.id)
      const single=new R.Challenge(2,plan,s.id)
      assert.equal(single.seekTime,s.start)
      assert.equal(single.end,s.end)
      assert.equal(single.start,s.from*plan.interval+plan.offset)
      assert.equal(single.notes[0].beat,0)
      for (const n of single.notes) {
        assert(n.beat<single.beats)
        joined.push({beat:n.beat+s.from,id:n.id})
      }
      end=s.end
    }
    assert.equal(end,duration)
    assert.deepEqual(joined,full.notes)
  }
}
for (const duration of [.1,3.1,7,12.225,24,50]) {
  for (const tempo of [40,115,240]) {
    const plan=R.arrangement('custom',tempo,duration,.12)
    for (const part of plan.sections) {
      const c=new R.Challenge(2,plan,part.id)
      assert(c.notes.length>0 && c.notes.every(n=>n.beat>=0 && n.beat<c.beats))
    }
  }
}
console.log('Exact media end, gapless section selection, calibrated chart slices and short clips OK')
for (const level of [0,1,2]) {
  const density=id=>{
    const c=new R.Challenge(level,album,id)
    return c.notes.length/c.beats
  }
  assert(density('intro')<density('verse1'))
  assert(density('verse1')<density('pre1') && density('pre1')<density('chorus1'))
  assert(density('bridge')<density('verse1'))
  for (const id of ['chorus1','chorus2','final']) {
    assert(new R.Challenge(level,album,id).notes.some(n=>n.id==='crash'))
  }
  for (const id of lilac.filter(id=>id!=='final')) assert(density('final')>density(id))
  if (level>0) {
    for (const s of album.sections.slice(0,-1)) {
      const part=new R.Challenge(level,album,s.id)
      const fill=part.notes.filter(n=>['tom1','tom2','floor'].includes(n.id))
      assert(fill.length>0 && fill.every(n=>n.beat>=part.beats-2))
    }
  }
  for (const tempo of [40,115,173,240]) {
    const plan=R.arrangement('iu-lilac',tempo,214,.14)
    const c=new R.Challenge(level,plan)
    assert.deepEqual(c.lanes.map(d=>d.id),laneOrder[level])
    assert.deepEqual(c.preview(-R.previewBeats-.01),[])
    assert.deepEqual(c.preview(-R.previewBeats),c.notes.filter(n=>n.beat===0))
    const keys=new Set(),simultaneous=new Map()
    for (const n of c.notes) {
      const key=n.id+'-'+n.beat
      assert(n.beat>=0 && n.beat<c.beats && R.byId[n.id] && !keys.has(key))
      keys.add(key)
      simultaneous.set(n.beat,(simultaneous.get(n.beat)||0)+1)
      assert(simultaneous.get(n.beat)<=(level===0?1:2))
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
    const idle=new R.Challenge(level,plan)
    assert.equal(idle.advance(idle.end).length,c.notes.length)
    assert.deepEqual(idle.preview(idle.beats),[])
    assert.equal(idle.score,0)
  }
  console.log(R.levels[level],new R.Challenge(level,album).notes.length,'hits, perfect and idle OK')
}
const chord=new R.Challenge(2,album,'chorus1')
assert.deepEqual(chord.preview(0).filter(n=>n.id==='hat').map(n=>n.beat),[.5,1,1.5,2,2.5,3])
assert.equal(chord.hit('kick',chord.start).grade,0)
assert.equal(chord.preview(0)[0].id,'crash')
assert.deepEqual(chord.advance(chord.start+chord.window+.001).map(n=>n.id),['crash'])
assert.equal(chord.preview(.3)[0].id,'hat')
console.log('Track order, preview boundaries, simultaneous and repeated notes OK')
const c=new R.Challenge(0,album,'bridge')
assert.equal(c.hit('snare',c.start-.6),null)
assert.equal(c.hit('kick',c.start+.13).grade,1)
assert.equal(c.hit('kick',c.start+.14).grade,3)
assert.equal(c.extra,1)
assert.equal(c.combo,0)
assert.equal(c.hit('kick',c.end),null)
c.advance(Infinity)
assert.equal(c.score,Math.round(10000*(65-25)/c.notes.length))
assert.deepEqual(c.counts,[0,1,c.notes.length-1])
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

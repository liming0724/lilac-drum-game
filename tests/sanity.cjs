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
  ['hat','crash','snare','kick','floor'],
  ['hat','crash','snare','tom1','splash','kick','tom2','floor','ride']
]
const lilac=['intro','verse1','pre1','chorus1','post1','verse2','pre2','chorus2','post2','bridge','final','post3','outro']
const pop=lilac.filter(id=>id!=='post2' && id!=='post3')
const album=R.arrangement('iu-lilac',115,214)
const references=[0,7.6,25.6,41.6,59.2,76.7,94,110.5,128.2,145.5,160.5,178.2,194.8]
const barSeconds=240/115
assert.deepEqual(album.sections.map(s=>s.from/4),[0,4,12,20,28,37,45,53,61,70,77,85,93])
assert.equal(album.sections.at(-1).end,214)
assert.equal(R.practiceDuration('iu-lilac',115),214)
assert.equal(R.practiceDuration('custom',120),200)
for (const [i,section] of album.sections.entries()) {
  const diff=Math.abs(section.start-references[i])
  assert(diff<=barSeconds/2,section.name+' is off by '+diff+' seconds')
  assert.equal(section.from%4,0)
  assert.equal(new R.Challenge(0,album,section.id).seekTime,section.start)
}
for (const [duration,phase] of [[213.5,0],[217.35,.23],[325,.41]]) {
  const plan=R.arrangement('iu-lilac',115,duration,phase)
  assert.equal(plan.sections.at(-1).end,duration)
  for (const [i,s] of plan.sections.entries()) {
    assert.equal(s.from,album.sections[i].from)
    assert.equal(s.start,i?album.sections[i].start+phase:0)
    assert.equal(new R.Challenge(2,plan,s.id).start,album.sections[i].start+phase)
  }
}
console.log('LILAC cues within half a bar, stable across media lengths and shifted by saved phase OK')
assert(Math.abs(album.beats-214*115/60)<1e-9)
assert.throws(()=>R.arrangement('custom',120,0),RangeError)
assert.throws(()=>new R.Challenge(0,album,'unknown'),RangeError)
const tracks=[...S.list,{key:'custom',bpm:162}]
function checkPlayable(c) {
  let previous=-1,maxSimultaneous=0
  const chord=new Set()
  for (const {beat,id} of c.notes) {
    assert(beat>=0 && beat<c.beats && R.byId[id])
    // Twelfths of a beat cover both sixteenths and eighth-note triplets.
    const tick=Math.round(beat*12)
    assert(Math.abs(beat*12-tick)<1e-8 && tick>=previous)
    if (tick!==previous) chord.clear()
    assert(!chord.has(id),'Duplicate '+id+' on beat '+beat)
    chord.add(id)
    maxSimultaneous=Math.max(maxSimultaneous,chord.size)
    previous=tick
  }
  assert(maxSimultaneous>0 && maxSimultaneous<=2,[c.plan.key,c.name,c.level,maxSimultaneous].join(' '))
}
for (const {key,bpm} of tracks) {
  for (const duration of [187.35,214,267.123]) {
    const plan=R.arrangement(key,bpm,duration,.23)
    assert.deepEqual(plan.sections.map(s=>s.id),key==='iu-lilac'?lilac:pop)
    const full=new R.Challenge(2,plan)
    checkPlayable(full)
    assert.equal(full.seekTime,0)
    assert.equal(full.start,.23)
    assert.equal(full.end,duration)
    assert(Math.abs(full.position(duration)-full.beats)<1e-8)
    const release=(full.beats-full.notes.at(-1).beat)*plan.interval
    assert(full.beats>64 && release>=.4-1e-9 && release<.4+2*plan.interval)
    assert.equal(full.notes.at(-1).id,'kick')
    assert.equal(full.notes.at(-1).beat%2,0)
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
        joined.push({...n,beat:n.beat+s.from})
      }
      end=s.end
    }
    assert.equal(end,duration)
    assert.deepEqual(joined,full.notes)
  }
}
for (const {key} of tracks) {
  for (const duration of [.1,3.1,7,12.225,24,50]) {
    for (const tempo of [40,115,240]) {
      const plan=R.arrangement(key,tempo,duration,.12)
      for (const level of [0,1,2]) {
        checkPlayable(new R.Challenge(level,plan))
        for (const part of plan.sections) checkPlayable(new R.Challenge(level,plan,part.id))
      }
    }
  }
}
console.log('Exact media end, gapless section selection, calibrated chart slices and short clips OK')

const backbone=n=>['kick','snare','crash'].includes(n.id)
const toms=['tom1','tom2','floor']
const lilacKicks={
  intro:[1],verse:[1,3],pre:[1,2.5,3],chorus:[1,2,3,4],
  post:[1,3,3.5],bridge:[1],final:[1,2,3,4,4.5],outro:[1,3]
}
function bar(c,start=4) {
  return c.notes.filter(n=>n.beat>=start && n.beat<start+4)
    .map(n=>[Math.round((1+n.beat-start)*12)/12,n.voice||n.id,n.velocity??1])
}
const beatsOf=(line,voice)=>line.filter(x=>x[1]===voice).map(x=>x[0])
const signatures=[new Set(),new Set(),new Set()]
function checkGrooves(plan) {
  const ballad=plan.key==='iu-love-wins-all',trap=plan.key==='blackpink-how-you-like-that'
  for (const level of [0,1,2]) {
    const full=new R.Challenge(level,plan)
    checkPlayable(full)
    const section=id=>new R.Challenge(level,plan,id)
    const density=c=>c.notes.length/c.beats
    const verse=section('verse1'),chorus=section('chorus1')
    assert(density(section('bridge'))<density(verse) && density(verse)<density(chorus),plan.key+' '+level)
    // Compare only note patterns, independent of tempo, title or section lengths.
    signatures[level].add(JSON.stringify([bar(verse),bar(chorus)]))
    const joined=plan.sections.flatMap(s=>section(s.id).notes.map(n=>({...n,beat:n.beat+s.from})))
    assert.deepEqual(joined,full.notes)
  }
  for (const {id,kind} of plan.sections) {
    const parts=[0,1,2].map(level=>new R.Challenge(level,plan,id))
    assert(parts[0].notes.every(backbone))
    for (const c of parts) {
      checkPlayable(c)
      const {level,notes,beats}=c
      assert.deepEqual(notes.filter(backbone),parts[0].notes)
      const accent=kind==='chorus'||kind==='final'
      const splash=level===2 && id==='post1' && !ballad
      assert.deepEqual(notes.filter(n=>n.id==='crash').map(n=>n.beat),accent?[0]:[])
      assert.deepEqual(notes.filter(n=>n.id==='splash').map(n=>n.beat),splash?[0]:[])
      const fillStart=kind==='outro'?Infinity:beats-2
      for (const n of notes) {
        if (n.id==='snare') assert((ballad?[2]:[1,3]).includes(n.beat%4))
        if (toms.includes(n.id)) assert(n.beat>=fillStart)
        if (n.id==='ride') assert(ballad || (level===2 && kind==='post'))
        if (n.id==='hat' && level===1) assert.equal(n.beat%.5,0)
        if (n.voice==='open') {
          assert(level===2 && n.id==='hat')
          assert.equal(n.beat%1,.5)
        }
      }
      if (kind!=='outro') {
        const end=notes.filter(n=>n.beat>=fillStart).map(n=>[n.beat-fillStart,n.id])
        const beforeDrop=trap && (kind==='pre' || kind==='bridge')
        const expected=ballad?[[0,'snare']]:[[0,'kick']]
        if (!beforeDrop) {
          if (!ballad) expected.push([1,'snare'])
          if (level===1) expected.push([1.5,'floor'])
          if (level===2 && ballad) expected.push([1,'tom2'],[1.5,'floor'])
          if (level===2 && !ballad) expected.push([1.25,'tom1'],[1.5,'tom2'],[1.75,'floor'])
        }
        assert.deepEqual(end,expected)
      }
      const reference=bar(c)
      assert.deepEqual(beatsOf(reference,'snare'),ballad?(['intro','bridge'].includes(kind)?[]:[3]):[2,4])
      if (plan.key==='iu-lilac') {
        assert.deepEqual(beatsOf(reference,'kick'),lilacKicks[kind])
        if (level===1 && !['intro','bridge','outro'].includes(kind)) {
          assert.deepEqual(beatsOf(reference,'hat'),[1,1.5,2.5,3,3.5,4.5])
        }
        if (level===2 && accent) assert.deepEqual(beatsOf(reference,'open'),[1.5,2.5,3.5,4.5])
        if (level===2 && kind==='final') assert.equal(beatsOf(reference,'hat').length,10)
        if (level===2 && kind==='pre') assert.equal(beatsOf(reference,'hat').length,12)
        if (level===2 && kind==='post') assert.equal(beatsOf(reference,'ride').length,8)
        if (kind==='bridge') assert.equal(reference.length,3)
      }
      // Trap alternates straight and triplet bars. Ignore opening and ending accents.
      const until=kind==='outro'?notes.at(-1).beat:fillStart
      for (let start=0;start<until;start+=4) {
        const regular=([beat,drum])=>start+beat-1<until &&
          !(start===0 && beat===1 && (accent || splash) && drum!=='kick')
        const expected=trap && accent && start%8===0?bar(c,8):reference
        assert.deepEqual(bar(c,start).filter(regular),expected.filter(regular),id+' bar '+(1+start/4))
      }
    }
  }
}
for (const {key,bpm} of tracks) checkGrooves(R.arrangement(key,bpm,214,.09))
for (const set of signatures) assert.equal(set.size,tracks.length)
console.log('Distinct grooves, section dynamics, accents, fills and max simultaneous <= 2 on every difficulty OK')

// Keep the same calibrated tempo for all songs so selection cannot rely on BPM.
const pattern=(key,id='chorus1')=>bar(new R.Challenge(2,R.arrangement(key,120,210),id))
const offbeats=[1.5,2.5,3.5,4.5]
for (const key of ['iu-lilac','iu-eight','bts-dynamite']) {
  const line=pattern(key)
  assert.deepEqual(beatsOf(line,'open'),offbeats)
  for (const beat of [2,4]) {
    assert.deepEqual(line.filter(n=>n[0]===beat).map(n=>n[1]).sort(),['kick','snare'])
  }
}
const rock=pattern('iu-blueming','verse1')
assert.deepEqual(beatsOf(rock,'kick'),[1,3.5])
assert.deepEqual(beatsOf(rock,'hat'),[1,1.5,2,2.5,3,3.5,4,4.5])
const electro=pattern('iu-celebrity')
assert.deepEqual(beatsOf(electro,'kick'),[1,1.75,2.5,3.5])
assert.equal(beatsOf(electro,'hat').length,16)
assert.equal(electro.filter(([,id,v])=>id==='hat' && v<1).length,12)
assert.deepEqual(beatsOf(pattern('iu-eight'),'kick'),[1,2,3,4])
assert.equal(beatsOf(pattern('iu-eight','verse1'),'hat').length,4)
const ballad=pattern('iu-love-wins-all')
assert.deepEqual(beatsOf(ballad,'kick'),[1])
assert.deepEqual(beatsOf(ballad,'snare'),[3])
assert.deepEqual(ballad.filter(([,id])=>id==='ride').map(n=>n[2]),[.65,.65,.65,.65])
const disco=pattern('bts-dynamite')
assert.deepEqual(beatsOf(disco,'kick'),[1,2,2.5,3,4])
assert.equal(beatsOf(disco,'hat').length,10)
const trap=pattern('blackpink-how-you-like-that')
assert.deepEqual(beatsOf(trap,'kick'),[1,1.75,2.5,3,3.75])
assert.deepEqual(beatsOf(trap,'hat').slice(-3),[4,4+1/3,4+2/3])
assert.deepEqual(pattern('custom'),pattern('unknown'))
assert.deepEqual(beatsOf(pattern('custom','verse1'),'kick'),[1,3])
console.log('Song-specific kicks, open hats, soft sixteenths, half-time ride, trap triplets and pop fallback OK')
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
  for (const tempo of [40,115,173,240]) {
    const plan=R.arrangement('iu-lilac',tempo,214,.14)
    const c=new R.Challenge(level,plan)
    assert.deepEqual(c.lanes.map(d=>d.id),laneOrder[level])
    assert.deepEqual(c.preview(-R.previewBeats-.01),[])
    assert.deepEqual(c.preview(-R.previewBeats),c.notes.filter(n=>n.beat===0))
    checkPlayable(c)
    for (const n of c.notes) {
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
assert.deepEqual(chord.preview(0).filter(n=>n.id==='hat').map(n=>n.beat),[.25,.5,1.25,1.5,1.75,2,2.25,2.5])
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
const samples={}
for (const id of [...Object.keys(D.skins),...Object.keys(D.cymbals),'tick']) {
  const pcm=samples[id]=D.render(id)
  assert(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<1))
  assert(pcm.some(x=>Math.abs(x)>.2))
  assert(Math.abs(pcm.at(-1))<1e-6)
  if (id==='tick') continue
  const [length,hz,decay,,gain]=D.skins[id] || D.cymbals[id]
  assert.equal(pcm.length,Math.ceil(D.rate*length))
  assert(hz>0 && hz<D.rate/2 && decay>0 && length>=5*decay)
  const peak=pcm.reduce((max,x)=>Math.max(max,Math.abs(x)),0)
  assert(Math.abs(peak-gain)<1e-6)
  if (D.cymbals[id]) assert(peak<.45)
}
assert(D.skins.snare[1]>=180 && D.skins.snare[1]<=200)
assert(D.skins.snare[2]>=.03 && D.skins.snare[2]<=.07)
assert(D.skins.kick[1]>=45 && D.skins.kick[1]<=65)
assert(D.cymbals.hat[2]<.04 && D.cymbals.open[2]>.1)
function rms(id,startMs,endMs) {
  const x=samples[id].subarray(startMs*D.rate/1000,endMs*D.rate/1000)
  return Math.sqrt(x.reduce((sum,v)=>sum+v*v,0)/x.length)
}
// Measure the actual PCM. A 100 ms window gives 10 Hz bins without a dependency.
function spectrum(id,maxHz) {
  const out=[]
  const start=D.rate*.015,n=D.rate/10
  for (let hz=0;hz<=maxHz;hz+=10) {
    const step=2*Math.PI*hz/D.rate
    let re=0,im=0
    for (let i=0;i<n;i++) {
      const v=samples[id][start+i]
      re+=v*Math.cos(i*step)
      im+=v*Math.sin(i*step)
    }
    out.push(re*re+im*im)
  }
  return out
}
const dominant=bins=>bins.indexOf(Math.max(...bins))*10
const snare=spectrum('snare',D.rate/2)
const energy=(low,high)=>snare.slice(low/10,high/10).reduce((a,b)=>a+b,0)
const total=energy(0,D.rate/2)
assert(dominant(snare)>=180 && dominant(snare)<=200)
assert(energy(130,260)/total>.35)
assert(energy(1800,8000)/total>.10)
assert(energy(8000,D.rate/2)/total<.08)
assert(rms('snare',0,5)>1.5*rms('snare',20,70))
assert(rms('snare',200,280)<.01)
assert(rms('kick',5,20)>.3 && rms('kick',250,320)<.04)
assert(rms('hat',80,115)<.01 && rms('open',80,115)>.04)
for (const id of ['crash','ride']) assert(rms(id,20,70)<.6*rms('snare',20,70))
const pitches=toms.map(id=>dominant(spectrum(id,250)))
assert(pitches[0]>pitches[1] && pitches[1]>pitches[2])
console.log('Synthesized PCM, snare body and wire bands, transients, tails, tom pitches and balance OK')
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

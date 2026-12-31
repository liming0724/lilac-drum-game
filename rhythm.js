// Original 4/4 drum exercises with song-specific grooves.
const Rhythm = (() => {
  const instruments=[
    // Name, action, key, strike ellipse, image bounds in a common 1200 x 770 space.
    ['大鼓','kick','J',605,511,116,134],
    ['高音通鼓','tom1','W',462,258,132,112,304,122,316,336],
    ['中音通鼓','tom2','R',737,264,144,120,567,120,340,353],
    ['落地鼓','floor','K',904,529,177,151,701,354,406,427],
    ['小鼓','snare','F',377,530,161,140,190,366,374,372],
    ['效果鈸','splash','E',587,100,94,72,485,20,204,180],
    ['節奏鈸','ride','T',982,216,205,171,769,37,426,378],
    ['碎音鈸','crash','Q',222,183,202,160,12,15,420,356],
    ['踩鈸','hat','D',164,468,151,123,5,337,318,282]
  ].map(([name,id,key,x,y,rx,ry,left,top,width,height])=>({name,id,key,x,y,rx,ry,left,top,width,height}))
  const byId=Object.fromEntries(instruments.map(i=>[i.id,i]))
  const byKey=Object.fromEntries(instruments.map(i=>[i.key,i]))
  const levels=['入門','律動','進階']
  function touch(x,y) {
    for (let i=instruments.length-1;i>=0;i--) {
      const drum=instruments[i]
      const r=Math.hypot((x-drum.x)/drum.rx,(y-drum.y)/drum.ry)
      if (r>1.035) continue
      let voice=drum.id
      if (voice==='snare' && r>.91) voice='rim'
      if (voice==='ride' && r<.26) voice='bell'
      if (voice==='hat' && r>.82) voice='open'
      return {drum,voice,r}
    }
    if (x>540&&x<670&&y>382&&y<759) return {drum:byId.kick,voice:'kick',r:.5}
    if (x>131&&x<242&&y>583&&y<734) return {drum:byId.hat,voice:'hat',r:.5}
    return null
  }
  function bpm(taps) {
    const gaps=taps.slice(1).map((v,i)=>v-taps[i]).sort((a,b)=>a-b)
    if (gaps.length<3) return null
    const typical=gaps[Math.floor(gaps.length/2)]
    const kept=gaps.filter(v=>Math.abs(v-typical)<=.16*typical)
    if (kept.length<3) return null
    const value=60*kept.length/kept.reduce((a,b)=>a+b,0)
    return value>=39.5 && value<240.5 ? Math.round(value) : null
  }
  const previewBeats=3
  const names={
    intro:'前奏',verse1:'主歌 1',pre1:'預副歌 1',chorus1:'副歌 1',post1:'副歌後段 1',
    verse2:'主歌 2',pre2:'預副歌 2',chorus2:'副歌 2',post2:'副歌後段 2',
    bridge:'橋段',final:'最後副歌',post3:'副歌後段 3',outro:'尾奏'
  }
  // Supplied reference times in seconds. Quantize each cue independently so
  // that rounding or a longer video cannot move subsequent downbeats.
  const lilacCues={intro:0,verse1:7.6,pre1:25.6,chorus1:41.6,post1:59.2,
    verse2:76.7,pre2:94,chorus2:110.5,post2:128.2,bridge:145.5,final:160.5,
    post3:178.2,outro:194.8}
  const pop={intro:4,verse1:16,pre1:8,chorus1:8,post1:8,verse2:16,pre2:8,
    chorus2:8,bridge:8,final:12,outro:4}
  const popBars=Object.values(pop).reduce((a,b)=>a+b,0)
  function practiceDuration(key,bpm) {
    return key==='iu-lilac'?214:popBars*240/bpm
  }
  function form(key) {
    const anchored=key==='iu-lilac'
    return Object.keys(anchored?lilacCues:pop).map(id=>({
      id,name:names[id],kind:id.replace(/\d$/,''),
      ...(anchored?{cue:lilacCues[id]}:{weight:pop[id]})
    }))
  }
  function arrangement(key,bpm,duration,offset=0) {
    if (!Number.isFinite(duration) || duration<=0 || !Number.isFinite(bpm) || bpm<=0)
      throw new RangeError('A finite duration and tempo are required')
    const interval=60/bpm
    if (offset<0 || offset>=duration || !Number.isFinite(offset)) offset=0
    const beats=(duration-offset)/interval
    let parts=form(key)
    // Short clips can use beat boundaries. Avoid empty, unplayable sections.
    if (beats<parts.length) parts=parts.slice(0,1)
    const step=beats>=4*parts.length?4:1
    const units=Math.floor(beats/step+1e-9)
    let weight=0,from=0
    const sections=parts.map((part,i)=>{
      const next=parts[i+1]
      let to=beats
      if (next) {
        // The saved phase shifts both the notes and the seek point below.
        weight+=part.weight || 0
        const target=next.cue!==undefined ? next.cue/(interval*step) : units*weight/popBars
        const boundary=Math.min(units-(parts.length-i-1),Math.round(target))
        to=Math.max(from+step,boundary*step)
      }
      const start=i===0?0:offset+from*interval
      const end=next?offset+to*interval:duration
      const section={...part,from,to,start,end}
      from=to
      return section
    })
    return {key,sections,duration,interval,offset,beats}
  }

  // Drum positions use beat numbers. Each cymbal group reads "1 e & a".
  // D closed hat, S open hat, T ride. Lowercase strokes are played softly.
  const bar=(kick,cymbals,options)=>({kick,cymbals,...options})
  const silent='----'.repeat(4), quarters='D---'.repeat(4), eighths='D-D-'.repeat(4)
  const light='Dddd'.repeat(4), funk='DDSD'.repeat(4), ride='T-T-'.repeat(4)
  const four=[1,2,3,4], backbeat=[2,4]
  // Leave the backbeats clear on the middle level before the four-on-the-floor chorus.
  const lilacMiddle={middle:'D-D---D-'.repeat(2)}
  const bookends={
    intro:bar([1],quarters),bridge:bar([1],silent),outro:bar([1,3],quarters)
  }
  const generic={
    ...bookends,
    verse:bar([1,3],eighths),
    pre:bar([1,2.5,3],'D-D-DDDD'.repeat(2)),
    chorus:bar([1,2.5,3,3.5],'D-D-D-S-'.repeat(2)),
    post:bar([1,3,3.5],ride),
    final:bar([1,2.5,3,3.5,4.5],'D-D-DDSD'.repeat(2))
  }
  const grooves={
    'iu-lilac':{
      ...bookends,
      verse:bar([1,3],eighths,lilacMiddle),
      pre:bar([1,2.5,3],'D-D-DDDD'.repeat(2),lilacMiddle),
      chorus:bar(four,'DDS-DDSD'.repeat(2)),
      post:bar([1,3,3.5],ride,lilacMiddle),
      final:bar([...four,4.5],funk)
    },
    'iu-blueming':{
      ...bookends,
      verse:bar([1,3.5],eighths),
      pre:bar([1,3,3.5],eighths),
      chorus:bar([1,3.5,4.5],eighths),
      post:bar([1,3.5],ride),
      final:bar([1,2.5,3.5,4.5],'D-D-D-D-D-D-D-S-')
    },
    'iu-celebrity':{
      ...bookends,
      verse:bar([1,2.5,3.75],'D-d-Dddd'.repeat(2)),
      pre:bar([1,1.75,3,3.5],'DdddD-d-'.repeat(2)),
      chorus:bar([1,1.75,2.5,3.5],light),
      post:bar([1,2.5,3.75],'D-d-DdSd'.repeat(2)),
      final:bar([1,1.75,2.5,3.5,4.5],'DdddDdSd'.repeat(2))
    },
    'iu-eight':{
      ...bookends,
      verse:bar([1,2.5],quarters),
      pre:bar([1,2.5,3],'D---D-D-'.repeat(2)),
      chorus:bar(four,'D-S-'.repeat(4)),
      post:bar([1,3,4],'--S-'.repeat(4)),
      final:bar([...four,4.5],'D-S-DDS-'.repeat(2))
    },
    'iu-love-wins-all':{
      snare:[3],endings:['F-------','F-----K-','F---R-K-'],
      intro:bar([1],'t---------------',{snare:[]}),
      verse:bar([1],'t-------'.repeat(2)),
      pre:bar([1],'t-------t---t---'),
      chorus:bar([1],'t---'.repeat(4)),
      post:bar([1],'t-------'.repeat(2),{splash:false}),
      bridge:bar([1],silent,{snare:[]}),
      final:bar([1,4.5],'t---t-t-'.repeat(2)),
      outro:bar([1],'t---------------')
    },
    'bts-dynamite':{
      ...bookends,
      verse:bar(four,'D-D-D-dd'.repeat(2)),
      pre:bar([1,2,3,3.5,4],'D-D-DDSD'.repeat(2)),
      chorus:bar([1,2,2.5,3,4],funk),
      post:bar([1,2.5,3,4],'D-S-DDS-'.repeat(2)),
      bridge:bar([1,3],'--D-'.repeat(4)),
      final:bar([1,2,2.5,3,4,4.5],funk)
    },
    'blackpink-how-you-like-that':{
      ...bookends,
      verse:bar([1,2.75,3.5],'D-d-D---'.repeat(2)),
      pre:bar([1,1.75,3,3.5],light,{rest:true}),
      chorus:bar([1,1.75,2.5,3,3.75],'DDDD'.repeat(4),{triplets:true}),
      post:bar([1,2.75,3.5],'DdddD-d-'.repeat(2)),
      bridge:bar([1],silent,{rest:true}),
      final:bar([1,1.75,2.5,3,3.5,4],'DDDD'.repeat(4),{triplets:true})
    }
  }
  // Beat 3 leaves space for the pickup. Beat 4 starts the descending fill.
  const endings=['J---F---','J---F-K-','J---FWRK']
  function exercise(level,sections,interval,key) {
    const groove=Object.hasOwn(grooves,key)?grooves[key]:generic
    const notes=[]
    function add(beat,key) {
      if (key==='-') return
      // Both articulations use the existing hat lane and hit region.
      if (key==='S') notes.push({beat,id:'hat',voice:'open'})
      else if (key==='d' || key==='t') notes.push({beat,id:byKey[key.toUpperCase()].id,velocity:.65})
      else notes.push({beat,id:byKey[key].id})
    }
    for (const {id,kind,from,to} of sections) {
      const {kick,snare=groove.snare || backbeat,cymbals,middle=cymbals,triplets,rest,splash=true}=groove[kind]
      const length=to-from,base=from-sections[0].from
      const crash=kind==='chorus'||kind==='final'
      const fill=kind!=='outro' && length%4===0
      const ending=(groove.endings || endings)[level]
      // Release the last downbeat on 1 or 3 and let it ring to the media end.
      const stop=kind==='outro'?Math.max(0,2*Math.floor((length-.4/interval)/2)):Infinity
      for (let step=0;step/4<length;step++) {
        const t=step/4,slot=step%16
        // Leave a full beat of silence before a drop, including the usual fill.
        if (rest && length>1 && t>=length-1) break
        if (t===stop) {
          add(base+t,'J')
          break
        }
        if (fill && t>=length-2) {
          add(base+t,ending[slot-8])
          continue
        }
        // On beat four of alternate trap bars replace four hats with three.
        const triplet=triplets && level===2 && step%32>=28
        if (triplet && slot===15) continue
        const beat=base+(triplet?Math.floor(t)+(slot-12)/3:t)
        const bass=kick.includes(1+slot/4),snareHit=snare.includes(1+slot/4)
        if (bass) add(beat,'J')
        if (snareHit) add(beat,'F')
        // Only one cymbal can occupy the remaining hand, even on an accent.
        if (bass && snareHit) continue
        if (t===0 && crash) add(beat,'Q')
        else if (t===0 && level===2 && id==='post1' && splash) add(beat,'E')
        else if (level===2) add(beat,cymbals[slot])
        else if (level===1 && slot%2===0 && middle[slot]!=='-') {
          add(beat,middle[slot]==='t'?'t':'D')
        }
      }
    }
    return notes
  }
  class Challenge {
    constructor(level,plan,scope='full') {
      this.plan=plan
      this.sections=scope==='full'?plan.sections:plan.sections.filter(s=>s.id===scope)
      if (!this.sections.length) throw new RangeError('Unknown section')
      const first=this.sections[0]
      this.name=scope==='full'?'整首歌曲':first.name
      this.seekTime=first.start
      this.start=plan.offset+first.from*plan.interval
      this.end=this.sections.at(-1).end
      this.beats=this.sections.at(-1).to-first.from
      this.interval=plan.interval
      this.notes=exercise(level,this.sections,this.interval,plan.key)
      // Keep the kit's drawing and hit-test order intact. Tracks follow the kit from left to right.
      this.lanes=[...new Set(this.notes.map(n=>byId[n.id]))].sort((a,b)=>a.x-b.x)
      this.level=level
      this.combo=this.maxCombo=this.points=this.extra=this.cursor=0
      this.counts=[0,0,0]
      this.window=Math.min([.19,.155,.132][level],this.interval*.45)
    }
    get score() { return Math.max(0,Math.round(10000*(this.points-this.extra*25)/this.notes.length)) }
    get rank() {
      return this.score===1000000?'S+':this.score>=950000?'S':this.score>=850000?'A':this.score>=700000?'B':'C'
    }
    position(now) { return (now-this.start)/this.interval }
    sectionAt(now) { return this.sections.find(s=>now<s.end) || this.sections.at(-1) }
    preview(pos) {
      const notes=[]
      for (let i=this.cursor;i<this.notes.length;i++) {
        const n=this.notes[i]
        if (n.beat>pos+previewBeats) break
        if (n.grade===undefined) notes.push(n)
      }
      return notes
    }
    finish(note,grade) {
      note.grade=grade
      this.points+=[100,65,0][grade]
      this.combo=grade===2?0:this.combo+1
      this.maxCombo=Math.max(this.combo,this.maxCombo)
      this.counts[grade]++
    }
    advance(now) {
      const misses=[]
      while (this.cursor<this.notes.length) {
        const n=this.notes[this.cursor]
        if (n.grade===undefined) {
          if (now-this.start-n.beat*this.interval<=this.window) break
          this.finish(n,2)
          misses.push(n)
        }
        this.cursor++
      }
      return misses
    }
    hit(id,now) {
      this.advance(now)
      let found, dt=Infinity
      for (let i=this.cursor;i<this.notes.length;i++) {
        const n=this.notes[i]
        const error=now-this.start-n.beat*this.interval
        if (error < -this.window) break
        if (n.grade===undefined && n.id===id && Math.abs(error)<Math.abs(dt)) {
          found=n
          dt=error
        }
      }
      if (found) {
        const grade=Math.abs(dt)<=this.window*.45 ? 0:1
        this.finish(found,grade)
        return {grade,dt,velocity:found.velocity ?? 1}
      }
      if (now<this.start || now>=this.end || this.position(now)>=this.notes.at(-1).beat+this.window/this.interval) return null
      this.combo=0
      this.extra++
      return {grade:3}
    }
  }
  return {instruments,byId,byKey,touch,bpm,levels,previewBeats,form,practiceDuration,arrangement,Challenge}
})()
if (typeof module!=='undefined') module.exports=Rhythm

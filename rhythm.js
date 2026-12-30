// Original 4/4 drum exercises. Only the form and playback clock are song-specific.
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
    return {sections,duration,interval,offset,beats}
  }

  // One repeating 4/4 bar per section. Kicks use musical beat numbers.
  // Each group of four cymbal slots reads "1 e & a" (D closed, S open, T ride).
  const grooves={
    intro:  {kick:[1],             cymbals:'D---'.repeat(4)},
    verse:  {kick:[1,3],           cymbals:'D-D-'.repeat(4)},
    pre:    {kick:[1,2.5,3],       cymbals:'D-D-DDDD'.repeat(2)},
    chorus: {kick:[1,2,3,4],       cymbals:'DDS-'.repeat(4)},
    post:   {kick:[1,3,3.5],       cymbals:'T-T-'.repeat(4)},
    bridge: {kick:[1],             cymbals:'----'.repeat(4)},
    final:  {kick:[1,2,3,4,4.5],   cymbals:'DDSD'.repeat(4)},
    outro:  {kick:[1,3],           cymbals:'D---'.repeat(4)}
  }
  // Beat 3 leaves space for the pickup. Beat 4 starts the descending fill.
  const endings=['J---F---','J---F-K-','J---FWRK']
  function exercise(level,sections,interval) {
    const notes=[]
    function add(beat,key) {
      if (key==='-') return
      // Both articulations use the existing hat lane and hit region.
      if (key==='S') notes.push({beat,id:'hat',voice:'open'})
      else notes.push({beat,id:byKey[key].id})
    }
    for (const {id,kind,from,to} of sections) {
      const {kick,cymbals}=grooves[kind]
      const length=to-from,base=from-sections[0].from
      const crash=kind==='chorus'||kind==='final'
      const fill=kind!=='outro' && length%4===0
      // Release the last downbeat on 1 or 3 and let it ring to the media end.
      const stop=kind==='outro'?Math.max(0,2*Math.floor((length-.4/interval)/2)):Infinity
      for (let step=0;step/4<length;step++) {
        const t=step/4,beat=base+t,slot=step%16
        if (t===stop) {
          add(beat,'J')
          break
        }
        if (fill && t>=length-2) {
          add(beat,endings[level][slot-8])
          continue
        }
        // Sample the same cymbal line at eighths for the middle difficulty.
        // A section accent takes the cymbal hand, never the bass drum.
        if (t===0 && crash) add(beat,'Q')
        else if (t===0 && level===2 && id==='post1') add(beat,'E')
        else if (level===2) add(beat,cymbals[slot])
        else if (level===1 && slot%2===0 && cymbals[slot]!=='-') add(beat,'D')
        if (kick.includes(1+slot/4)) add(beat,'J')
        if (slot===4 || slot===12) add(beat,'F')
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
      this.notes=exercise(level,this.sections,this.interval)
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
        return {grade,dt}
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

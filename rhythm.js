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
  // Relative bar weights. Round cumulative boundaries, leaving the fractional
  // last bar in the outro so that the transport ends at the exact duration.
  const lilac={intro:4,verse1:12,pre1:8,chorus1:8,post1:8,verse2:8,pre2:8,
    chorus2:8,post2:8,bridge:8,final:8,post3:8,outro:6}
  const pop={intro:4,verse1:16,pre1:8,chorus1:8,post1:8,verse2:16,pre2:8,
    chorus2:8,bridge:8,final:12,outro:4}
  function form(key) {
    return Object.entries(key==='iu-lilac'?lilac:pop).map(([id,weight])=>({
      id,name:names[id],kind:id.replace(/\d$/,''),weight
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
    const total=parts.reduce((sum,p)=>sum+p.weight,0)
    let weight=0,from=0
    const sections=parts.map((part,i)=>{
      weight+=part.weight
      const last=i===parts.length-1
      const boundary=Math.min(units-(parts.length-i-1),Math.round(units*weight/total))
      const to=last?beats:Math.max(from+step,boundary*step)
      const start=i===0?0:offset+from*interval
      const end=last?duration:offset+to*interval
      const section={...part,from,to,start,end}
      from=to
      return section
    })
    return {sections,duration,interval,offset,beats}
  }

  // Eighth-note slots for the kick/snare part. The two higher levels layer
  // cymbals and pickups on these phrases, with at most two hits per slot.
  const grooves={
    intro: ['J---F---','J---F-J-','J-F---F-'],
    verse: ['J-F-J-F-','J-F--JF-','J-F-J-FJ','J-F---F-'],
    pre:   ['J-F-J-F-','J-FJ--F-','J-F-JJF-','J-F-J-FF'],
    chorus:['J-F-JJF-','J-FJJ-FJ','JJF-J-F-','J-F-JJFJ'],
    post:  ['J-F--JF-','J-F-J-FJ','J---J-F-','J-FJ--F-'],
    bridge:['J---F---','J---F--J','J---F---','J---F-J-'],
    final: ['JJF-JJFJ','J-FJJJFJ','JJFJJ-FJ','J-FJJJFF'],
    outro: ['J-F-J-F-','J-F---F-','J---F---']
  }
  const fills=[
    ['J-FF','F-JF','F-F-'],
    ['FWRK','F-WK','W-RK'],
    ['FWRK','WFRK','FRWK']
  ]
  function exercise(level,sections,interval) {
    const notes=[]
    const add=(beat,key)=>{ if (key!=='-') notes.push({beat,id:byKey[key].id}) }
    for (const {kind,id,from,to} of sections) {
      const length=to-from,base=from-sections[0].from
      const phrases=grooves[kind]
      const quiet=kind==='bridge'||kind==='intro'
      const loud=kind==='chorus'||kind==='final'
      const last=kind==='final'
      const ending=kind==='outro'
      const second=id.endsWith('2')
      const stop=Math.max(0,Math.floor(length-Math.max(.5,.4/interval)))
      for (let m=0;m*4<length;m++) {
        const part=m*4/length
        const variant=kind==='pre'||ending ? Math.floor(part*phrases.length)
          : (m+(second?2:0)+Math.floor(m/4))%phrases.length
        const line=phrases[variant]
        const accent=loud && m%(last?2:4)===0
        const build=kind==='pre' && part>=.5
        const fill=level>0 && kind==='intro' ? 'F--K'
          : fills[level][kind==='pre'||kind==='bridge'?0:second?2:1]
        for (let i=0;i<8;i++) {
          const t=m*4+i/2,beat=base+t
          if (t>=length) break
          if (ending && t>=stop) {
            if (t===stop) {
              add(beat,'J')
              if (level>0) add(beat,'Q')
            }
            break
          }
          // Only replace the last two beats of a section, never a mid-phrase bar.
          if (!ending && Number.isInteger(length) && length>=4 && t>=length-2) {
            add(beat,fill[Math.round((t-length+2)*2)])
            continue
          }
          const crash=accent && i===0
          let drum=line[i]
          if (level===0) {
            add(beat,crash?'Q':drum)
            continue
          }
          const ride=level===2 && (last||kind==='post'||(loud && second))
          const splash=level===2 && kind==='post' && i===0 && m%4===0
          const cymbal=crash?'Q':splash?'E':ride?'T':'D'
          const sparse=quiet || (ending && part>=.5)
          const pulse=sparse ? i%2===0 : loud || build || i%2===0 || (second && i===7)
          if (level===2 && !sparse && i===3 && m%2 && drum==='-') drum='J'
          if ((level===2 && pulse) || crash || (last && i===4)) add(beat,cymbal)
          else if (level===1 && drum==='-' && (pulse || (!sparse && i%4===1))) add(beat,'D')
          add(beat,drum)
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
  return {instruments,byId,byKey,touch,bpm,levels,previewBeats,form,arrangement,Challenge}
})()
if (typeof module!=='undefined') module.exports=Rhythm

// Independent four-beat practice exercises. No song-specific transcription.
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
  const bars=16
  const previewBeats=3
  const beats=bars*4
  function exercise(level) {
    const notes=[]
    const add=(beat,key)=>notes.push({beat,id:byKey[key].id})
    for (let m=0;m<bars;m++) {
      const b=m*4
      if (level===0) {
        Array.from('JFJF').forEach((k,i)=>add(b+i,k))
      } else if (level===1) {
        const groove=(m%4===3?'JDFDJWRK':'JDFDJDFD')
        Array.from(groove).forEach((k,i)=>add(b+i/2,k))
      } else {
        const fill=m%4===3
        for (let i=0;i<(fill?4:8);i++) {
          const t=b+i/2
          add(t,i===0 && m%4===0 ? (m===8?'E':'Q') : m>=8?'T':'D')
          if (i===0||i===4||i===5 && m%2===1) add(t,'J')
          if (i===2||i===6) add(t,'F')
        }
        if (fill) Array.from('FWRK').forEach((k,i)=>add(b+2+i/2,k))
      }
    }
    return notes
  }
  class Challenge {
    constructor(level,bpm,start) {
      this.notes=exercise(level)
      // Keep the kit's drawing and hit-test order intact. Tracks follow the kit from left to right.
      this.lanes=[...new Set(this.notes.map(n=>byId[n.id]))].sort((a,b)=>a.x-b.x)
      this.level=level
      this.start=start
      this.interval=60/bpm
      this.combo=this.maxCombo=this.points=this.extra=this.cursor=0
      this.counts=[0,0,0]
      this.window=Math.min([.19,.155,.132][level],this.interval*.45)
    }
    get score() { return Math.max(0,Math.round(10000*(this.points-this.extra*25)/this.notes.length)) }
    get rank() {
      return this.score===1000000?'S+':this.score>=950000?'S':this.score>=850000?'A':this.score>=700000?'B':'C'
    }
    position(now) { return (now-this.start)/this.interval }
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
      if (now<this.start || this.position(now)>=beats-.5+this.window/this.interval) return null
      this.combo=0
      this.extra++
      return {grade:3}
    }
  }
  return {instruments,byId,byKey,touch,bpm,levels,beats,bars,previewBeats,exercise,Challenge}
})()
if (typeof module!=='undefined') module.exports=Rhythm

(() => {
  'use strict'
  const R=Rhythm
  const $=id=>document.getElementById(id)
  const all=sel=>[...document.querySelectorAll(sel)]
  const bind=(id,fn)=>$(id).addEventListener('click',fn)
  function element(tag,text,cls) {
    const el=document.createElement(tag)
    if (text!==undefined) el.textContent=text
    if (cls) el.className=cls
    return el
  }
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
  const stamp=()=>performance.now()/1000
  const drums=new Drums.Kit()
  const storageKey='lilac-acoustic-v2'
  const defaults={volume:84,room:22,delay:0,motion:window.matchMedia('(prefers-reduced-motion:reduce)').matches,keys:true}
  let prefs={...defaults},best={},level=0
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey))
    for (const key in defaults) {
      if (typeof saved?.prefs?.[key]===typeof defaults[key]) prefs[key]=saved.prefs[key]
    }
    if (saved?.best && typeof saved.best==='object') best=saved.best
    if ([0,1,2].includes(saved?.level)) level=saved.level
  } catch {}
  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify({prefs,best,level})) } catch {}
  }
  let page='', toastTimer,feedbackTimer
  const pages={library:'選擇歌曲',mix:'混音與校正',help:'玩法說明',break:'挑戰暫停',result:'挑戰成績'}
  function notice(msg) {
    clearTimeout(toastTimer)
    $('notice').textContent=msg
    $('notice').hidden=false
    toastTimer=setTimeout(()=>$('notice').hidden=true,2700)
  }
  function show(id) {
    page=id
    for (const key in pages) $(key).hidden=key!==id
    $('title').textContent=pages[id]
    $('close').hidden=id==='break'
    if (!$('modal').open) $('modal').showModal()
    $('modal').scrollTop=0
  }
  function hide() {
    page=''
    if ($('modal').open) $('modal').close()
  }
  function activate() {
    const fail=()=>notice('無法啟動音訊。請確認瀏覽器允許播放聲音。')
    try { drums.unlock().catch(fail); return true }
    catch { fail(); return false }
  }
  function apply() {
    for (const key of ['volume','room','delay']) {
      prefs[key]=clamp(prefs[key],+$(key).min,+$(key).max)
      $(key).value=prefs[key]
      $(key+'Text').textContent=prefs[key]+(key==='delay'?' ms':'%')
    }
    drums.mix(prefs.volume/100,prefs.room/100)
    $('motion').checked=prefs.motion
    $('toggleKeys').setAttribute('aria-pressed',String(prefs.keys))
    $('kit').classList.toggle('hide-keys',!prefs.keys)
    document.body.classList.toggle('reduce',prefs.motion)
  }
  const kit=$('kit')
  kit.tabIndex=-1
  const pads={}
  for (const drum of R.instruments) {
    const {name,key,id,x,y,rx,ry,left,top,width,height}=drum
    let image=kit.querySelector('.hardware')
    if (id!=='kick') {
      image=element('img',undefined,Drums.cymbals[id]?'bronze':'skin')
      image.src='./studio/'+id+'.webp'
      image.alt=''
      image.draggable=false
      Object.assign(image.style,{left:left/12+'%',top:top/7.7+'%',width:width/12+'%',height:height/7.7+'%'})
      kit.append(image)
    }
    const ring=element('div',undefined,'pad')
    Object.assign(ring.style,{left:x/12+'%',top:(y+(id==='kick'?35:ry*.35))/7.7+'%',width:rx/6+'%',height:ry/3.85+'%'})
    const badge=element('button',key)
    badge.setAttribute('aria-label',name+' '+key)
    badge.setAttribute('aria-keyshortcuts',key)
    badge.title=name
    badge.addEventListener('click',e=>{ if (e.detail===0) strike(drum) })
    ring.append(badge)
    pads[id]={image,ring}
    const label=element('div')
    label.append(element('span',name),element('kbd',key))
    $('mapping').append(label)
  }
  for (const pad of Object.values(pads)) kit.append(pad.ring)
  for (let i=0;i<9;i++) $('meter').append(element('i'))
  const beats=all('.beats i')
  const levels=all('#levels button')
  let song={...Songs.list[0]},tempo=115,click=false,anchor=stamp(),taps=[]
  let round=null,history=null,paused=false,holding=false,videoRound=false,freeze=0
  let previousTime=0,previousStamp=0,lastTick=-1,lastBeat=-1,lastName='',tapTime=0
  let selecting=0,loading=false,mounted=false,prevScore=-1
  const lookupCache=new Map()
  const account=()=>String(level)+'-'+tempo
  function bestLabel() {
    const high=best[account()]
    $('best').textContent=high?'最佳 '+high.toLocaleString('en-US'):'16 小節'
  }
  function changeLevel(n) {
    if (round) return
    level=n
    levels.forEach((el,i)=>el.setAttribute('aria-pressed',String(n===i)))
    bestLabel()
    save()
  }
  levels.forEach((b,i)=>b.addEventListener('click',()=>changeLevel(i)))

  function status(text='') {
    $('playerMsg').textContent=text
    $('playerMsg').hidden=!text
  }
  function listenButton(label,playing=false) {
    $('listen').querySelector('span').textContent=label
    $('listen').querySelector('use').setAttribute('href',playing?'#pause':'#play')
    $('listen').disabled=loading
  }
  function setMount(v) {
    mounted=v
    $('eject').hidden=!v
    document.body.classList.toggle('with-video',v)
    $('player').hidden=!v
    $('poster').hidden=v
    $('media').classList.toggle('mounted',v)
  }
  const player=new Songs.Player($('player'),{
    ready() { loading=false; listenButton('播放 MV'); status() },
    fail(reason) {
      if (videoRound) cancel('影片無法播放，已結束同步挑戰。')
      player.clear()
      loading=false
      setMount(false)
      listenButton('重試')
      status(reason+'。可用 ↗ 在 YouTube 開啟，自由演奏仍可使用。')
      resetClock()
    },
    blocked() {
      loading=false
      listenButton('播放 MV')
      status('請點 YouTube 播放器內的播放鍵。')
    },
    rate() {
      if (videoRound) cancel('播放速度已變更，請重新對拍。')
      resetClock()
    },
    state(n) {
      if (n===1) {
        loading=false
        status()
        listenButton('暫停',true)
        if (round&&!videoRound) cancel('已開始 MV，請對拍後重新挑戰。')
        if (videoRound) {
          if (paused) { player.pause(); return }
          if (Math.abs(previousTime-player.time)>.65) {
            cancel('已偵測到影片跳轉，請重新對拍。')
            return
          }
          holding=false
          previousStamp=stamp()
          previousTime=player.time
          $('mode').textContent='跟拍挑戰'
        } else resetClock()
      } else if (n===3) {
        status('影片緩衝中…')
        if (videoRound) { holding=true; $('mode').textContent='等待影片' }
      } else if (n===2 || n===0 || n===5 || n===-1) {
        listenButton(n===0?'重播':'播放 MV')
        if (n===0 && videoRound) cancel('影片已播完，這輪未計分。')
        if (n===2 && videoRound && !paused) pauseRound()
        if (!round) resetClock()
      }
    }
  })
  function playVideo() {
    activate()
    if (player.state===1) { player.pause(); return }
    if (round && !videoRound) { notice('請先完成或結束本輪，再切換到 MV。'); return }
    if (mounted) { player.play(); return }
    if (!song.id || loading) return
    loading=true
    setMount(true)
    listenButton('載入中')
    status('正在載入 YouTube…')
    player.mount(song.id)
  }
  bind('poster',playVideo)
  bind('listen',playVideo)
  bind('eject',()=>{
    if (videoRound) cancel()
    player.clear()
    loading=false
    setMount(false)
    listenButton('播放 MV')
    status()
    resetClock()
  })
  function clock() {
    if (paused) return freeze
    return (videoRound || (!round && player.state===1)) ? player.time : stamp()
  }
  function resetClock(clearTaps=true) {
    anchor=clock()
    if (clearTaps) taps=[]
    lastTick=-1
    lastBeat=-1
  }
  function setTempo(value,info='',clearTaps=true) {
    tempo=clamp(Math.round(Number(value)||tempo),40,240)
    $('bpm').value=tempo
    $('bpmInfo').textContent=info || '這是練習速度。播放 MV 後，在小節第一拍按「對齊第一拍」。'
    resetClock(clearTaps)
    bestLabel()
  }
  function metronome(on) {
    click=on
    $('clicker').setAttribute('aria-checked',String(click))
    if (!videoRound && !round && player.state!==1) resetClock()
  }
  bind('clicker',()=>{ if (activate()) metronome(!click) })
  bind('slower',()=>setTempo(tempo-1))
  bind('faster',()=>setTempo(tempo+1))
  $('bpm').addEventListener('change',()=>setTempo($('bpm').value))
  $('bpm').addEventListener('keydown',e=>{if(e.key==='Enter') $('bpm').blur()})
  function tap() {
    if (round) return
    const time=clock()
    if (stamp()-tapTime>2 || time<=taps.at(-1)) taps=[]
    tapTime=stamp()
    taps.push(time)
    taps=taps.slice(-9)
    const value=R.bpm(taps)
    if (value) setTempo(value,'點拍測得 '+value+' BPM。請在下一個小節第一拍按 B 對齊。',false)
    else $('bpmInfo').textContent='已點 '+taps.length+' 次，請跟著音樂穩定點拍，至少四次。'
  }
  function align() {
    if (round) return
    resetClock()
    $('bpmInfo').textContent='已對齊第一拍。遇到 MV 對白、變速或跳轉，可在音樂恢復後再對一次。'
    notice('已設為第一拍')
  }
  bind('tap',tap)
  bind('align',align)

  function pick(next,text) {
    player.clear()
    status()
    setMount(false)
    loading=false
    listenButton('播放 MV')
    song=next
    $('songName').textContent=song.title
    $('artist').textContent=song.artist
    $('external').href=Songs.watch(song.id)
    $('external').title='在 YouTube 開啟'+(song.channel?' · '+song.channel:'')
    setTempo(song.bpm||tempo,text)
    hide()
  }
  function lookup(row) {
    if (row.id && row.id===Songs.list[0].id) {
      pick({...row},'115 BPM 與 MV 連結由玩家提供，請聽音樂對齊第一拍。')
      checkSeed()
      return
    }
    const job=++selecting
    $('searchMsg').textContent='正在查找影片、核對標題與頻道…'
    const task=lookupCache.get(row.title)||Songs.lookup(row)
    task.then(({video,bpm,article})=>{
      if (job!==selecting || page!=='library') return
      if (!video) throw Error('找不到相符的公開 MV。')
      lookupCache.set(row.title,task)
      const text=bpm?'條目標示 '+bpm+' BPM，請聽音樂對拍。':'未查到可靠速度，暫留目前 BPM。請播放後跟著音樂點拍。'
      pick({...row,id:video.id,channel:video.channel,bpm,article,source:video.source},text)
      status('標題與頻道符合 · '+video.channel)
    }).catch(()=>{
      if (job!==selecting || page!=='library') return
      const a=element('a','查看歌曲條目')
      a.href=Songs.article(row.page)
      a.target='_blank'
      a.rel='noopener'
      $('searchMsg').replaceChildren('無法核對這首歌的 MV，已保留目前選曲。可貼上官方連結，或',a,'。')
    })
  }
  async function checkSeed() {
    const current=song
    const id=current.id
    try {
      const {video,bpm,article}=await Songs.lookup(current)
      if (song!==current) return
      if (bpm) {
        current.article=article
        current.referenceTempo=bpm
        if (!round && tempo===115 && !taps.length && !mounted) {
          $('bpmInfo').textContent=bpm===115 ? '歌曲條目也標示 115 BPM。播放後請按 B 對齊第一拍。'
            :'條目標示 '+bpm+' BPM，與玩家提供的 115 不同。請點拍確認。'
        }
      }
      if (!video || video.id!==id) throw Error('Unconfirmed video')
      current.channel=video.channel
      current.source=video.source
      $('external').title=video.channel+' · '+video.title
    } catch {
      if (song!==current) return
      current.unconfirmed=true
    }
    if (page==='library') sources()
  }
  function sources() {
    const root=$('sources')
    const caption=song.source?'影片標題及頻道符合篩選 · '+song.channel
      :song.unconfirmed?'影片未能核對，使用玩家連結':'玩家提供的影片連結'
    const bpm=song.referenceTempo || (song.article && song.bpm)
    root.replaceChildren(element('strong',song.title),element('small',caption),
      element('small',bpm?'歌曲條目 · '+bpm+' BPM':song.id===Songs.list[0].id?'玩家提供 · 115 BPM':'未確認歌曲速度'))
    for (const [label,url] of [['YouTube',Songs.watch(song.id)],['影片資料',song.source],['歌曲條目',song.article]]) {
      if (!url) continue
      const link=element('a',label+' ↗')
      link.href=url
      link.target='_blank'
      link.rel='noopener'
      root.append(link)
    }
  }
  function library() {
    if (round) return
    sources()
    $('songs').replaceChildren()
    $('searchMsg').textContent=''
    $('link').value=''
    for (const item of Songs.list) {
      const btn=element('button')
      btn.append(element('span',item.title),element('small',item.artist+' · '+(item.id?'提供連結':lookupCache.has(item.title)?'已核對':'連網查找')))
      btn.setAttribute('aria-pressed',String(song.title===item.title))
      btn.addEventListener('click',()=>lookup(item))
      $('songs').append(btn)
    }
    show('library')
  }
  bind('songsBtn',library)
  $('custom').addEventListener('submit',async e=>{
    e.preventDefault()
    const id=Songs.videoId($('link').value.trim())
    if (!id) { $('searchMsg').textContent='請貼上完整的 YouTube 影片網址。'; return }
    const job=++selecting
    $('searchMsg').textContent='查詢 YouTube 顯示名稱…'
    let next={title:'自選 MV',artist:'玩家提供連結',id}
    try {
      const info=await Songs.metadata(id)
      next={id,title:info.title,artist:info.channel,channel:info.channel}
    } catch { /* A user-provided URL can be opened directly without oEmbed. */ }
    if (job===selecting && page==='library') pick(next,'自選網址的官方身分與速度未驗證。暫留目前 BPM，請跟著音樂點拍。')
  })

  function lock(active) {
    for (const key of ['bpm','slower','faster','tap','align','songsBtn','settingsBtn','helpBtn']) $(key).disabled=active
    $('setup').hidden=active
    $('progress').hidden=!active
    $('mode').textContent=active?'跟拍挑戰':'自由演奏'
  }
  function start() {
    if (round || !activate()) return
    if (mounted && player.state!==1) { notice('要跟 MV 挑戰，請先從播放器播放。'); return }
    hide()
    videoRound=player.state===1
    paused=holding=false
    const now=clock()
    const interval=60/tempo
    if (!videoRound) anchor=now+.09
    const index=Math.ceil(((now-anchor)/interval+3.8)/4)*4
    round=new R.Challenge(level,tempo,anchor+index*interval)
    lastTick=-1
    prevScore=-1
    previousTime=now
    previousStamp=stamp()
    lock(true)
    feedback(videoRound?'跟著紅圈敲鼓':'準備四拍')
  }
  function clear() {
    round=null
    paused=holding=videoRound=false
    lock(false)
    for (const {ring} of Object.values(pads)) ring.classList.remove('due')
    $('verdict').textContent=''
    lastName=''
    bestLabel()
  }
  function cancel(text) {
    hide()
    clear()
    resetClock()
    if (text) notice(text)
  }
  function pauseRound() {
    if (!round || paused) return
    freeze=clock()
    paused=true
    if (videoRound && player.state===1) player.pause()
    $('resumeText').textContent=R.levels[level]+' · '+tempo+' BPM　｜　第 '+clamp(Math.floor(round.position(freeze)/4)+1,1,16)+' 小節'
    show('break')
  }
  function resume() {
    if (!round || !paused || !activate()) return
    hide()
    paused=false
    if (videoRound) {
      holding=player.state!==1
      if (holding) {
        $('mode').textContent='等待播放'
        player.play()
      }
    } else {
      const shift=stamp()-freeze
      round.start+=shift
      anchor+=shift
    }
    previousTime=clock()
    previousStamp=stamp()
  }
  function finish() {
    history=round
    const {rank,score,counts,maxCombo,extra}=history
    const record=score>(best[account()]||0)
    if (record) { best[account()]=score; save() }
    if (videoRound) player.pause()
    clear()
    $('rank').textContent=rank
    $('finalScore').textContent=score.toLocaleString('en-US')
    $('summary').textContent=R.levels[level]+' · '+tempo+' BPM'+(record?' · 刷新紀錄！':'')
    $('stats').replaceChildren()
    const nums=[...counts,extra,maxCombo,history.notes.length]
    ;['完美','良好','漏接','多敲','最高連擊','總音符'].forEach((label,i)=>{
      const entry=element('div')
      entry.append(element('span',label),element('b',nums[i]))
      $('stats').append(entry)
    })
    $('shared').textContent=''
    show('result')
  }
  bind('start',start)
  bind('pauseBtn',pauseRound)
  bind('quit',()=>cancel())
  bind('resume',resume)
  bind('again',()=>{
    hide()
    if (mounted && player.state!==1) {
      notice('請播放 MV 後再按「開始挑戰」。')
      return
    }
    start()
  })
  bind('share',async()=>{
    const text='Lilac Beats 爵士鼓挑戰｜'+R.levels[level]+' '+tempo+' BPM，'+history.rank+' 級，'+history.score+' 分，最高 '+history.maxCombo+' 連擊！'
    const url=location.protocol.startsWith('http')?location.href.split('#')[0]:''
    try {
      if (navigator.share) { await navigator.share({text,...(url?{url}:{})}); return }
    } catch (e) { if (e.name==='AbortError') return }
    try {
      await navigator.clipboard.writeText(text+' '+url)
      $('shared').textContent='已複製成績。'
    } catch { $('shared').textContent=text+' '+url }
  })
  function feedback(text,bad=false) {
    clearTimeout(feedbackTimer)
    $('verdict').textContent=text
    $('verdict').style.color=bad?'#ff9c93':'#ffedc4'
    feedbackTimer=setTimeout(()=>$('verdict').textContent='',500)
  }
  function flash(el,cls) {
    el.classList.remove(cls)
    if (!prefs.motion) void el.offsetWidth
    el.classList.add(cls)
  }
  function strike(drum,voice=drum.id,volume=.93,x=drum.x,y=drum.y) {
    if (page || !activate()) return
    const now=clock()-prefs.delay/1000
    drums.hit(voice,volume,(drum.x/600-1)*.54)
    const pad=pads[drum.id]
    flash(pad.image,'struck')
    pad.ring.classList.add('flash')
    clearTimeout(pad.timer)
    pad.timer=setTimeout(()=>pad.ring.classList.remove('flash'),118)
    if (!prefs.motion) {
      const glow=element('div',undefined,'flare')
      glow.style.left=x/12+'%'
      glow.style.top=y/7.7+'%'
      kit.append(glow)
      setTimeout(()=>glow.remove(),260)
    }
    flash($('meter'),'hot')
    $('instrument').textContent=({open:'開踩鈸',bell:'節奏鈸 · 鈸帽',rim:'小鼓 · 鼓框'})[voice] || drum.name
    if (round && !paused && !holding) {
      const hit=round.hit(drum.id,now)
      if (hit) feedback(hit.grade===1 ? (hit.dt<0?'良好 · 偏早':'良好 · 偏晚') : ['完美','','漏接','多敲'][hit.grade],hit.grade>=2)
    }
  }
  kit.addEventListener('pointerdown',e=>{
    if (e.button!==0 || page) return
    e.preventDefault()
    if (document.activeElement?.tagName==='IFRAME') kit.focus({preventScroll:true})
    const rect=kit.getBoundingClientRect()
    const x=(e.clientX-rect.left)*1200/rect.width
    const y=(e.clientY-rect.top)*770/rect.height
    const hit=R.touch(x,y)
    if (!hit) return
    const pressure=e.pressure>0 && e.pressure!==.5?clamp(e.pressure,.1,1):.72
    const velocity=e.shiftKey?1.18:e.altKey?.48:clamp(.66+.45*pressure-.13*hit.r,.52,1.15)
    strike(hit.drum,hit.voice,velocity,x,y)
  })
  kit.addEventListener('contextmenu',e=>e.preventDefault())
  document.addEventListener('keydown',e=>{
    if (e.ctrlKey || e.metaKey || e.isComposing || e.target.tagName==='INPUT') return
    if (page) {
      if (page==='break' && e.code==='KeyP' && !e.repeat) resume()
      return
    }
    const key=e.code.startsWith('Key')?e.code.slice(3):e.code
    const drum=R.byKey[key] || (key==='Space'?R.byId.kick:key==='S'?R.byId.hat:null)
    if (drum) {
      e.preventDefault()
      if (!e.repeat) strike(drum,key==='S'?'open':drum.id,e.altKey?.44:e.shiftKey?1.18:.95)
    } else if (!e.repeat) {
      if (key==='A') tap()
      if (key==='B') align()
      if ((key==='Escape'||key==='P') && round) { e.preventDefault(); pauseRound() }
    }
  })

  function light(now) {
    const beat=Math.floor((now-anchor)*tempo/60)
    if (beat!==lastBeat) {
      beats.forEach((el,i)=>el.classList.toggle('on',i===((beat%4)+4)%4))
      lastBeat=beat
    }
    const pulse=click || (round && !videoRound)
    if (pulse && beat>=0 && beat!==lastTick && drums.ctx?.state==='running') {
      drums.hit('tick',beat%4===0?.78:.5,0,0,beat%4===0)
      lastTick=beat
    }
  }
  function update(now) {
    const pos=round.position(now)
    const misses=round.advance(now)
    if (misses.length) feedback('漏接',true)
    if (pos>=R.beats) { finish(); return }
    const soon={}
    for (let j=round.cursor;j<round.notes.length;j++) {
      const n=round.notes[j]
      if (n.beat>pos+1.45) break
      if (n.grade===undefined && !soon[n.id]) soon[n.id]=n
    }
    for (const [id,pad] of Object.entries(pads)) {
      const note=soon[id]
      pad.ring.classList.toggle('due',!!note)
      if (note) pad.ring.style.setProperty('--scale',String(1+Math.max(0,note.beat-pos)*.57))
    }
    const first=Object.values(soon)[0]
    const targets=Object.values(soon).filter(n=>n.beat===first?.beat).map(n=>R.byId[n.id].name).join('＋')
    const count=videoRound ? Math.ceil(-pos) : Math.min(4,Math.ceil(-pos))
    const label=pos<0?'準備 · '+count+' 拍':(targets||'收尾')+' · '+(Math.floor(pos/4)+1)+'/16'
    if (lastName!==label) $('upcoming').textContent=lastName=label
    if (prevScore!==round.score) {
      $('score').textContent=round.score.toLocaleString('en-US')
      prevScore=round.score
    }
    if (+$('combo').textContent!==round.combo) $('combo').textContent=round.combo
    $('bar').value=Math.max(pos,0)
  }
  function frame() {
    if (!paused && !holding) {
      const now=clock(), sys=stamp()
      if (videoRound && Math.abs(now-previousTime-(sys-previousStamp)*player.speed)>.62) {
        cancel('影片播放位置已跳轉，已停止計分，請重新對拍。')
      } else {
        light(now)
        if (round) update(now-prefs.delay/1000)
      }
      previousStamp=sys
      previousTime=now
    }
    requestAnimationFrame(frame)
  }
  function background() {
    pauseRound()
    if (player.state===1) player.pause()
    if (click) metronome(false)
  }
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) background() })
  window.addEventListener('pagehide',background)
  function closeSheet() {
    if (page==='break') return resume()
    ++selecting
    hide()
  }
  bind('close',closeSheet)
  $('modal').addEventListener('cancel',e=>{ e.preventDefault(); closeSheet() })
  bind('helpBtn',()=>show('help'))
  bind('settingsBtn',()=>show('mix'))
  bind('reset',()=>{ prefs={...defaults}; apply(); save() })
  bind('toggleKeys',()=>{
    prefs.keys=!prefs.keys
    apply()
    save()
  })
  bind('fullBtn',async()=>{
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
      else throw Error()
    } catch { notice('iPhone 請從 Safari 分享選單加入主畫面，再從圖示開啟。') }
  })
  for (const id of ['volume','room','delay','motion']) {
    $(id).addEventListener('input',()=>{
      prefs[id]=id==='motion'?$(id).checked:+$(id).value
      apply()
      save()
    })
  }
  apply()
  changeLevel(level)
  drums.prepare()
  checkSeed()
  frame()
})()

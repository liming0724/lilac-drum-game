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
  const track=new Drums.LocalTrack(drums)
  const storageKey='lilac-acoustic-v2'
  const defaults={musicVolume:35,volume:95,room:22,delay:0,motion:window.matchMedia('(prefers-reduced-motion:reduce)').matches,keys:true}
  const sliders=['musicVolume','volume','room','delay']
  let prefs={...defaults},best={},level=0,calibrations={}
  try {
    const raw=localStorage.getItem(storageKey)
    const saved=typeof raw==='string'?JSON.parse(raw):raw
    for (const key in defaults) {
      if (typeof saved?.prefs?.[key]===typeof defaults[key]) prefs[key]=saved.prefs[key]
    }
    if (saved?.best && typeof saved.best==='object') best=saved.best
    if ([0,1,2].includes(saved?.level)) level=saved.level
    if (saved?.calibrations && typeof saved.calibrations==='object') calibrations=saved.calibrations
  } catch {}
  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify({prefs,best,level,calibrations})) } catch {}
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
    if (waitingSince!==null) waitForDuration(false)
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
  function apply(changed) {
    for (const key of sliders) {
      prefs[key]=clamp(prefs[key],+$(key).min,+$(key).max)
      $(key).value=prefs[key]
      $(key+'Text').textContent=prefs[key]+(key==='delay'?' ms':'%')
    }
    if (!changed || changed==='musicVolume') player.setVolume(prefs.musicVolume)
    drums.mix(prefs.volume/100,prefs.room/100,prefs.musicVolume/100)
    $('motion').checked=prefs.motion
    $('toggleKeys').setAttribute('aria-pressed',String(prefs.keys))
    $('kit').classList.toggle('hide-keys',!prefs.keys)
    if (round) {
      for (const drum of round.lanes) pads[drum.id].badge.textContent=cueText(drum)
      for (const [note,{block}] of blocks) block.textContent=cueText(R.byId[note.id],note)
    }
    document.body.classList.toggle('reduce',prefs.motion)
  }
  const cues={
    kick:  ['大鼓','#44deff'],
    snare: ['小鼓','#ff799f'],
    hat:   ['踩鈸','#ffda50'],
    crash: ['碎鈸','#ff9352'],
    tom1:  ['高通','#c694ff'],
    tom2:  ['中通','#819aff'],
    floor: ['落地','#42e6ad'],
    splash:['效果','#b7ec59'],
    ride:  ['節奏','#ff92ed']
  }
  function cueText(drum,note) {
    if (note?.voice==='open') return prefs.keys?'S':'開鈸'
    return prefs.keys ? drum.key : cues[drum.id][0]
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
    const pad=element('div',undefined,'pad')
    Object.assign(pad.style,{left:x/12+'%',top:(y+(id==='kick'?35:ry*.35))/7.7+'%',width:rx/6+'%',height:ry/3.85+'%'})
    pad.style.setProperty('--tone',cues[id][1])
    const badge=element('button',key)
    badge.setAttribute('aria-label',name+' '+key)
    badge.setAttribute('aria-keyshortcuts',key)
    badge.title=name
    badge.addEventListener('click',e=>{ if (e.detail===0) strike(drum) })
    pad.append(badge)
    pads[id]={image,pad,badge}
    const label=element('div')
    label.append(element('span',name),element('kbd',key))
    $('mapping').append(label)
  }
  for (const {pad} of Object.values(pads)) kit.append(pad)
  for (let i=0;i<9;i++) $('meter').append(element('i'))
  const beats=all('.beats i')
  const levels=all('#levels button')
  let song={...Songs.list[0]},tempo=115,calibration={bpm:115,offset:0},click=false,anchor=stamp(),taps=[]
  let videoSong=song,localMode=true,localRound=false,decoding=false,fileJob=0,fileTag=''
  let countStops=[]
  let round=null,history=null,paused=false,holding=false,videoRound=false,freeze=0
  let waitingSince=null,knownDuration=0,localOrigin=0,counting=false,seeking=false
  let previousTime=0,previousStamp=0,lastTick=-1,lastBeat=-1,lastName='',tapTime=0
  let selecting=0,loading=false,mounted=false,prevScore=-1
  const songIdentity=entry=>entry.key || [entry.artist,entry.title].join('|')
  const calibrationKey=(entry,id)=>songIdentity(entry)+'|'+id
  const validTempo=value=>{
    const n=Number(value)
    return Number.isFinite(n) && n>=40 && n<=240 ? Math.round(n):0
  }
  function normalOffset(value,bpm) {
    const interval=60/bpm
    const n=Number(value)
    if (!Number.isFinite(n)) return 0
    return ((n%interval)+interval)%interval
  }
  function readCalibration(entry,id,fallback) {
    const saved=calibrations[calibrationKey(entry,id)]
    if (!saved || typeof saved!=='object') return {bpm:fallback,offset:0,saved:false}
    const bpm=validTempo(saved.bpm)
    if (!bpm) return {bpm:fallback,offset:0,saved:false}
    const offset=localMode ? validLocalOffset(saved.offset) : normalOffset(saved.offset,bpm)
    return {bpm,offset,saved:true}
  }
  // A local downbeat can follow several seconds of silence. Keep the full cue.
  const validLocalOffset=t=>Number.isFinite(t) && t>=0 && t<track.duration ? t:0
  function storeCalibration() {
    const offset=localMode ? validLocalOffset(calibration.offset) : normalOffset(calibration.offset,tempo)
    calibration={bpm:validTempo(tempo),offset}
    calibrations[calibrationKey(song,song.id)]={bpm:calibration.bpm,offset:calibration.offset}
    save()
  }
  function defaultTempo(entry) {
    return validTempo(entry.bpm || entry.defaultBpm || tempo) || 115
  }
  function sourceLabel(entry) {
    if (entry.version==='local') return '本機音檔'
    return entry.version==='audio'?'官方音源':'MV'
  }
  const idleListenLabel=()=> '播放 '+sourceLabel(song)
  function updateVersionControl() {
    const button=$('version')
    const canSwitch=Boolean(song.audioId && song.mvId && song.audioId!==song.mvId)
    button.hidden=!canSwitch
    if (canSwitch) button.textContent=song.version==='audio'?'切換 MV':'回到官方音源'
    button.title=canSwitch?button.textContent:''
  }
  function applySongCalibration(entry,info='') {
    const fallback=defaultTempo(entry)
    calibration=readCalibration(entry,entry.id,fallback)
    tempo=calibration.bpm
    $('bpm').value=tempo
    const detail=calibration.saved
      ? (localMode?'本機第一拍 '+calibration.offset.toFixed(2)+' 秒':'已套用這首歌此影片的校準')+' · '+tempo+' BPM'
      : info || (entry.audioId && entry.id===entry.audioId
        ? '官方音源從影片 0 秒起算，網格預設 0 offset。'
        : 'MV 預設從影片 0 秒起算，播放後可用 A、B 校準。')
    $('bpmInfo').textContent=detail
    anchor=mounted ? calibration.offset : stamp()
    listenButton(idleListenLabel())
    taps=[]
    lastTick=-1
    lastBeat=-1
    updateVersionControl()
    knownDuration=localMode?track.duration:0
    const select=$('section')
    select.replaceChildren()
    for (const {id,name} of [{id:'full',name:'整首歌曲'},...R.form(song.key)]) {
      const option=element('option',name)
      option.value=id
      select.append(option)
    }
    select.value='full'
    bestLabel()
  }
  function clearCalibration() {
    if (round) return
    delete calibrations[calibrationKey(song,song.id)]
    calibration={bpm:defaultTempo(song),offset:0}
    setTempo(calibration.bpm,sourceLabel(song)+'已回到預設 · 第一拍 0 秒')
    if (localMode) $('localCue').value=0
    save()
    notice('已清除 '+song.title+' 的 '+sourceLabel(song)+' 校準')
  }
  const account=(source=localMode?'local':'video')=>[song.id,source,level,tempo,$('section').value].join('|')
  const timeText=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
  function bestLabel() {
    const high=best[account()] || (!mounted && best[account('practice')])
    let label='整首或單段'
    if (knownDuration) {
      const plan=R.arrangement(song.key,tempo,knownDuration,calibration.offset)
      const part=plan.sections.find(s=>s.id===$('section').value)
      label=part?timeText(localMode?Math.max(part.start,plan.offset):part.start)+' – '+timeText(part.end):timeText(knownDuration)
    }
    $('best').textContent=high?'最佳 '+high.toLocaleString('en-US'):label
  }
  $('section').addEventListener('change',bestLabel)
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
  function waitForDuration(active) {
    waitingSince=active?stamp():null
    $('startLabel').textContent=active?'取消挑戰':'開始挑戰'
  }
  function setMount(v) {
    mounted=v
    if (v) anchor=calibration.offset
    else waitForDuration(false)
    $('practice').hidden=v
    $('eject').hidden=!v
    document.body.classList.toggle('with-video',v)
    $('player').hidden=!v
    $('poster').hidden=v
    $('media').classList.toggle('mounted',v)
  }
  const player=new Songs.Player($('player'),{
    ready() {
      player.setVolume(prefs.musicVolume)
      loading=false
      listenButton(idleListenLabel())
      status()
    },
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
      listenButton(idleListenLabel())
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
          if (paused || counting) { player.pause(); return }
          if (!seeking) syncVideo(stamp())
        } else resetClock()
      } else if (n===3) {
        status('影片緩衝中…')
        if (videoRound && !counting) { holding=true; $('mode').textContent='等待影片' }
      } else if (n===2 || n===0 || n===5 || n===-1) {
        listenButton(n===0?'重播 '+sourceLabel(song):idleListenLabel())
        if (videoRound && counting) return
        if (n===0 && videoRound) {
          // ENDED can arrive between the last animation frame and the last beat.
          if (Math.max(previousTime,player.time)>=round.end-.8) finish()
          else cancel('影片提早結束，這輪未計分。')
        }
        if (n===2 && videoRound && !paused && !seeking) pauseRound()
        if ((n===5 || n===-1) && videoRound) holding=true
        if (!round) resetClock()
      }
    }
  })
  function syncVideo(sys) {
    const position=player.position
    // A PLAYING event may precede the first usable position after a seek.
    // Never substitute wall time for missing or stationary media samples.
    if (player.state!==1 || position===null || position===0 ||
      (seeking && Math.abs(position-round.seekTime)>=.6)) {
      holding=true
      if (seeking && sys-previousStamp>15 && player.state!==3) {
        cancel('播放器未能定位，請確認影片可播放後再試。')
      }
      return false
    }
    if (holding) {
      if (!seeking && Math.abs(previousTime-position)>.65) {
        cancel('已偵測到影片跳轉，請重新對拍。')
        return false
      }
      seeking=holding=false
      previousTime=position
      previousStamp=sys
      $('mode').textContent=round.sectionAt(position).name
    }
    return true
  }
  function playVideo() {
    activate()
    if (videoRound && counting) { pauseRound(); return }
    if (player.state===1) { player.pause(); return }
    if (round && !videoRound) { notice('請先完成或結束本輪，再切換到 MV。'); return }
    if (mounted) { player.play(); return }
    if (!song.id || loading) return
    loading=true
    setMount(true)
    listenButton('載入中')
    status('正在載入 YouTube…')
    player.mount(song.id,waitingSince===null)
  }
  bind('poster',playVideo)
  bind('listen',playVideo)
  bind('eject',()=>{
    if (videoRound) cancel()
    player.clear()
    loading=false
    setMount(false)
    listenButton(idleListenLabel())
    status()
    resetClock()
  })
  function clock() {
    if (paused) return freeze
    if (localRound || (!round && localMode && track.source)) return track.time
    if (round && (!videoRound || counting)) return stamp()-localOrigin
    if (videoRound) return player.position ?? previousTime
    return !round && mounted && player.state!==-1 ? player.time : stamp()
  }
  function resetClock(clearTaps=true) {
    anchor=mounted || track.source ? calibration.offset : clock()
    if (clearTaps) taps=[]
    lastTick=-1
    lastBeat=-1
  }
  function setTempo(value,info='',clearTaps=true) {
    tempo=clamp(Math.round(Number(value)||tempo),40,240)
    $('bpm').value=tempo
    $('bpmInfo').textContent=info || (localMode
      ? '第一拍 '+calibration.offset.toFixed(2)+' 秒。可試聽後按「對齊第一拍」。'
      : '這是練習速度。播放影片後，在小節第一拍按「對齊第一拍」。')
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
    if (value) setTempo(value,'點拍測得 '+value+' BPM。'+(localMode
      ? '可輸入全曲第一拍秒數或拖回第一拍按 B 保存。':'請在下一個小節第一拍按 B 對齊。'),false)
    else $('bpmInfo').textContent='已點 '+taps.length+' 次，請跟著音樂穩定點拍，至少四次。'
  }
  function setDownbeat(offset) {
    calibration={bpm:tempo,offset}
    storeCalibration()
    bestLabel()
    resetClock()
    if (localMode) $('localCue').value=calibration.offset.toFixed(2)
    $('bpmInfo').textContent=localMode
      ? '已保存 '+tempo+' BPM，挑戰從音檔 '+calibration.offset.toFixed(2)+' 秒開始。'
      : '已對齊第一拍，並保存這首歌此影片的校準。需要時可清除校準回到預設。'
    notice('已設為第一拍')
  }
  function align() {
    if (round) return
    if (!mounted && !(localMode && track.duration)) {
      resetClock()
      notice('已對齊節拍器，載入伴奏後可儲存第一拍。')
      return
    }
    if (localMode && track.time>=track.duration) return notice('請先將試聽位置移到第一拍。')
    setDownbeat(localMode?track.time:clock())
  }
  $('localCue').addEventListener('change',()=>{
    if (!localMode || !track.duration || round) return
    const input=$('localCue')
    const value=Number(input.value)
    if (input.value==='' || value!==validLocalOffset(value)) {
      input.value=calibration.offset.toFixed(2)
      notice('請輸入從 0 秒到音檔結束前的時間。')
      return
    }
    setDownbeat(value)
  })
  bind('tap',tap)
  bind('align',align)

  const presets=[...Songs.list,{key:'custom',title:'自訂 BPM',artist:'通用 Pop'}]
  for (const preset of presets) {
    const label=preset.bpm?preset.artist+' · '+preset.title+' · '+preset.bpm+' BPM':'自訂 BPM · 通用 Pop'
    const option=element('option',label)
    option.value=preset.key
    $('localSong').append(option)
  }
  $('localSong').value=presets[0].key
  function previewTime() {
    const pos=clamp(track.time,0,track.duration)
    $('localSeek').value=pos
    $('localTime').textContent=timeText(pos)+'.'+String(Math.floor(pos*100)%100).padStart(2,'0')+' / '+timeText(track.duration)
  }
  function localControls() {
    const loaded=!!track.duration
    $('pickFile').textContent=loaded?'更換音檔':'選擇音檔'
    $('clearFile').hidden=!loaded && !decoding
    $('preview').hidden=!loaded || !!round
    $('localSeek').max=track.duration || 1
    $('localPlay').textContent=track.source?'暫停':'試聽'
    $('start').disabled=$('practice').disabled=decoding
    $('startLabel').textContent=decoding?'讀取中…':loaded?'開始挑戰':'選擇音檔'
    previewTime()
  }
  function selectLocalSong() {
    track.pause()
    track.position=0
    const preset=presets.find(p=>p.key===$('localSong').value)
    const {key,title,artist,bpm}=preset
    song={key,title,artist,bpm,defaultBpm:bpm || tempo,version:'local',id:'local:'+key+':'+fileTag}
    applySongCalibration(song,bpm
      ? '若開頭有留白，試聽時按「對齊第一拍」，挑戰會略過前面的音訊。'
      : '可直接輸入 BPM 或點拍測速，再從試聽位置標記全曲第一拍。')
    $('localCue').value=calibration.offset.toFixed(2)
    localControls()
  }
  function switchMode(toLocal) {
    if (round) return
    if (decoding) clearFile()
    if (!localMode) videoSong=song
    localMode=toLocal
    $('localMode').setAttribute('aria-pressed',String(toLocal))
    $('youtubeMode').setAttribute('aria-pressed',String(!toLocal))
    $('localPanel').hidden=!toLocal
    $('videoPanel').hidden=toLocal
    status()
    if (toLocal) {
      player.clear()
      loading=false
      setMount(false)
      selectLocalSong()
    } else {
      track.pause()
      $('start').disabled=$('practice').disabled=false
      pick(videoSong)
    }
  }
  function clearFile() {
    ++fileJob
    decoding=false
    track.clear()
    fileTag=''
    $('fileName').textContent='MP3 · M4A · WAV'
    status()
    selectLocalSong()
  }
  function chooseFile() {
    if (!localMode || round) return
    activate()
    $('localFile').click()
  }
  bind('localMode',()=>{ if (!localMode) switchMode(true) })
  bind('youtubeMode',()=>{ if (localMode) switchMode(false) })
  bind('pickFile',chooseFile)
  bind('clearFile',clearFile)
  $('localSong').addEventListener('change',selectLocalSong)
  $('localFile').addEventListener('change',async ()=>{
    const input=$('localFile')
    const file=input.files?.[0]
    input.value=''
    if (!file || !localMode || round || !activate()) return
    clearFile()
    const job=fileJob
    decoding=true
    $('fileName').textContent=file.name
    localControls()
    status('正在本機讀取音檔…')
    try {
      const bytes=await file.arrayBuffer()
      if (job!==fileJob) return
      const buffer=await drums.ctx.decodeAudioData(bytes)
      if (job!==fileJob) return
      if (!Number.isFinite(buffer.duration) || buffer.duration<=0) throw Error('Invalid duration')
      track.buffer=buffer
      // Calibration and scores need an identity, never a filename or audio bytes.
      fileTag=[file.size,file.lastModified,buffer.duration.toFixed(3)].join(':')
      decoding=false
      status()
      selectLocalSong()
    } catch {
      if (job!==fileJob) return
      clearFile()
      status('無法解碼此檔案，請改選裝置支援、未受保護的 MP3、M4A 或 WAV。')
    }
  })
  function playPreview() {
    if (!activate()) return
    if (track.position>=track.duration) track.position=0
    track.play(drums.ctx.currentTime,track.position,track.duration,()=>{
      localControls()
      resetClock()
    })
    resetClock()
  }
  bind('localPlay',()=>{
    if (!localMode || !track.duration || round) return
    if (track.source) { track.pause(); resetClock() }
    else playPreview()
    localControls()
  })
  $('localSeek').addEventListener('input',()=>{
    if (!localMode || !track.duration || round) return
    const playing=!!track.source
    track.pause()
    track.position=clamp(+$('localSeek').value,0,track.duration)
    if (playing && track.position<track.duration) playPreview()
    localControls()
  })

  function pick(next,text) {
    player.clear()
    status()
    setMount(false)
    loading=false
    listenButton('播放影片')
    song={...next,version:next.version || (next.audioId && next.id===next.audioId?'audio':'mv')}
    if (!song.defaultBpm) song.defaultBpm=defaultTempo(song)
    $('songName').textContent=song.title
    $('artist').textContent=song.artist
    $('external').href=Songs.watch(song.id)
    $('external').title='在 YouTube 開啟'+(song.channel?' · '+song.channel:'')
    applySongCalibration(song,text)
    hide()
  }
  function lookup(row) {
    const next={...row,version:row.audioId && row.id===row.audioId?'audio':'mv'}
    pick(next,next.audioId
      ? (next.version==='audio'?'預設使用官方音源。需要畫面時可切換到 MV。':'目前使用 MV，可切回官方音源。')
      : '這首歌只有 MV，預設從影片 0 秒起算。')
  }
  function sources() {
    const root=$('sources')
    const caption=song.channel?sourceLabel(song)+' · '+song.channel:'玩家提供的 YouTube 連結'
    root.replaceChildren(element('strong',song.title),element('small',caption),
      element('small',(song.bpm || song.defaultBpm)+' BPM · offset '+calibration.offset.toFixed(3)+' 秒'))
    for (const [label,url] of [['YouTube',Songs.watch(song.id)],['歌曲條目',song.article]]) {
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
      const version=item.audioId?'官方音源 · 可切換 MV':'MV'
      btn.append(element('span',item.title),element('small',item.artist+' · '+version))
      btn.setAttribute('aria-pressed',String(song.title===item.title))
      btn.addEventListener('click',()=>lookup(item))
      $('songs').append(btn)
    }
    show('library')
  }
  bind('songsBtn',library)
  bind('version',()=>{
    if (round || !song.audioId || !song.mvId) return
    const toAudio=song.id===song.mvId
    const id=toAudio?song.audioId:song.mvId
    pick({...song,id,version:toAudio?'audio':'mv'},toAudio
      ? '已切回官方音源，套用它自己的校準。'
      : '已切換到 MV，套用它自己的校準。')
  })
  $('custom').addEventListener('submit',async e=>{
    e.preventDefault()
    const id=Songs.videoId($('link').value.trim())
    if (!id) { $('searchMsg').textContent='請貼上完整的 YouTube 影片網址。'; return }
    const job=++selecting
    $('searchMsg').textContent='查詢 YouTube 顯示名稱…'
    let next={key:'custom',title:'自選 MV',artist:'玩家提供連結',id,version:'mv',defaultBpm:tempo}
    try {
      const info=await Songs.metadata(id)
      next={key:'custom',id,title:info.title,artist:info.channel,channel:info.channel,version:'mv',defaultBpm:tempo}
    } catch { /* A user-provided URL can be opened directly without oEmbed. */ }
    if (!next.defaultBpm) next.defaultBpm=tempo
    if (job===selecting && page==='library') pick(next,'自選網址的官方身分與速度未驗證。暫留目前 BPM，請跟著音樂點拍。')
  })

  const highway=$('highway')
  const blocks=new Map()
  function showLanes(active) {
    highway.replaceChildren()
    blocks.clear()
    highway.hidden=!active
    $('stage').classList.toggle('playing',active)
    for (const drum of round.lanes) {
      const {id,key,name}=drum
      const target=pads[id]
      target.badge.textContent=active?cueText(drum):key
      target.pad.classList.toggle('in-chart',active)
      target.pad.classList.remove('next')
      target.pad.classList.remove('on-beat')
      if (!active) {
        target.lane=null
        target.rail=null
        continue
      }
      const [short,tone]=cues[id]
      const lane=element('div',undefined,'lane')
      lane.style.setProperty('--tone',tone)
      lane.setAttribute('data-drum',id)
      const caption=element('div',name,'caption')
      caption.setAttribute('data-short',short)
      target.lane=lane
      target.rail=element('div',undefined,'rail')
      if (id==='hat' && round.level===2) target.rail.classList.add('sixteenths')
      lane.append(target.rail,caption)
      highway.append(lane)
    }
  }
  function drawNotes(pos) {
    const visible=round.preview(pos)
    for (const [n,{carrier}] of blocks) {
      if (!visible.includes(n)) {
        carrier.remove()
        blocks.delete(n)
      }
    }
    for (const n of visible) {
      if (!blocks.has(n)) {
        const carrier=element('div',undefined,'fall')
        const block=element('span',cueText(R.byId[n.id],n),'note')
        if (n.voice==='open') block.classList.add('open-hat')
        carrier.append(block)
        pads[n.id].rail.append(carrier)
        blocks.set(n,{carrier,block})
      }
      // The bottom edge meets the line at zero, even when a short rail clips the preview.
      const offset=(pos-n.beat)/R.previewBeats
      blocks.get(n).carrier.style.transform='translateY('+offset*100+'%)'
    }
    const beat=visible[0]?.beat
    const next=visible.filter(n=>n.beat===beat)
    for (const {id} of round.lanes) {
      const {pad,lane,badge}=pads[id]
      const upcoming=next.find(n=>n.id===id)
      const imminent=!!upcoming && beat-pos<=.75
      if (id==='hat') {
        const label=cueText(R.byId.hat,upcoming)
        if (badge.textContent!==label) badge.textContent=label
      }
      const onBeat=imminent && pos>=beat
      pad.classList.toggle('next',imminent)
      pad.classList.toggle('on-beat',onBeat)
      lane.classList.toggle('on-beat',onBeat)
    }
    return next.map(n=>n.voice==='open'?'開踩鈸':R.byId[n.id].name).join('＋')
  }
  function lock(active) {
    for (const key of ['bpm','slower','faster','tap','align','clearCalibration','version','songsBtn','settingsBtn','helpBtn','section',
      'localMode','youtubeMode','localSong','localFile','pickFile','clearFile','localPlay','localSeek','localCue']) $(key).disabled=active
    if (localMode) $('preview').hidden=active || !track.duration
    $('setup').hidden=active
    $('progress').hidden=!active
    $('mode').textContent=active?'跟拍挑戰':'自由演奏'
    showLanes(active)
  }
  function start(withMusic) {
    if (localMode && decoding) return
    if (localMode && withMusic && !track.duration) return chooseFile()
    if (round || !activate()) return
    if (waitingSince!==null) {
      waitForDuration(false)
      status()
      return
    }
    hide()
    if (!withMusic) {
      begin('practice',knownDuration || R.practiceDuration(song.key,tempo))
    } else if (localMode) {
      begin('local',track.duration)
    } else if (mounted && !loading && player.duration) {
      begin('video',player.duration)
    } else {
      waitForDuration(true)
      if (!mounted) playVideo()
      else if (!loading && player.state!==1) player.play()
      status('正在讀取影片長度…')
    }
  }
  function begin(source,duration) {
    waitForDuration(false)
    if (source!=='practice') {
      knownDuration=duration
      status()
    }
    const plan=R.arrangement(song.key,tempo,duration,knownDuration?calibration.offset:0)
    const scope=$('section').value
    if (scope!=='full' && !plan.sections.some(s=>s.id===scope)) {
      notice('伴奏太短，請選「整首歌曲」練習。')
      return
    }
    track.pause()
    round=new R.Challenge(level,plan,scope)
    round.source=source
    videoRound=source==='video'
    localRound=source==='local'
    if (localMode) round.seekTime=round.start
    paused=holding=seeking=false
    counting=true
    anchor=round.start-4*round.interval
    if (localRound) scheduleLocal(anchor-.09)
    else localOrigin=stamp()+.09-anchor
    if (videoRound) {
      player.pause()
      player.seek(round.seekTime)
    }
    lastTick=-1
    lastBeat=-1
    prevScore=-1
    previousTime=round.seekTime
    previousStamp=stamp()
    lock(true)
    $('bar').max=duration
    update(clock())
    $('stage').scrollIntoView({block:'nearest'})
  }
  // Schedule both the backing and remaining count-in clicks on the audio clock.
  // A late animation frame cannot delay the downbeat or lengthen the section.
  function scheduleLocal(from) {
    const now=drums.ctx.currentTime
    const offset=Math.max(round.start,from)
    track.play(now+(offset-from),offset,round.end,finish)
    for (let i=0;i<4;i++) {
      const beat=anchor+i*round.interval
      if (beat>=from) countStops.push(drums.hit('tick',i===0?.78:.5,0,now+(beat-from),i===0))
    }
  }
  function stopLocal() {
    track.pause()
    for (const stop of countStops) stop()
    countStops=[]
  }
  function clear() {
    if (localRound) stopLocal()
    lock(false)
    round=null
    paused=holding=videoRound=localRound=counting=seeking=false
    if (localMode) localControls()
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
    freeze=holding?previousTime:clock()
    if (localRound && freeze>=round.end) return finish()
    paused=true
    if (localRound) stopLocal()
    if (videoRound && player.state===1) player.pause()
    $('resumeText').textContent=R.levels[level]+' · '+tempo+' BPM　｜　'+round.sectionAt(freeze).name+' · '+timeText(Math.max(round.seekTime,freeze))
    show('break')
  }
  function resume() {
    if (!round || !paused || !activate()) return
    if (videoRound && !counting && !seeking && player.position!==null && Math.abs(player.time-freeze)>.65) {
      cancel('影片已跳轉，請重新開始同步挑戰。')
      return
    }
    hide()
    paused=false
    if (localRound) {
      scheduleLocal(freeze)
    } else if (videoRound && !counting) {
      holding=player.state!==1
      if (holding) {
        $('mode').textContent='等待播放'
        player.play()
      }
    } else localOrigin=stamp()-freeze
    previousTime=counting?round.seekTime:freeze
    previousStamp=stamp()
  }
  function finish() {
    round.advance(Infinity)
    history=round
    const {rank,score,counts,maxCombo,extra}=history
    const key=account(round.source)
    const record=score>(best[key]||0)
    if (record) { best[key]=score; save() }
    const stopVideo=videoRound && player.state!==0
    $('bar').value=round.end
    clear()
    if (stopVideo) player.pause()
    resetClock()
    $('rank').textContent=rank
    $('finalScore').textContent=score.toLocaleString('en-US')
    $('summary').textContent=history.name+' · '+R.levels[level]+' · '+tempo+' BPM'+(record?' · 刷新紀錄！':'')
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
  bind('start',()=>start(true))
  bind('practice',()=>start(false))
  bind('pauseBtn',pauseRound)
  bind('quit',()=>cancel())
  bind('resume',resume)
  bind('clearCalibration',clearCalibration)
  bind('again',()=>start(history.source!=='practice'))
  bind('share',async()=>{
    const text='Lilac Beats 爵士鼓挑戰｜'+song.title+' · '+history.name+' · '+R.levels[level]+' '+tempo+' BPM，'+history.rank+' 級，'+history.score+' 分，最高 '+history.maxCombo+' 連擊！'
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
    const now=clock()
    // An input can reach the audio downbeat just before the next animation frame.
    const ready=round && !paused && !holding && now<round.end &&
      (!counting || (!videoRound && now>=round.start-1e-8))
    const hit=ready && (!videoRound || (player.state===1 && player.position!==null))
      ? round.hit(drum.id,now-prefs.delay/1000) : null
    drums.hit(voice,volume*(hit?.velocity ?? 1),(drum.x/600-1)*.54)
    const target=pads[drum.id]
    flash(target.image,'struck')
    target.pad.classList.add('flash')
    clearTimeout(target.timer)
    target.timer=setTimeout(()=>target.pad.classList.remove('flash'),118)
    if (!prefs.motion) {
      const glow=element('div',undefined,'flare')
      glow.style.left=x/12+'%'
      glow.style.top=y/7.7+'%'
      kit.append(glow)
      setTimeout(()=>glow.remove(),260)
    }
    flash($('meter'),'hot')
    $('instrument').textContent=({open:'開踩鈸',bell:'節奏鈸 · 鈸帽',rim:'小鼓 · 鼓框'})[voice] || drum.name
    if (hit) feedback(hit.grade===1 ? (hit.dt<0?'良好 · 偏早':'良好 · 偏晚') : ['完美','','漏接','多敲'][hit.grade],hit.grade>=2)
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
    if (e.ctrlKey || e.metaKey || e.isComposing || ['INPUT','SELECT'].includes(e.target.tagName)) return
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
    const origin=round && !counting ? round.start : mounted && !counting ? calibration.offset : anchor
    const beat=Math.floor((now-origin)*tempo/60)
    if (beat!==lastBeat) {
      beats.forEach((el,i)=>el.classList.toggle('on',i===((beat%4)+4)%4))
      lastBeat=beat
    }
    const pulse=counting ? !localRound : click || round?.source==='practice'
    if (pulse && beat>=0 && beat!==lastTick && drums.ctx?.state==='running') {
      drums.hit('tick',beat%4===0?.78:.5,0,0,beat%4===0)
      lastTick=beat
    }
  }
  function update(now) {
    if (now>=round.end) {
      finish()
      return
    }
    const adjusted=counting ? Math.min(round.start,now-prefs.delay/1000) : now-prefs.delay/1000
    const pos=round.position(adjusted)
    const misses=counting?[]:round.advance(adjusted)
    if (misses.length) feedback('漏接',true)
    const targets=drawNotes(pos)
    const count=clamp(Math.ceil((round.start-now)/round.interval),1,4)
    const label=counting?'準備 · '+count+' 拍':targets||'收尾'
    if (lastName!==label) $('upcoming').textContent=lastName=label
    const current=round.sectionAt(now)
    if ($('mode').textContent!==current.name) $('mode').textContent=current.name
    if (prevScore!==round.score) {
      $('score').textContent=round.score.toLocaleString('en-US')
      prevScore=round.score
    }
    if (+$('combo').textContent!==round.combo) $('combo').textContent=round.combo
    const elapsed=clamp(now,round.seekTime,round.end)
    $('bar').value=elapsed
    const time=timeText(elapsed)+' / '+timeText(round.plan.duration)
    if ($('songTime').textContent!==time) $('songTime').textContent=time
  }
  function tick() {
    const sys=stamp()
    if (!round && localMode && track.source) previewTime()
    if (mounted && !round) {
      const duration=player.duration
      if (duration && duration!==knownDuration) {
        knownDuration=duration
        bestLabel()
      }
      if (waitingSince!==null) {
        if (!loading && duration) begin('video',duration)
        else if (sys-waitingSince>20) {
          waitForDuration(false)
          status('未取得影片長度，請確認影片可以播放後再試。')
        }
      }
    }
    if (paused) return
    if (counting && clock()>=round.seekTime) {
      counting=false
      if (videoRound) {
        seeking=holding=true
        previousStamp=sys
        $('mode').textContent='等待播放'
        player.play()
      }
    }
    if (videoRound && !counting && !syncVideo(sys)) return
    const now=clock()
    if (videoRound && !counting && Math.abs(now-previousTime-(sys-previousStamp)*player.speed)>.62) {
      cancel('影片播放位置已跳轉，已停止計分，請重新對拍。')
      return
    }
    light(now)
    if (round) update(now)
    if (!counting) previousTime=now
    previousStamp=sys
  }
  function frame() {
    tick()
    requestAnimationFrame(frame)
  }
  function background() {
    waitForDuration(false)
    pauseRound()
    if (!round && localMode) {
      track.pause()
      localControls()
    }
    if (player.state===1) player.pause()
    if (click) metronome(false)
  }
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) background() })
  window.addEventListener('pagehide',background)
  function closeSheet() {
    if (page==='break') return resume()
    if (page==='mix' && paused) return show('break')
    ++selecting
    hide()
  }
  bind('close',closeSheet)
  $('modal').addEventListener('cancel',e=>{ e.preventDefault(); closeSheet() })
  bind('helpBtn',()=>show('help'))
  bind('settingsBtn',()=>show('mix'))
  bind('pauseMix',()=>show('mix'))
  bind('reset',()=>{ prefs={...defaults}; apply(); save() })
  bind('toggleKeys',()=>{
    prefs.keys=!prefs.keys
    apply('keys')
    save()
  })
  bind('fullBtn',async()=>{
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
      else throw Error()
    } catch { notice('iPhone 請從 Safari 分享選單加入主畫面，再從圖示開啟。') }
  })
  for (const id of [...sliders,'motion']) {
    $(id).addEventListener('input',()=>{
      prefs[id]=id==='motion'?$(id).checked:+$(id).value
      apply(id)
      save()
    })
  }
  apply()
  changeLevel(level)
  drums.prepare()
  switchMode(true)
  frame()
})()

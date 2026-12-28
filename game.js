(() => {
  'use strict'
  const $ = id => document.getElementById(id)
  const all = sel => [...document.querySelectorAll(sel)]
  const R = Rhythm
  const audio = new Sound.Engine()
  const pads = all('.pad')
  const lanes = all('.lane')
  const choices = all('[data-level]')
  const modal = $('modal')
  const sheets = { how: '玩法說明', pause: '演奏暫停', settings: '遊戲設定', results: '演奏結束' }
  const storageKey = 'lilac-beats-v1'
  const initial = {
    music: 82, drums: 85, offset: 0, speed: 1, muted: false,
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  const settings = { ...initial }
  let level = 1
  const best = [0,0,0]
  let phase = 'home'
  let sheet = ''
  let round, raf, previewTimer, messageTimer, catTimer
  let pausedTime = 0, from = 0, pending = 0
  let lastBar, lastScore, lastCombo, lastSecond
  let travel = 0, lastFrame = 0
  let preview = false
  const drops = new Map()
  const activePulses = Array(4)
  const results = ['完美','良好','擦邊','漏接','多敲']
  const colors = ['#ffe980','#83fff0','#d5b9ff','#ff91af','#ffae7b']
  const padNumber = value => String(value).padStart(7,'0')
  function clock(seconds) {
    const whole = Math.max(0,Math.ceil(seconds))
    return String(Math.floor(whole/60)).padStart(2,'0') + ':' + String(whole%60).padStart(2,'0')
  }

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey))
      if (!data) return
      if ([0,1,2].includes(data.level)) level = data.level
      for (const i of [0,1,2]) {
        const n = data.best?.[i]
        if (Number.isInteger(n) && n>=0 && n<=1000000) best[i] = n
      }
      for (const key of ['muted','reduce']) {
        if (typeof data.settings?.[key] === 'boolean') settings[key] = data.settings[key]
      }
      for (const key of ['music','drums','offset']) {
        const n = data.settings?.[key]
        if (Number.isFinite(n) && n >= +$(key).min && n <= +$(key).max) settings[key] = n
      }
      if ([.8,1,1.25].includes(data.settings?.speed)) settings.speed = data.settings.speed
    } catch { /* The game still works when private browsing blocks storage. */ }
  }
  function save() {
    try {
      localStorage.setItem(storageKey,JSON.stringify({ best, level, settings }))
    } catch { /* Keep this session's records in memory. */ }
  }
  function choose(value) {
    level = value
    choices.forEach((button,i) => button.setAttribute('aria-pressed',String(level===i)))
    $('bestScore').textContent = padNumber(best[level])
  }
  function applySettings() {
    audio.setMix({ music:settings.music/100, drums:settings.drums/100, muted:settings.muted })
    $('game').classList.toggle('reduce',settings.reduce)
    const label = settings.muted ? '開啟聲音' : '靜音'
    $('mute').setAttribute('aria-label',label)
    $('mute').setAttribute('aria-pressed',String(settings.muted))
    $('mute').title = label
    $('speakerIcon').setAttribute('href',settings.muted ? '#silent' : '#loud')
    for (const key of ['music','drums','offset']) {
      $(key).value = settings[key]
      $(key+'Value').textContent = settings[key]+(key==='offset'?' ms':'%')
    }
    $('speed').value = settings.speed
    $('reduce').checked = settings.reduce
  }
  function message(text) {
    clearTimeout(messageTimer)
    $('toast').textContent = text
    $('toast').hidden = false
    messageTimer = setTimeout(()=>$('toast').hidden=true,2200)
  }
  function show(page) {
    sheet = page
    for (const id of Object.keys(sheets)) $(id).hidden = id !== page
    $('audioError').hidden = true
    $('dialogTitle').textContent = sheets[page]
    $('closeBtn').hidden = ['pause','results'].includes(page)
    if (!modal.open) modal.showModal()
    modal.querySelector('.sheet').scrollTop = 0
    $({pause:'resume',how:'gotIt',settings:'closeBtn',results:'again'}[page]).focus({preventScroll:true})
  }
  function hide() {
    sheet = ''
    if (modal.open) modal.close()
  }
  function dismiss() {
    if (sheet==='pause') start(true)
    else if (sheet==='results') home()
    else if (phase==='paused') show('pause')
    else hide()
  }
  function soundError() {
    if (sheet) $('audioError').hidden = false
    else message('無法啟動音訊，請確認瀏覽器允許音訊播放。')
  }
  function stopPreview() {
    clearTimeout(previewTimer)
    if (preview) audio.stop()
    preview = false
    $('listenLabel').textContent = '試聽'
    $('listen').setAttribute('aria-pressed','false')
    $('listen').title = '試聽副歌'
  }
  async function listen() {
    const job = ++pending
    if (preview) return stopPreview()
    try {
      await audio.unlock()
      if (pending !== job || phase !== 'home' || document.hidden) return
      if (settings.muted || settings.music === 0) {
        settings.muted = false
        if (!settings.music) settings.music = initial.music
        applySettings()
        save()
      }
      audio.start(16*R.bar,0)
      preview = true
      $('listenLabel').textContent = '停止'
      $('listen').title = '停止試聽'
      $('listen').setAttribute('aria-pressed','true')
      previewTimer = setTimeout(stopPreview,(8*R.bar+.05)*1000)
    } catch { soundError() }
  }
  function home() {
    ++pending
    stopPreview()
    hide()
    audio.stop()
    cancelAnimationFrame(raf)
    clearNotes()
    phase = 'home'
    round = null
    $('game').classList.remove('playing')
    $('stage').hidden = true
    $('home').hidden = false
    choose(level)
    $('start').focus({preventScroll:true})
  }
  async function start(resume=false) {
    const job = ++pending
    stopPreview()
    try {
      await audio.unlock()
      if (pending !== job || document.hidden) return
      from = resume ? Math.max(0,pausedTime) : 0
      audio.start(from,resume && from>0 ? 3 : 4)
    } catch { soundError(); return }
    if (!resume) round = new R.Round(level)
    lastBar = lastSecond = lastScore = lastCombo = -1
    phase = 'play'
    hide()
    $('home').hidden = true
    $('stage').hidden = false
    $('game').classList.add('playing')
    $('toast').hidden = true
    $('pauseBtn').focus({preventScroll:true})
    clearNotes()
    measure()
    frame()
  }
  function pause() {
    if (phase !== 'play') return
    phase = 'paused'
    pausedTime = Math.max(from,audio.time)
    cancelAnimationFrame(raf)
    audio.stop()
    $('pauseInfo').textContent = R.levels[level]+'模式　'+clock(pausedTime)+' / '+clock(R.length)
    show('pause')
  }
  function finish() {
    audio.stop()
    phase = 'results'
    const isRecord = round.score > best[level]
    if (isRecord) { best[level] = round.score; save() }
    const full = round.maxCombo === round.notes.length
    $('summary').textContent = '夕照海岸　◆　'+R.levels[level]+'　◆　'+round.notes.length+' 音符'
    $('rank').textContent = round.grade
    $('finalScore').textContent = padNumber(round.score)
    const badges = []
    if (round.score===1000000) badges.push('全部完美！')
    else if (full) badges.push('全連擊！')
    if (isRecord) badges.push('刷新最高分！')
    $('record').textContent = badges.join('　') || '最高分　'+padNumber(best[level])
    const data = [...round.counts,round.extra,round.maxCombo]
    all('#stats dd').forEach((el,i)=>el.textContent=data[i])
    $('shared').hidden = true
    show('results')
  }
  async function share() {
    const text = '我在 Lilac Beats 的'+R.levels[level]+'模式拿到 '+round.grade+' 級，'+
      round.score+' 分，最高 '+round.maxCombo+' 連擊！一起來打鼓吧！'
    const url = location.protocol.startsWith('http') ? location.href.split('#')[0] : ''
    if (navigator.share) {
      try {
        await navigator.share({ title:'Lilac Beats', text, ...(url ? {url} : {}) })
        return
      } catch (e) { if (e.name==='AbortError') return }
    }
    const contents = text+' '+url
    try {
      await navigator.clipboard.writeText(contents)
      $('shared').textContent = '已複製成績，貼給朋友吧！'
    } catch {
      $('shared').textContent = contents
    }
    $('shared').hidden = false
    $('shared').scrollIntoView({block:'nearest'})
  }

  function measure() {
    travel = $('field').clientHeight*.93
    $('beatGrid').style.backgroundSize = '100% '+(travel*settings.speed/3.2)+'px'
  }
  function clearNotes() {
    for (const el of drops.values()) el.remove()
    drops.clear()
    all('.verdict').forEach(el=>el.remove())
  }
  function drawNotes(now) {
    const duration = R.beat * 3.2 / settings.speed
    const progress = now / R.beat
    const beatY = travel * (1-(Math.ceil(progress)-progress)*settings.speed/3.2)
    $('beatGrid').style.backgroundPositionY = beatY+'px'
    $('field').classList.toggle('beat',!settings.reduce && progress-Math.floor(progress)<.18)
    for (const [n,el] of drops) {
      if (n.result !== undefined || n.time>now+duration+.2) {
        el.remove()
        drops.delete(n)
      }
    }
    for (let i=round.cursor; i<round.notes.length; i++) {
      const n = round.notes[i]
      if (n.time > now+duration+.2) break
      if (n.result !== undefined) continue
      if (!drops.has(n)) {
        const el = document.createElement('div')
        el.className = 'drop'
        el.textContent = R.keys[n.lane].toUpperCase()
        lanes[n.lane].append(el)
        drops.set(n,el)
      }
      const y = travel * (1-(n.time-now)/duration)
      drops.get(n).style.transform = 'translateY('+y+'px)'
    }
  }
  function report(lane,result,delta) {
    const el = document.createElement('div')
    const earlyLate = result===2 ? (delta<0?'早':'晚') : ''
    el.className = 'verdict'
    el.textContent = results[result] + (earlyLate?'・偏'+earlyLate:'')
    el.style.color = colors[result]
    const prev = lanes[lane].querySelector('.verdict')
    if (prev) prev.remove()
    lanes[lane].append(el)
    setTimeout(()=>el.remove(),450)
  }
  function updateHUD(now) {
    const t = Math.max(from,now,0)
    const remaining = Math.ceil(R.length-t)
    if (remaining !== lastSecond) {
      $('remaining').textContent = clock(remaining)
      lastSecond = remaining
    }
    const bar = Math.floor(t/R.bar)
    if (bar !== lastBar) {
      const section = R.sections.filter(([start])=>start<=bar).at(-1)[1]
      $('progressInfo').textContent = R.levels[level]+'・'+section
      lastBar = bar
    }
    if (round.score !== lastScore) {
      $('score').textContent = padNumber(round.score)
      lastScore = round.score
    }
    if (lastCombo !== round.combo) {
      $('combo').textContent = round.combo
      $('combo').parentElement.classList.toggle('fever',round.combo>=30)
      lastCombo = round.combo
    }
    $('progress').style.width = Math.min(100,t*100/R.length)+'%'
    const beatsLeft = Math.min(from>0?3:4,Math.ceil((from-now)/R.beat))
    const count = beatsLeft>0 ? String(beatsLeft) : ''
    $('cue').hidden = from>0 || now> -2.4*R.beat || settings.speed<1 && now> -3*R.beat
    if ($('countdown').textContent!==count) $('countdown').textContent = count
  }
  function frame() {
    if (phase !== 'play') return
    lastFrame = performance.now()
    const now = audio.time - settings.offset/1000
    for (const miss of round.advance(now)) report(miss.lane,3)
    updateHUD(now)
    drawNotes(now)
    if (now >= R.length) { finish(); return }
    raf = requestAnimationFrame(frame)
  }
  function drum(lane,eventTime) {
    if (sheet || (phase!=='play' && phase!=='home')) return
    const pad = pads[lane]
    // Judge the hardware event, independent of frame rate and audio initialization.
    if (phase === 'play') {
      const lag = performance.now() - eventTime
      const correction = lag>=0 && lag<100 && eventTime>=lastFrame ? lag/1000 : 0
      const now = audio.time - settings.offset/1000 - correction
      if (now >= from - round.windows[2]) {
        const outcome = round.strike(lane,now)
        if (outcome) report(lane,outcome.result,outcome.delta)
        updateHUD(now)
      }
    }
    clearTimeout(activePulses[lane])
    pad.classList.remove('pulse')
    void pad.offsetWidth
    pad.classList.add('pulse')
    lanes[lane].classList.add('pulse')
    activePulses[lane] = setTimeout(()=>{
      pad.classList.remove('pulse')
      lanes[lane].classList.remove('pulse')
    },140)
    if (audio.ctx?.state==='running') audio.strike(lane)
    else audio.unlock().then(()=>audio.strike(lane)).catch(soundError)
  }
  function bind(id,handler) { $(id).addEventListener('click', handler) }
  bind('start',()=>start())
  bind('listen',listen)
  bind('pauseBtn',pause)
  bind('resume',()=>start(true))
  bind('again',()=>start())
  bind('retry',()=>start())
  bind('exit',home)
  bind('back',home)
  bind('share',share)
  bind('helpBtn',()=>show('how'))
  bind('settingsBtn',()=>show('settings'))
  bind('pauseSettings',()=>show('settings'))
  bind('gotIt',dismiss)
  bind('done',dismiss)
  bind('closeBtn',dismiss)
  bind('mute',()=>{
    settings.muted = !settings.muted
    applySettings()
    save()
  })
  bind('cat',async()=>{
    try {
      await audio.unlock()
      audio.meow()
      clearTimeout(catTimer)
      $('cat').classList.add('sing')
      catTimer = setTimeout(()=>$('cat').classList.remove('sing'),540)
    } catch { soundError() }
  })
  bind('reset',()=>{
    Object.assign(settings,initial)
    applySettings()
    save()
  })
  for (const key of ['music','drums','offset','speed','reduce']) {
    $(key).addEventListener('input',()=>{
      settings[key] = key==='reduce' ? $(key).checked : +$(key).value
      if (key==='music' || key==='drums') settings.muted = false
      applySettings()
      save()
    })
  }
  choices.forEach((button,i)=>button.addEventListener('click',()=>{ choose(i); save() }))
  pads.forEach((pad,i)=>{
    const hit = event=>{
      if (event.button!==0) return
      event.preventDefault()
      drum(i,event.timeStamp)
    }
    pad.addEventListener('pointerdown',hit)
    lanes[i].addEventListener('pointerdown',hit)
    // Keyboard activation and assistive technology synthesize clicks with detail 0.
    pad.addEventListener('click',e=>{ if (e.detail===0) drum(i,e.timeStamp) })
  })
  modal.addEventListener('cancel',e=>{ e.preventDefault(); dismiss() })
  modal.addEventListener('click',e=>{
    if (e.target===modal && (sheet==='settings' || sheet==='how')) dismiss()
  })
  document.addEventListener('keydown',e=>{
    if (e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
    if (sheet) {
      if (sheet==='pause' && e.code==='Space') {
        e.preventDefault()
        if (!e.repeat) start(true)
      }
      return
    }
    const key = e.code?.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase()
    const lane = R.keys.indexOf(key)
    if (lane>=0 && key.length===1) {
      e.preventDefault()
      if (!e.repeat) drum(lane,e.timeStamp)
    } else if (e.code==='Space' || (e.code==='Escape' && phase==='play')) {
      e.preventDefault()
      if (e.repeat) return
      if (phase==='play') pause()
      else if (phase==='home') start()
    }
  })
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) return
    ++pending
    pause()
    stopPreview()
  })
  window.addEventListener('pagehide',()=>{ ++pending; pause(); stopPreview() })
  window.addEventListener('blur',pause)
  window.addEventListener('resize',measure)
  if (window.ResizeObserver) new ResizeObserver(measure).observe($('field'))
  load()
  applySettings()
  choose(level)
  $('duration').textContent = clock(R.length)
})()

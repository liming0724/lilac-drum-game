// These are the verified YouTube versions selected for the game. Audio uploads
// are used by default where an official Topic upload is available. MV IDs stay
// in the entry so the player can switch versions without a network lookup.
const Songs = (() => {
  const list=[
    {key:'iu-lilac',title:'LILAC',artist:'IU',page:'Lilac (IU song)',id:'04tYkKUPPv4',audioId:'04tYkKUPPv4',mvId:'v7bnOxV4jAc',channel:'IU - Topic',bpm:115},
    {key:'iu-blueming',title:'Blueming',artist:'IU',page:'Blueming',id:'I0_ZXHzKysc',audioId:'I0_ZXHzKysc',mvId:'D1PvIWdJ8xo',channel:'IU - Topic',bpm:106},
    {key:'iu-celebrity',title:'Celebrity',artist:'IU',page:'Celebrity (IU song)',id:'0-q1KafFCLU',mvId:'0-q1KafFCLU',channel:'1theK',bpm:100},
    {key:'iu-love-wins-all',title:'Love wins all',artist:'IU',page:'Love Wins All',id:'JleoAppaxi0',mvId:'JleoAppaxi0',channel:'IU Official',bpm:101},
    {key:'iu-eight',title:'Eight',artist:'IU',page:'Eight (song)',id:'TgOu00Mf3kI',mvId:'TgOu00Mf3kI',channel:'1theK',bpm:120},
    {key:'bts-dynamite',title:'Dynamite',artist:'BTS',page:'Dynamite (BTS song)',id:'eOGHYnhEABA',audioId:'eOGHYnhEABA',mvId:'gdZLi9oWNZg',channel:'Bts - Topic',bpm:114},
    {key:'blackpink-how-you-like-that',title:'How You Like That',artist:'BLACKPINK',page:'How You Like That',id:'VFo2Y_DqGTk',audioId:'VFo2Y_DqGTk',mvId:'ioNng23DkIM',channel:'BLACKPINK - Topic',bpm:130}
  ]
  const watch=id=>'https://www.youtube.com/watch?v='+id
  const article=title=>'https://en.wikipedia.org/wiki/'+encodeURIComponent(title.replaceAll(' ','_'))
  function videoId(link) {
    try {
      if (typeof link!=='string') return ''
      const u=new URL(link.startsWith('//') ? 'https:'+link : link)
      if (!/^https?:$/.test(u.protocol)) return ''
      const host=u.hostname.replace(/^(www\.|m\.|music\.)/,'')
      let id=''
      if (host==='youtu.be') id=u.pathname.split('/')[1]
      if (host==='youtube.com') {
        if (u.pathname==='/watch') id=u.searchParams.get('v')
        else if (/^\/(embed|shorts)\//.test(u.pathname)) id=u.pathname.split('/')[2]
      }
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id:''
    } catch { return '' }
  }
  async function json(url) {
    const controller = new AbortController()
    const timer=setTimeout(()=>controller.abort(),6500)
    try {
      const r=await fetch(url,{signal:controller.signal,credentials:'omit'})
      if (!r.ok) throw Error('metadata unavailable')
      return await r.json()
    } finally { clearTimeout(timer) }
  }
  async function metadata(id) {
    const query=encodeURIComponent(watch(id))
    // Only title and publisher fields are used. Never insert oEmbed HTML.
    for (const endpoint of ['https://www.youtube.com/oembed?format=json&url=', 'https://noembed.com/embed?url=']) {
      try {
        const data=await json(endpoint+query)
        if (!data.title || !data.author_name) continue
        return {title:data.title,channel:data.author_name,url:data.author_url||'',source:endpoint+query}
      } catch { /* Try the metadata proxy if the browser blocks direct oEmbed. */ }
    }
    throw Error('無法取得 YouTube 影片資料')
  }
  function matches(song,info) {
    const clean=str=>str.toLowerCase().replace(/[^a-z0-9]/g,'')
    const title=clean(info.title)
    if (!title.includes(clean(song.title)) || !title.includes(clean(song.artist))) return false
    if (!/m\s*\/?\s*v|music video/i.test(info.title) || /teaser|reaction|cover|making|choreography|behind|dance practice/i.test(info.title)) return false
    const channel=clean(info.channel)
    const expected={
      IU:['iuofficial','1thek','1thekwonderk','edamentertainment'],
      BTS:['hybelabels','bighitlabels','bighitentertainment'],
      BLACKPINK:['blackpink']
    }
    return expected[song.artist].includes(channel)
  }
  function tempo(text) {
    const values=[...text.matchAll(/\b(\d{2,3}(?:\.\d+)?)\s*(?:beats per minute|bpm)\b/gi)]
      .map(m=>Number(m[1])).filter(n=>n>=40 && n<=240)
    return new Set(values).size===1?values[0]:null
  }
  const api='https://en.wikipedia.org/w/api.php?origin=*&format=json&formatversion=2&redirects=1&'
  async function lookup(song) {
    const title=encodeURIComponent(song.page)
    const links=json(api+'action=parse&prop=externallinks&page='+title)
    const articleMeta=json(api+'action=query&prop=extracts%7Cpageprops&explaintext=1&titles='+title)
      .then(result=>result.query.pages[0]).catch(()=>null)
    let citations
    try { citations=(await links).parse.externallinks } catch { citations=[] }
    const page=await articleMeta
    const item=page?.pageprops?.wikibase_item
    const ids=[...new Set([song.id,...citations.map(videoId)].filter(Boolean))].slice(0,5)
    if (!ids.length && /^Q\d+$/.test(item)) {
      try {
        const data=await json('https://www.wikidata.org/wiki/Special:EntityData/'+item+'.json')
        for (const claim of data.entities[item].claims.P1651 || []) {
          const id=claim.mainsnak.datavalue?.value
          if (id && videoId(watch(id))===id && ids.length<5) ids.push(id)
        }
      } catch { /* No public video reference. */ }
    }
    const choices=await Promise.all(ids.map(async id=>{
      try {
        const info=await metadata(id)
        if (matches(song,info)) return {id,...info}
      } catch { /* No verified result. Never invent a replacement ID. */ }
    }))
    const video=choices.find(Boolean)
    return {video,bpm:tempo(page?.extract||''),article:article(page?.title||song.page)}
  }

  let apiPromise
  function loadAPI() {
    if (window.YT?.Player) return Promise.resolve(window.YT)
    if (apiPromise) return apiPromise
    apiPromise=new Promise((resolve,reject)=>{
      const tag=document.createElement('script')
      const timeout=setTimeout(fail,12000)
      function fail() {
        clearTimeout(timeout)
        tag.remove()
        apiPromise=null
        reject(Error('無法連上 YouTube，請檢查網路或內容阻擋設定。'))
      }
      window.onYouTubeIframeAPIReady=()=>{
        clearTimeout(timeout)
        resolve(window.YT)
      }
      tag.onerror=fail
      tag.src='https://www.youtube.com/iframe_api'
      document.head.append(tag)
    })
    return apiPromise
  }
  class Player {
    constructor(container,events) {
      this.container=container
      this.events=events
      this.job=0
      this.state=-1
    }
    clear() {
      this.job++
      clearTimeout(this.timer)
      this.instance?.destroy()
      this.instance=null
      this.sample=null
      this.container.replaceChildren()
      this.state=-1
    }
    async mount(id,autoplay=true) {
      this.clear()
      const n=this.job
      try {
        const YT=await loadAPI()
        if (n!==this.job) return
        const embed=document.createElement('div')
        this.container.replaceChildren(embed)
        const current=fn=>e=>{ if (n===this.job) fn(e) }
        const options={playsinline:1,controls:1,rel:0,autoplay:autoplay?1:0}
        if (location.protocol.startsWith('http')) options.origin=location.origin
        this.timer=setTimeout(current(()=>this.events.fail('播放器沒有回應。請確認網路或改至 YouTube 觀看。')),14000)
        this.instance=new YT.Player(embed,{
          width:'100%',height:'100%',videoId:id,playerVars:options,
          events:{
            onReady:current(e=>{
              clearTimeout(this.timer)
              this.events.ready()
              // Some clients only expose the duration once playback has begun.
              if (autoplay || !this.duration) e.target.playVideo()
            }),
            onStateChange:current(e=>{
              this.state=e.data
              this.events.state(e.data)
            }),
            onPlaybackRateChange:current(()=>this.events.rate()),
            onAutoplayBlocked:current(()=>this.events.blocked()),
            onError:current(e=>{
              const messages={
                2:'影片網址無效',5:'瀏覽器無法播放這支影片',100:'影片已下架或設為私人',
                101:'發布者不允許嵌入播放',150:'發布者不允許嵌入播放',
                153:'YouTube 無法驗證網站來源。請從 HTTPS 網站開啟'
              }
              this.events.fail(messages[e.data] || 'YouTube 播放錯誤 '+e.data)
            })
          }
        })
      } catch (err) { if (n===this.job) this.events.fail(err.message) }
    }
    get duration() {
      const duration=this.instance?.getDuration?.()
      return Number.isFinite(duration) && duration>0 ? duration:0
    }
    get position() { return this.instance?.getCurrentTime?.()||0 }
    seek(time) {
      this.sample=null
      this.instance.seekTo(time,true)
    }
    get time() {
      const t=this.position
      const now=performance.now()/1000
      // Some IFrame clients update getCurrentTime in coarse steps. Interpolate
      // between fresh samples, never advancing indefinitely on a stalled player.
      if (this.state!==1 || !this.sample || t!==this.sample.value) {
        this.sample={value:t,at:now}
        return t
      }
      return t+Math.min(.28,now-this.sample.at)*this.speed
    }
    get speed() { return this.instance?.getPlaybackRate?.()||1 }
    setVolume(value) { this.instance?.setVolume?.(value) }
    pause() { this.instance?.pauseVideo?.() }
    play() { this.instance?.playVideo?.() }
  }
  return { list,videoId,watch,article,lookup,tempo,metadata,matches,Player }
})()
if (typeof module!=='undefined') module.exports=Songs

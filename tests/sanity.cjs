'use strict'
const assert = require('node:assert/strict')
const R = require('../rhythm.js')
const S = require('../sound.js')

for (let level=0; level<3; level++) {
  const round = new R.Round(level)
  const { notes } = round
  assert.equal(notes.length, [172,269,461][level])
  const laneTimes = [-1,-1,-1,-1]
  for (const [i,n] of notes.entries()) {
    assert(n.lane>=0 && n.lane<4)
    assert(n.time>=0 && n.time<R.length)
    assert(n.time - laneTimes[n.lane] >= R.beat/4-1e-8)
    laneTimes[n.lane] = n.time
    if (i) assert(level===2 ? n.time>=notes[i-1].time : n.time>notes[i-1].time)
    if (i>=2) assert(n.time>notes[i-2].time)
    assert.equal(round.strike(n.lane,n.time).result,0)
  }
  round.advance(R.length)
  assert.equal(round.maxCombo,notes.length)
  assert.equal(round.score,1000000)
  assert.equal(round.grade,'S+')
  assert.deepEqual(round.counts,[notes.length,0,0,0])
  const idle = new R.Round(level)
  assert.equal(idle.advance(R.length).length,notes.length)
  assert.equal(idle.advance(R.length).length,0)
  assert.deepEqual(idle.counts,[0,0,0,notes.length])
  assert.equal(idle.score,0)
  const messy = new R.Round(level)
  for (let k=0;k<notes.length;k++) {
    const {lane,time} = notes[k]
    if (k%5) messy.strike(lane,time + [-.1,0,.01,.11,-.09][k%5])
  }
  messy.advance(R.length)
  assert.equal(messy.counts.reduce((a,b)=>a+b,0),notes.length)
  assert(messy.score>0 && messy.score<1000000)
  console.log(R.levels[level], notes.length,'notes, perfect / idle / mixed rounds OK')
}

const r = new R.Round(1)
assert.equal(r.strike(1,-.3),null)
assert.equal(r.extra,0)
assert.equal(r.strike(2,.07).result,1)
const earned = r.score
assert.equal(r.strike(2,.08).result,4)
assert.equal(r.combo,0)
assert(r.score<earned)
const second = r.notes[1]
assert.equal(r.strike(second.lane,second.time+.125).result,2)
assert.equal(r.advance(r.notes[2].time+.17).length,1)
assert.equal(r.maxCombo,1)
assert.equal(r.combo,0)
assert.equal(r.extra,1)

assert.equal(R.bpm,115)
assert.equal(R.phrases.length*R.bar,R.length)
const pcm = {}
for (const name of Object.keys(S.bank)) {
  const samples = S.sample(name)
  assert(samples.every(Number.isFinite))
  assert(samples.some(x=>Math.abs(x)>.1))
  pcm[name] = samples
}
const mix = new Float32Array(Math.ceil(S.rate*R.length))
for (const [index,e] of S.score.entries()) {
  assert(e.time>=0 && e.time<R.length && (!index || e.time>=S.score[index-1].time))
  assert(e.duration>0 && e.speed>0 && e.volume>0 && Math.abs(e.pan)<=1)
  const data = pcm[e.voice]
  const start = Math.round(e.time*S.rate)
  const length = Math.min(data.length/e.speed,e.duration*S.rate,mix.length-start)
  for (let i=0;i<length;i++) {
    const fade = Math.min(1,(length-i)/(.04*S.rate))
    mix[start+i] += data[Math.floor(e.speed*i)] * e.volume * fade
  }
}
const peak = mix.reduce((max,x)=>Math.max(max,Math.abs(x)),0)
const rms = Math.sqrt(mix.reduce((n,x)=>n+x*x,0)/mix.length)
console.log('Music:',S.score.length,'events, mono peak',peak.toFixed(3),'RMS',rms.toFixed(3))
assert(peak<1.4 && rms>.04)
for (let i=0;i<R.phrases.length;i++) {
  const part = mix.subarray(i*R.bar*S.rate,(i+1)*R.bar*S.rate)
  assert(part.some(x=>Math.abs(x)>.1),'silent bar '+i)
}

for (let level=0;level<3;level++) {
  const full = mix.map(s=>s*.82)
  for (const n of R.chart(level)) {
    const data = pcm[['hat','snare','kick','tom'][n.lane]]
    const start = Math.round(n.time*S.rate)
    const volume = [.72,.64,.65,.65][n.lane]*.85
    for (let i=0;i<data.length;i++) full[start+i] += data[i]*volume
  }
  const output = full.map(s=>S.limit(.88*s))
  const loudest = output.reduce((v,x)=>Math.max(v,Math.abs(x)),0)
  assert(loudest<1)
  console.log(R.levels[level],'backing + perfect hits peak:',loudest.toFixed(3))
}

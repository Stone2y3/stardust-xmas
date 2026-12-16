(() => {
  'use strict';
  // Snow on the Lake — original 6/8 miniature in D major.
  // Each character is an eighth note. 1 is D4, 8 is D5, a is F#5.
  const score = [
    'D 5.8a..','A 9..5.3','B 6.5.38','G 5.3...',
    'F 3.58.9','E a..b.9','S 8.6.5.','A 7...35',
    'D 8..a.8','A 9.7.56','B a.9.86','G 5..3..',
    'E 4.6.98','A 7.56.7','D 8.....','D ...5.8',
    'G b..a.8','D c..a.9','E b.98.6','B a...56',
    'G 8..6.4','F 5.38.a','E 9.68.9','A 7....5',
    'D 5.8a.c','A 9..5.3','B 6.58.a','G b..a.8',
    'E 9.6.48','A 7.59.7','D 8.....','D ......'
  ];
  const harmony = {
    D: [-13,-2,1,3], A: [-9,-2,0,2], B: [-8,-4,-2,1],
    G: [-10,-3,-1,3], F: [-11,-2,1,5], E: [-12,-3,-1,2], S: [-9,-2,1,2]
  };
  const accents = {scatter:[8,12,17],gather:[15,12,10,8],photo:[10,15],wish:[8,10,12,15,19]};
  const freq = n => 293.66477 * 2 ** (Math.floor((n-1)/7) + [0,2,4,5,7,9,11][(n+20)%7]/12);
  const step = 60/56/3;
  let ctx, bus, volume, tine, bell, wave, playing=false, timer, generation=0, beat=0, next=0;

  function makeTine(f, bright) {
    const buf = ctx.createBuffer(1, 86400, 24000);
    const data = buf.getChannelData(0);
    for(let i=0;i<data.length;i++){
      const t=i/24000, x=t*f*Math.PI*2;
      const s=.67*Math.sin(x)+.16*Math.sin(1.003*x)+.12*Math.sin(2.004*x)*Math.exp(-2*t)
        +(bright?.22:.13)*Math.sin(3.992*x)*Math.exp(-4*t)+.06*Math.sin(6.77*x)*Math.exp(-18*t);
      data[i]=s*Math.min(1,t/.006,(3.6-t)/.15)*Math.exp(-(bright?1.3:1.9)*t);
    }
    return buf;
  }
  function setup(){
    volume=ctx.createGain();
    volume.gain.value=0;
    volume.connect(ctx.destination);
    bus=ctx.createGain();
    bus.connect(volume);
    const hall=ctx.createConvolver(), send=ctx.createGain();
    const ir=ctx.createBuffer(2,Math.ceil(ctx.sampleRate*2.8),ctx.sampleRate);
    for(let k=0;k<2;k++){
      let noise=0;
      const data=ir.getChannelData(k);
      for(let i=Math.floor(.027*ctx.sampleRate);i<data.length;i++){
        noise=.67*noise+.33*(Math.random()*2-1);
        data[i]=noise*(1-i/data.length)**3;
      }
    }
    hall.buffer=ir;
    send.gain.value=.38;
    bus.connect(hall).connect(send).connect(volume);
    wave=ctx.createPeriodicWave(new Float32Array(5),new Float32Array([0,1,.21,.08,.03]));
    tine=makeTine(440,false);
    bell=makeTine(880,true);
  }
  function place(source, gain, pan){
    source.connect(gain);
    if(!ctx.createStereoPanner) return gain.connect(bus);
    const position=ctx.createStereoPanner();
    position.pan.value=pan;
    gain.connect(position).connect(bus);
  }
  function strike(note, time, velocity, pan, high=false){
    const source=ctx.createBufferSource(), gain=ctx.createGain();
    source.buffer=high?bell:tine;
    source.playbackRate.value=freq(note)/(high?880:440);
    gain.gain.value=velocity;
    place(source,gain,pan);
    source.start(time);
  }
  function sustain(note,time,pan,bass){
    const osc=ctx.createOscillator(), gain=ctx.createGain();
    osc.setPeriodicWave(wave);
    osc.frequency.value=freq(note);
    osc.detune.value=pan*4;
    const level=gain.gain;
    level.setValueAtTime(0,time);
    level.linearRampToValueAtTime(bass?.093:.035,time+(bass?.09:.58));
    level.linearRampToValueAtTime(bass?.06:.024,time+step*5);
    level.linearRampToValueAtTime(0,time+step*(bass?6.2:7.9));
    place(osc,gain,pan);
    osc.start(time);
    osc.stop(time+step*8);
  }
  function schedule(){
    if(!playing) return;
    next=Math.max(next,ctx.currentTime+.035);
    while(next<ctx.currentTime+.42){
      const bar=Math.floor(beat/6), i=beat%6, phrase=score[bar];
      const notes=harmony[phrase[0]], key=phrase[i+2];
      const t=next+[0,.01,.014,-.005,.006,.016][i]+Math.random()*.007;
      if(i===0) notes.forEach((n,j)=>sustain(n,t+j*.012,[0,-.47,.38,-.12][j],j===0));
      if(key!=='.'){
        const n=parseInt(key,16);
        strike(n,t,.21*[1,.7,.78,.9,.72,.75][i],.12);
        if(bar%4===0 && i===0) strike(n+7,t+.019,.044,.52,true);
      }
      if((i===1 || i===4 || (i===3 && bar%2===0)) && bar!==31){
        strike(notes[i===1?1:i===3?3:2],t+.016,.063,-.36);
      }
      if(bar%8===6 && i===4) strike(12,t+.03,.057,-.4,true);
      beat=(beat+1)%(score.length*6);
      next+=step*(1+.016*Math.sin(beat*Math.PI/12)+(bar%8===7?.055:0));
    }
  }
  async function start(){
    const ticket=++generation;
    if(!ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio) throw new Error('当前浏览器不支持音乐播放');
      ctx=new Audio();
    }
    await ctx.resume();
    if(ticket!==generation || playing) return;
    if(!tine) setup();
    volume.gain.setTargetAtTime(.88,ctx.currentTime,.055);
    playing=true;
    schedule();
    timer=setInterval(schedule,105);
  }
  function stop(){
    const ticket=++generation;
    playing=false;
    clearInterval(timer);
    if(!ctx) return;
    if(volume) volume.gain.setTargetAtTime(0,ctx.currentTime,.036);
    setTimeout(()=>{
      if(ticket===generation) ctx.suspend().catch(()=>{});
    },210);
  }
  function chime(name){
    if(!playing || ctx.state!=='running' || !Array.isArray(accents[name])) return;
    const time=ctx.currentTime+.012;
    accents[name].forEach((n,i)=>strike(n,time+i*(name==='wish'?.125:.083),.116-i*.011,(i-1)*.18,true));
  }
  window.Carol={start,stop,chime};
})();

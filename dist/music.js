(() => {
  'use strict';
  // All I Want for Christmas Is You • Mariah Carey & Walter Afanasieff
  // Instrumental refrain. Pitches are MIDI numbers, positions in swung 12/8.
  const beat=60/146, step=beat/3;
  const lead=[
    [[0,79],[2,81],[3,78],[5,79],[6,76],[8,78]],
    [[0,75],[8,74,.47],[10,75,.56]],
    [[0,79],[2,81],[3,78],[5,79],[6,76],[8,78]],
    [[0,75],[9,74,.6]],
    [[0,74],[3,76],[6,79],[9,86]],
    [[0,84],[5,86,.66],[6,84,.8]],
    [[0,83],[2,81],[3,79],[8,76]],
    [[0,75],[3,81],[8,83],[10,81,.56]],
    [[0,79],[6,74,.38],[8,79,.54],[9,81,.58]],
    [[0,83],[5,86,.8],[6,83],[9,81]],
    [[0,79],[6,76,.66],[8,79,.7],[9,81,.77]],
    [[0,78],[5,76,.64],[6,74,.69],[8,71,.55],[9,74,.73]]
  ];
  const chords=[
    [43,50,55,59,62], [35,42,57,63,66], [40,47,55,59,64], [39,46,55,57,60],
    [38,47,55,59,62], [40,47,56,62,64], [45,52,55,60,64], [38,45,54,60,63],
    [43,50,55,59,62], [40,47,55,59,64], [45,52,55,60,64], [38,45,54,60,62]
  ];
  const cues={scatter:[74,79,83,86],photo:[83,86],gather:[86,83,81,79],wish:[79,83,86,91,95]};
  const rate=24000, pi2=2*Math.PI, {sin,exp}=Math;
  let ctx,volume,bank,front,left,right,playing=false,timer,serial=0,next=0,tick=0;
  // Generate a small set of one-shot samples once. Reuse them even during camera tracking.
  function sample(seconds,fn){
    const sound=ctx.createBuffer(1,Math.ceil(rate*seconds),rate), data=sound.getChannelData(0);
    for(let i=0;i<data.length;i++){
      const t=i/rate;
      data[i]=fn(t)*Math.min(1,t/.0025,(seconds-t)/.032);
    }
    return sound;
  }
  function instruments(){
    const tone=(freq,bright)=>sample(2.45,t=>{
      const p=t*pi2*freq;
      return (.6*sin(p)+.22*sin(1.002*p)+.14*sin(2.001*p)*exp(-2*t)
        +.13*sin(3.001*p)*exp(-4*t)+(bright?.23:.082)*sin(4.016*p)*exp(-5*t)
        +.08*sin(6.48*p)*exp(-22*t))*exp(-(bright?1.85:2.45)*t);
    });
    let last=0;
    const hiss=()=>{const v=Math.random()-.5,n=v-last;last=v;return n};
    return {
      celesta:tone(880,true),piano:tone(329.6276,false),
      bass:sample(.79,t=>{const p=pi2*98*t;
        return (.64*sin(p)+.32*sin(2*p)+.16*sin(3*p)+.12*sin(4*p)*exp(-9*t))*exp(-5*t)*Math.min(1,t/.013);
      }),
      kick:sample(.28,t=>.88*sin(pi2*(59*t+1.3*(1-exp(-59*t))))*exp(-19*t)),
      brush:sample(.21,t=>(.63*hiss()+.26*sin(pi2*191*t)*exp(-14*t))*exp(-19*t)),
      bells:sample(.23,t=>{
        const s=pi2*t,early=sin(3735*s)+sin(5312*s)+sin(6528*s);
        const late=sin(4267*s)+sin(7142*s)+sin(2981*s);
        return (.115*early+.105*late*Math.min(1,t/.024)+.44*hiss())*exp(-19*t);
      })
    };
  }
  function setup(){
    bank=instruments();
    volume=ctx.createGain();volume.gain.value=0;volume.connect(ctx.destination);
    const room=ctx.createDelay(.4),wet=ctx.createGain(),low=ctx.createBiquadFilter();
    room.delayTime.value=beat*.57;wet.gain.value=.106;low.frequency.value=2800;
    room.connect(low).connect(wet).connect(volume);
    function channel(pan){
      const out=ctx.createStereoPanner?ctx.createStereoPanner():ctx.createGain();
      if(out.pan)out.pan.value=pan;
      out.connect(volume);out.connect(room);
      return out;
    }
    front=channel(.04);left=channel(-.31);right=channel(.36);
  }
  function play(name,semi,time,amp,dest=front,hold=0){
    const node=ctx.createBufferSource(),ampNode=ctx.createGain(),p=ampNode.gain;
    node.buffer=bank[name];node.playbackRate.value=2**(semi/12);p.value=amp;
    if(hold){
      p.setValueAtTime(amp,time+hold);
      p.linearRampToValueAtTime(0,time+hold+.065);
    }
    node.connect(ampNode).connect(dest);node.start(time);
    if(hold)node.stop(time+hold+.07);
  }
  function arrange(bar,s,t){
    const i=bar%12,alt=bar>=12;
    const [bass,fifth,a,b,c]=chords[i],backbeat=s===3||s===9;
    const pause=i===7&&s>=6;
    for(const [offset,n,weight=1] of lead[i]){
      if(s!==offset)continue;
      const accent=weight*(s%3===0?1:.87);
      play('celesta',n-81,t,.205*accent);
      play('piano',n-12-64,t+.008,.133*accent,left);
      if(alt&&!s)play('celesta',n-69,t+.019,.046*accent,right);
    }
    if(pause)return;
    if(!s||s===6){
      play('kick',0,t,.071);
      play('bass',(!s?bass:fifth)-43,t,.144,front,.6);
      if(!s)[a,b,c].forEach((n,k)=>play('piano',n-64,t+.013*k,.061,left,.68));
    }
    if(backbeat){
      play('brush',0,t+.007,.069);
      [b,c].forEach((n,k)=>play('piano',n-64,t+.01+k*.006,.052,left,.16));
    }
    if(s%3!==1)play('bells',s%3?1.4:0,t+.004,s%3?.026:backbeat?.064:.049,right);
    if(s===2||s===5||s===8||s===11){
      const n=[a,b,c,b][(s-2)/3];
      play('piano',n-64,t,.041,right,.135);
      if(alt||i===1||i===3||i===5||i>7)play('celesta',n+12-81,t+.009,.036,right,.29);
    }
    if(s===9&&alt)play('bass',chords[(i+1)%12][0]-42,t,.057,front,.25);
  }
  function schedule(){
    if(!playing)return;
    next=Math.max(next,ctx.currentTime+.022);
    while(next<ctx.currentTime+.58){
      arrange(Math.floor(tick/12),tick%12,next);
      tick=(tick+1)%(lead.length*24);next+=step;
    }
  }
  async function start(){
    const id=++serial;
    if(!ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)throw Error('此浏览器不支持音乐播放');
      ctx=new Audio();
    }
    await ctx.resume();
    if(id!==serial||playing)return;
    if(!bank)setup();
    volume.gain.setTargetAtTime(.92,ctx.currentTime,.017);
    playing=true;schedule();timer=setInterval(schedule,110);
  }
  function stop(){
    const id=++serial;
    playing=false;clearInterval(timer);
    if(!ctx)return;
    if(volume)volume.gain.setTargetAtTime(0,ctx.currentTime,.025);
    setTimeout(()=>{if(id===serial)ctx.suspend().catch(()=>{})},155);
  }
  function chime(name){
    if(!playing||ctx.state!=='running'||!Array.isArray(cues[name]))return;
    cues[name].forEach((n,k)=>play('celesta',n-81,ctx.currentTime+.012+k*.081,.073-k*.006,right));
  }
  window.Carol={start,stop,chime};
})();

function drawPrint(c, selected) {
 c.save(); c.beginPath();c.rect(0,0,300,220);c.clip();
 let seed=489;
 const R=()=> (seed=seed*16807%2147483647)/2147483647,
 rect=(x,y,w,h,f)=>{c.fillStyle=f;c.fillRect(x,y,w,h)},
 disc=(x,y,r,f)=>{c.fillStyle=f;c.beginPath();c.arc(x,y,r,0,6.29);c.fill()},
 p=(d,f)=>{c.fillStyle=f;c.fill(new Path2D(d))},
 deep='#142f42', snow='#fff0d4', warm='#ffce74';
 let g=c.createLinearGradient(0,0,0,170);
 g.addColorStop(0,['#214066','#da5151','#25315c'][selected]);g.addColorStop(1,['#ffcfaf','#ffe398','#cb8fa0'][selected]);rect(0,0,300,220,g);
 for(let i=0;i<72;i++)disc(R()*300,R()*121,R(),snow);
 if(selected===0){
  disc(206,52,21,snow);
  p('M0 110L58 53L103 95L142 69L224 121L273 81L300 109V220H0','#63809b');
  p('M20 90L58 53L84 77L64 68L60 75L50 68ZM111 90L142 69L184 96L145 81L142 89L132 81Z',snow);
  p('M0 94Q101 107 146 145L300 96V220H0','#345772');
  function fir(x,y,h,f){
   for(let i=0;i<4;i++){
    let a=h*(.08+i*.04);
    p('M'+x+' '+(y-h+i*h*.19)+'l'+a+' '+h*.43+'h'+(-2*a)+'Z',f)
   }
  }
  for(let i=0;i<58;i++)fir(R()*300,171,31+R()*54,'#244862');
  p('M0 144Q90 155 137 157Q235 136 300 153V220H0','#c7dae0');
  rect(167,93,9,35,deep);
  for(let i=0;i<16;i++)disc(171-9*Math.sin(i*.24),88-i*3,2+i*.26,'#fff3d832');
  p('M94 139L122 102H177L206 136V165H94','#b64a31');
  p('M145 135H206V165H145',deep);
  p('M81 141L118 98H181L216 141H146L119 111L92 141',snow);
  rect(115,141,13,25,deep);
  for(let x of [100,132,157,183])rect(x,143,9,12,warm);
  p('M0 162Q65 171 122 164T300 168V220H0',snow);
  p('M108 165Q203 173 88 220H166Q224 173 127 165','#9fbaca');
  for(let [x,h] of [[5,150],[47,116],[262,90],[299,173]])fir(x,190,h,deep);
  for(let i=0;i<134;i++)disc(R()*300,R()*220,R()*1.6,snow)
 }else if(selected===1){
  disc(96,90,42,'#fff0b0');rect(0,125,300,100,'#44808b');
  for(let i=0;i<175;i++){
   let x=300*R(),y=126+95*R();rect(x,y,3+22*R(),.5+R()*1.5,Math.abs(x-86)<(y-101)*R()?warm:'#debbaa70')
  }
  p('M0 100L52 132H0M300 104L235 128H300','#8d4e55');
  p('M199 142L206 62H227L235 142',snow);
  p('M203 91H230L232 111H202','#c2362a');
  rect(206,46,21,15,deep);rect(211,48,10,11,warm);rect(199,60,35,5,deep);
  p('M200 46L216 32L232 46','#962d30');
  rect(159,119,42,27,snow);p('M151 121L173 102H207V121',deep);rect(174,125,10,18,'#bb492e');
  p('M300 124L209 135L155 142L115 173L205 179L130 193L86 220H300',deep);
  p('M300 121L194 132L156 140L136 157L212 144L230 149','#457066');
  for(let i=0;i<6;i++){
   c.save();c.translate(25+128*R(),21+39*R());c.scale(.5+R()*.6,.65);
   p('M-13 -4Q-5 -4 0 1Q5 -6 13 -5Q4 -2 0 5Z',deep);c.restore()
  }
 }else{
  disc(147,80,67,'#ffecb720');disc(147,80,53,'#ffe4ab');
  for(let i=0;i<22;i++){
   let x=i*15,y=125+R()*47;
   rect(x,y,23,80,'#554969');p('M'+(x-4)+' '+y+'l15 -13l15 13','#554969');
   for(let k=0;k<4;k++)if(R()<.5)rect(x+4+k%2*8,y+7+12*(k>>1),4,7,warm)
  }
  rect(0,191,300,30,deep);
  for(let j=0;j<2;j++){
   c.save();c.translate(j?174:121,192);if(j)c.scale(-.82,.82);
   let f=j?'#cf7143':'#17293e';
   p('M-25 1Q-35 -23 -15 -55L-20 -89L-7 -78Q0 -80 9 -78L22 -90L17 -55Q34 -17 23 1Z',f);
   disc(0,-61,22,f);
   c.beginPath();c.moveTo(-8,-5);c.bezierCurveTo(-70,9,-32,42,-79,14);c.strokeStyle=f;c.lineWidth=9;c.lineCap='round';c.stroke();
   p('M-18 -43Q0 -35 18 -43L19 -37Q0 -30 -18 -37Z',j?'#4da798':'#d54240');c.restore()
  }
 }
 for(let i=0;i<4700;i++)rect(R()*300,R()*220,1,1,i%2?'#fff5d928':'#30162b18');
 c.restore()
}

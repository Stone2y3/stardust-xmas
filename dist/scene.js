(() => {
  "use strict";
  const $=id=>document.getElementById(id), W=$("stage"),front=$("lights"), dust=$("dust");
  const tau=Math.PI*2,{sin,cos,pow,abs,min,max}=Math;
  const mobile=matchMedia("(max-aspect-ratio:10/11),(max-width:760px) and (orientation:portrait)");
  const calm=matchMedia("(prefers-reduced-motion:reduce)").matches;
  let seed=252012;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const mix=(a,b,t)=>a+(b-a)*t;
  const clamp=x=>min(1,max(0,x));
  const ease=x=>x*x*(3-2*x);
  let w,h,cx,top,base,size,heartSize,sml,dpr,c,view="tree",spread=0,wish=0,time=0,angle=0,speed=0,turn=0;
  let start=performance.now(),burstTime=0,moving=false,downX=0,angle0=0,dragged=false;
  let pointer=null,lastX=0,lastEvent=0,lastAction=0,rest=0,drift=0,sampleTime=1/60;
  let cards=[],snow=[],balls=[],stars=[],rockets=[],ground=[],last=0,quality=1,slow=0;
  const palette=["#16a173","#4ce6a6","#cbffdb","#ffac45","#ffe68c","#fff7e2","#ff4338"];
  const shade=document.createElement("canvas");shade.id="shade";dust.before(shade);
  function particle(t,r,a,tint,radius,alpha){
    const b=rand()*tau, v=pow(rand(),.55),e=rand()*tau;
    let p={x:r*sin(a),y:t,z:r*cos(a),tint,radius,alpha,phase:rand()*tau,
      sx:cos(b)*v,sy:sin(b)*v,f:rand()*tau,hx:pow(sin(e),3),
      hy:-(13*cos(e)-5*cos(2*e)-2*cos(3*e)-cos(4*e))/16};
    const shrink=rand()<.8?.9+rand()*.18:.6+rand()*.78;
    p.hx*=shrink;p.hy*=shrink;
    stars.push(p);return p;
  }
  const fir=window.makeFir(),textures=window.makeOrnamentAtlas();
  // Keep the light on the needles, letting the interior of the tree stay darker.
  for(const [y,r,a] of fir.ends){
    for(let j=0;j<23;j++){
      const v=.62+.4*rand();
      particle(y-(1-v)*(.18+y*.07)+(rand()-.48)*.047,r*v,a+(rand()-.5)*.26,
        j%4===0?2:j%3?1:0,.65+rand()**2*1.8,.39+.43*rand());
    }
  }
  for(let i=0;i<1120;i++){
    const t=.06+rand()**.72*.882;
    particle(t,(.028+t*.414)*(.49+.54*rand()),rand()*tau,i%23===0?6:i%4?3:4,1.35+rand()**4*5.1,.71+rand()*.28);
  }
  // A winding string, edged with pinpricks of light and a larger bulb every few links.
  for(let i=0;i<1280;i++){
    const v=i/1280,t=.057+v*.89,a=.59+tau*(v*3.98+.24*Math.sqrt(v));
    const r=.027+v*.408;
    const f=particle(t+.019*(1-Math.cos(3*a))*v+(rand()-.5)*.006,r+(rand()-.5)*.008,a,
      i%14===0?5:i%3?3:4,i%14===0?10.2:1.25+rand()**2*1.58,i%14===0?1:.92);
    f.string=true;
  }
  for(let i=0;i<83;i++){
    const t=.094+rand()**.71*.836;
    particle(t,(.029+.407*t)*(.92+rand()*.18),rand()*tau, i%4?4:6,7+rand()**2*11,.92);
  }
  // Attach each ornament to a different bough, leaving space around the photographs.
  const tiers=[[.172,4],[.27,6],[.374,8],[.495,10],[.602,11],[.712,13],[.826,14],[.918,15]];
  for(let k=0;k<tiers.length;k++){
    let [y,n]=tiers[k];
    for(let j=0;j<n;j++){
      let a=tau*j/n+2.405*k+(rand()-.5)*.12;
      let t=y+.041*(rand()-.5),r=(.015+.406*t)*(.87+rand()*.143);
      const bow=(k===1&&j===4)||(k===3&&j===4)||(k===4&&j===3)||(k===6&&j===9)||(k===5&&j===7);
      const style=bow?3:(j+k*2)%5===4?2:(j+k)%2;
      const rad=bow?.044:(.015+.014*t)*(.86+.26*rand());
      balls.push({x:r*sin(a),y:t,z:r*cos(a),r,rad,style});
    }
  }
  for(let i=0;i<460;i++)snow.push([rand(),rand(),rand()**3,rand()*tau]);
  for(let i=0;i<630;i++)ground.push([rand()+rand()-1,rand()**1.8,rand(),rand()]);
  const rgb=palette.map(col=>[1,3,5].map(i=>parseInt(col.slice(i,i+2),16)/255));
  const sprites=palette.map(col=>{
    const v=document.createElement("canvas");v.width=v.height=40;
    const g=v.getContext("2d"),a=g.createRadialGradient(20,20,0,20,20,20);
    a.addColorStop(0,col);a.addColorStop(.17,col+"e0");a.addColorStop(.27,col+"5b");a.addColorStop(.5,col+"1f");a.addColorStop(1,col+"00");
    g.fillStyle=a;g.fillRect(0,0,40,40);return v;
  });
  // Upload the static tree just once. Each frame only changes the transform uniforms.
  let ctx,gl,loc,points,pointBuffer,attribs;
  const starData=new Float32Array(stars.length*15);
  for(let i=0;i<stars.length;i++){
    const p=stars[i];
    starData.set([p.x,p.y,p.z,p.radius,p.sx,p.sy,p.hx,p.hy,...rgb[p.tint],p.alpha,
      p.f,p.tint,p.radius>8&&p.phase<1.87?p.phase+1:0],i*15);
  }
  function initDraw(){
    gl=dust.getContext("webgl",{alpha:true,antialias:false,depth:true,preserveDrawingBuffer:false});
    if(!gl){ctx=dust.getContext("2d");return}
    fir.init(gl);
    const p=points=gl.createProgram();
    function shader(kind,src){
      const id=gl.createShader(kind);gl.shaderSource(id,src);gl.compileShader(id);
      if(!gl.getShaderParameter(id,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(id));
      gl.attachShader(p,id);gl.deleteShader(id);
    }
    shader(gl.VERTEX_SHADER,`
      attribute vec4 branch, offsets, tint;
      attribute vec3 seed;
      uniform vec4 screen,tree,pose,anim,spin;
      varying vec4 rgba;
      varying float ray;
      void main(){
        float z=pose.x*branch.z-pose.y*branch.x;
        float q=3.55/(3.55-z);
        vec2 pos=tree.xy+tree.z*vec2((pose.x*branch.x+pose.y*branch.z)*q,(branch.y-.48)*q+.48+.038*z);
        float f=seed.x;
        float wave=sin(anim.x*2.3+f);
        float g=tint.a*(.83+.17*wave)*(.73+.99*z);
        float scatter=pose.z, wish=pose.w;
        float fade=min(1.,scatter+wish);
        g*=mix(.17+.83*smoothstep(-.044,.04,z),1.,fade);
        if(anim.y<1.) pos=mix(tree.xy+tree.z*vec2(.85*offsets.x,.64*(offsets.y+.5)),pos,anim.y);
        if(scatter>.001){
          vec2 s=mat2(spin.x,spin.y,-spin.y,spin.x)*offsets.xy;
          pos=mix(pos,screen.xy*(vec2(.5,.49)+s*vec2(.606,.595)),scatter);
          g*=1.-.51*scatter;
        }
        vec3 color=tint.rgb;
        if(wish>.001){
          vec2 xy=offsets.zw+.02*vec2(sin(anim.x+f),cos(anim.x+f));
          pos=mix(pos,screen.xy*vec2(.5,.43)+anim.w*xy,wish);
          if(wish>.24)color=seed.y<2.?vec3(1.,.263,.22):seed.y<4.?vec3(1.,.675,.271):vec3(1.,.902,.55);
          g*=1.-.34*wish;
        }
        gl_Position=vec4((pos/screen.xy*2.-1.)*vec2(1.,-1.),0.,1.);
        float diam=branch.w*tree.w*(branch.w>6.?2.4:2.95)*(1.29-.12*fade);
        gl_PointSize=max(1.,diam*screen.z);
        ray=seed.z>0.?(.44+.2*sin(anim.x*2.1+seed.z-1.)):0.;
        rgba=vec4(color,g*anim.z*1.15);
      }`);
    shader(gl.FRAGMENT_SHADER,`
      precision mediump float;
      varying vec4 rgba;
      varying float ray;
      void main(){
        vec2 p=abs(gl_PointCoord-.5)*2.;
        float r=length(p);
        float t=max(0.,1.-r);
        float v=(1.-smoothstep(.135,.33,r))*.84+.3*t*t;
        float beam=ray>0.?1.-smoothstep(ray*.73,ray,max(p.x,p.y)+min(p.x,p.y)*5.):0.;
        gl_FragColor=vec4(mix(rgba.rgb,vec3(1.,.955,.8),beam),rgba.a*(v+beam));
      }`);
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    pointBuffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,pointBuffer);gl.bufferData(gl.ARRAY_BUFFER,starData,gl.STATIC_DRAW);
    attribs=[];
    for(const [name,n,off] of [["branch",4,0],["offsets",4,16],["tint",4,32],["seed",3,48]]){
      const a=gl.getAttribLocation(p,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,n,gl.FLOAT,false,60,off);
      attribs.push([a,n,off]);
    }
    loc={};
    for(const key of ["screen","tree","pose","anim","spin"])loc[key]=gl.getUniformLocation(p,key);
  }
  initDraw();
  dust.addEventListener("webglcontextlost",e=>e.preventDefault());
  dust.addEventListener("webglcontextrestored",()=>{initDraw();resize()});
  function dot(x,y,s,i,a){
    ctx.globalAlpha=min(1,a);
    if(s<4.5){ctx.fillStyle=palette[i];ctx.fillRect(x,y,.38*s,.38*s)}
    else ctx.drawImage(sprites[i],x-s/2,y-s/2,s,s);
  }
  function paintGPU(ca,sa,sp,he,intro,alpha,unit,cs,ss){
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const open=clamp(1-1.45*(sp+he))*ease(clamp((intro-.35)/.65));
    fir.paint(gl,w,h,cx,top,size,ca,sa,open);
    gl.useProgram(points);gl.bindBuffer(gl.ARRAY_BUFFER,pointBuffer);
    for(const [a,n,off] of attribs)gl.vertexAttribPointer(a,n,gl.FLOAT,false,60,off);
    gl.uniform4f(loc.pose,ca,sa,sp,he);
    gl.uniform4f(loc.anim,time,intro,alpha,heartSize);
    gl.uniform4f(loc.spin,cs,ss,0,0);
    gl.drawArrays(gl.POINTS,0,stars.length);
  }
  // Rasterize the stationary lake reflections and ornaments at resize time.
  let reflections, baubles,reflectRatio;
  function precalculate(unit){
    baubles=textures;
    reflectRatio=min(dpr,1.5);
    reflections=document.createElement("canvas");reflections.width=Math.ceil(size*1.4*reflectRatio);
    reflections.height=Math.ceil(.27*size*reflectRatio);
    const g=reflections.getContext("2d");g.scale(reflectRatio,reflectRatio);
    for(const [dx,dy,a,b] of ground){
      g.globalAlpha=(1-dy)*a*.69;g.fillStyle=b<.4?"#70d8c5":"#ffda87";
      g.fillRect(size*(.7+dx*.66),size*(.11+.134*dy),1+6*b,unit);
    }
  }
  function circle(x,y,r,col){
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=col;c.fill();
  }
  function glow(x,y,r,col,stretch=1){
    c.save();c.translate(x,y);c.scale(1,stretch);
    const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,col);g.addColorStop(1,"transparent");circle(0,0,r,g);c.restore();
  }
  function flare(x,y,r,color){
    c.beginPath();
    for(let i=0;i<8;i++){let a=tau*i/8,u=r*(i%2?.17:1);c.lineTo(x+sin(a)*u,y-cos(a)*u)}
    c.fillStyle=color;c.fill();
  }
  function crown(x,y,r){
    c.save();c.translate(x,y);c.globalCompositeOperation="lighter";
    glow(0,0,r*3.8,"#ffae342b");glow(0,0,r*1.9,"#ff970a66");glow(0,0,r*3,"#ffc23b77",.031);
    c.globalCompositeOperation="source-over";
    for(let i=0;i<10;i++){
      c.beginPath();c.moveTo(0,0);
      for(let j=i;j<i+2;j++){
        const a=j*tau/10,u=r*(j%2?.455:1);c.lineTo(u*sin(a),-u*cos(a));
      }
      c.closePath();c.fillStyle=["#ffeb90","#dc841f","#fff5b8","#f1ad38","#f9dfa1","#d88025","#fff7c1","#ffb540","#ffdd6a","#fff9d2"][i];c.fill();
    }
    glow(0,0,r*.78,"#ffffdf");flare(0,0,r*.53,"#fffdd4");c.restore();
  }
  function setup(el,ratio){
    el.width=Math.round(w*ratio);el.height=Math.round(h*ratio);
    const v=el.getContext("2d");v.setTransform(el.width/w,0,0,el.height/h,0,0);return v;
  }
  function resize(){
    w=W.clientWidth;h=W.clientHeight;sml=mobile.matches;
    if(!w||!h)return;
    dpr=min(window.devicePixelRatio||1,sml?1.7:1.5,Math.sqrt((ctx?1190000:2050000)/(w*h)));
    cx=w*(sml?.5:.671);
    const startY=sml?h*.285:max(87,h*.16),endY=sml?h-164:h*.815;
    size=min(endY-startY,w*(sml?1.03:.535));
    size=max(size,110);top=(startY+endY-size)/2;base=top+size;
    heartSize=min(w*.375,h*.275);
    c=setup(front,dpr);
    if(ctx)ctx=setup(dust,min(dpr,1.16,Math.sqrt(720000/(w*h))));else{
      dust.width=Math.round(w*dpr);dust.height=Math.round(h*dpr);
      gl.viewport(0,0,dust.width,dust.height);gl.uniform4f(loc.screen,w,h,dpr,0);
      gl.uniform4f(loc.tree,cx,top,size,max(.7,size/470));
    }
    precalculate(max(.7,size/470));
    paintNight(setup($("night"),min(1.5,dpr)),w,h,cx,base,size);
    const a=setup(shade,1);
    a.filter="blur("+Math.max(5,size*.024)+"px)";
    a.translate(cx,top);
    for(let l=0;l<8;l++){
      const y=(.163+l*.117)*size,r=size*(.068+l*.05);
      let g=a.createLinearGradient(0,y-size*.21,0,y+size*.04);
      g.addColorStop(0,"#00664480");g.addColorStop(.75,"#00291fed");g.addColorStop(1,"#040f18b8");
      a.fillStyle=g;a.beginPath();a.moveTo(0,Math.max(0,y-.36*size));
      a.lineTo(-r,y);a.quadraticCurveTo(0,y+.12*size,r,y);a.fill();
    }
    if(calm||performance.now()-start>1300)shade.style.opacity="1";
    else{shade.style.opacity="0";setTimeout(()=>shade.style.opacity="1",410)}
    arrange();
  }
  let resizeTick;
  new ResizeObserver(()=>{
    if(w===W.clientWidth&&h===W.clientHeight)return;
    clearTimeout(resizeTick);resizeTick=setTimeout(resize,80)
  }).observe(W);
  function arrange(){
    const n=cards.length;
    if(!n)return;
    const cols=sml?(n<=2?1:n>8?3:2):n<=3?n:n===4?2:n<=6?3:4;
    const rows=Math.ceil(n/cols);
    const high=h<580&&!sml?h-134:sml?h*.81-147:h*.78-154;
    const room=w*(sml?.9:.81);
    const s=min(232,room/cols*.8,high/rows*.83,n===1?w*.65:350);
    const pin=n>8?min(max(26,size*.105),80):min(max(46,size*.126),94);
    cards.forEach((card,i)=>{
      const line=Math.floor(i/cols);
      const align=i%cols-(min(cols,n-line*cols)-1)/2;
      card.ax=w/2+align*min(room/cols,s*1.49);
      card.ay=(sml?h*.19:h<580?61:h*.205)+(line+.5)*high/rows;
      card.size=max(42,s);card.pin=pin;
      card.el.style.width=card.el.style.height="240px";
    });
  }
  function hang(nodes){
    const poses=nodes.length>8?[
      [.29,-.34],[.42,.60],[.45,-.74],[.55,.02],
      [.61,-1.02],[.61,1.02],[.716,-.44],[.716,.44],
      [.84,-1.10],[.87,-.28],[.87,.28],[.84,1.10]
    ]:[[.348,-.54],[.552,.74],[.766,-.84],[.836,.54],[.635,-.18],[.45,-1.03],[.714,1.18],[.903,-.22]];
    cards=nodes.map((el,i)=>({el,t:poses[i][0],a:poses[i][1]}));arrange();
  }
  function renderCards(sp,he,rot,appear){
    cards.forEach((item,i)=>{
      const a=rot+item.a,depth=cos(a),r=(.035+item.t*.42)*size;
      let x=cx+sin(a)*r,y=top+item.t*size+depth*r*.097;
      let s=.97+depth*.104,alpha=clamp((depth+.22)*2.7);
      const t=ease(clamp((sp-.12)/.88));
      x=mix(x,item.ax+sin(time*.64+i)*3,t);y=mix(y,item.ay+cos(time*.85+i)*4,t);
      s=mix(s,item.size/item.pin,t);alpha=mix(alpha,1,t)*(1-he)*appear;
      const style=item.el.style;
      style.opacity=alpha.toFixed(2);style.visibility=alpha>.06?"visible":"hidden";
      style.transform="translate3d("+(x-120).toFixed(1)+"px,"+(y-120).toFixed(1)+"px,0) scale("+(s*item.pin/240).toFixed(4)+")";
    });
  }
  function fire(){
    const x=(rand()<.5?.05:.67)*w+rand()*.28*w,y=(.15+rand()*.39)*h;
    const color=["#ffce77","#ff8684","#b6dbff","#ffebb8"][Math.floor(rand()*4)];
    for(let i=0;i<53;i++){
      const a=rand()*tau,r=(.047+.125*rand())*min(w,h);
      rockets.push({x,y,u:cos(a)*r,v:sin(a)*r,col:color,born:time,life:1.2+rand()*.72});
    }
  }
  function showFire(){
    if(view==="wish"&&time>burstTime&&!calm){fire();burstTime=time+.67+rand()*.78}
    rockets=rockets.filter(p=>time<p.born+p.life);
    c.globalCompositeOperation="lighter";
    for(const p of rockets){
      const u=(time-p.born)/p.life;
      c.fillStyle=p.col;
      for(let i=0;i<6;i++){
        const b=max(0,u-i*.015),q=1-(1-b)**3;
        c.globalAlpha=(1-u)*(1-i/6);c.fillRect(p.x+q*p.u,p.y+q*p.v+55*b*b,2,2);
      }
    }
    c.globalAlpha=1;c.globalCompositeOperation="source-over";
  }
  function frame(now){
    requestAnimationFrame(frame);
    if(!w||!h||document.hidden)return;
    const active=moving||abs(speed)>.008||abs(turn-angle)>.001||now-lastAction<1150||now-start<1550;
    if(!active&&calm&&now-last<120)return;
    const dt=min(.066,(now-last)*.001);last=now;
    if(ctx){
      if(active&&now-start>1700)slow=clamp(slow+(dt>.026?.06:-.012));
      quality=slow>.5?.36:.56;
    }
    if(!calm)time+=dt;
    if(moving){
      // Bridge sparse touch samples without the old 90 ms delay on every movement.
      const blend=1-Math.exp(-dt/(sampleTime*.49));
      angle=calm||abs(turn-angle)<.00035?turn:angle+(turn-angle)*blend;
    }else{
      if(abs(speed)>.008){
        const decel=Math.exp(-dt*6.4);
        angle+=speed*(1-decel)/6.4;turn=angle;speed*=decel;
      }else{
        speed=0;angle+=(turn-angle)*(1-Math.exp(-dt*25));
        if(!calm&&now-lastAction>850){
          rest+=dt*min(1,(now-lastAction-850)/600);
          drift=.145*sin(rest*.34);
        }
      }
    }
    const rot=angle+drift, ca=cos(rot),sa=sin(rot);
    const step=calm?1:1-Math.exp(-dt*4.1);
    spread+=((view==="album"?1:0)-spread)*step;
    wish+=((view==="wish"?1:0)-wish)*step;
    const sp=ease(spread),he=ease(wish),out=clamp(sp+he);
    const intro=calm?1:ease(clamp((now-start-120)/1400));
    const unit=max(.7,size/470),alpha=min(1,intro*1.5);
    const span=sin(time*.18)*.22,cs=cos(span),ss=sin(span);
    c.clearRect(0,0,w,h);
    if(gl)paintGPU(ca,sa,sp,he,intro,alpha,unit,cs,ss);
    else {
    ctx.clearRect(0,0,w,h);
    fir.canvas(ctx,cx,top,size,ca,sa,clamp(1-1.45*out)*ease(clamp((intro-.35)/.65)));
    ctx.globalCompositeOperation="lighter";
    for(let i=0;i<stars.length;i++){
      const p=stars[i];
      if(i*71%100>quality*100&&p.radius<4&&(!p.string||quality<.45))continue;
      const z=ca*p.z-sa*p.x,perspective=3.55/(3.55-z);
      if(z<-.018&&intro===1&&out<.015&&p.radius<6)continue;
      let x=cx+size*(ca*p.x+sa*p.z)*perspective;
      let y=top+size*((p.y-.48)*perspective+.48+z*.038);
      let lum=p.alpha*(.82+.18*sin(time*2.3+p.f))*(.68+z*.99)*mix(.17+.83*clamp((z+.044)/.084),1,out);
      let d=p.radius*unit*(p.radius>6?2.15:2.7);
      let tone=p.tint;
      if(intro<1){
        x+=(1-intro)*(size*p.sx*.85+cx-x);
        y+=(1-intro)*(top+(p.sy+.5)*size*.64-y);
      }
      if(sp>.001){
        x+=sp*(w*(.5+.606*(p.sx*cs-p.sy*ss))-x);
        y+=sp*(h*(.49+.595*(p.sx*ss+p.sy*cs))-y);
        lum*=1-.51*sp;
      }
      if(he>.001){
        x+=he*(w*.5+heartSize*(p.hx+.02*sin(time+p.f))-x);
        y+=he*(h*.43+heartSize*(p.hy+.02*cos(time+p.f))-y);
        if(he>.24)tone=p.tint<2?6:p.tint<4?3:4;
        lum*=1-.34*he;
      }
      if(p.radius<4)d*=1+(.98-quality)*.47;
      dot(x,y,d,tone,lum*alpha);
      if(p.radius>8&&p.phase<1.87){
        c.globalAlpha=min(1,lum*1.45)*alpha;
        flare(x,y,d*(.22+.10*sin(time*2.1+p.phase)),tone===6?"#ff9f73":"#fff7d0");
      }
    }
    }
    c.globalAlpha=(1-out)*alpha;
    if(out<.99){
      for(const p of balls){
        const z=ca*p.z-sa*p.x;
        if(z<-.015)continue;
        const q=3.55/(3.55-z);
        const x=cx+size*(ca*p.x+sa*p.z)*q,y=top+size*((p.y-.48)*q+.48+z*.038),r=p.rad*size*q;
        c.globalAlpha=(1-out)*alpha*ease(clamp((z+.015)/(.012+p.r*.32)));
        c.drawImage(baubles[p.style],x-r,y-r,r*2,r*2);
      }
      c.globalAlpha=(1-out)*alpha;
      glow(cx,base+size*.057,size*.62,"#fbc86229",.1);
      c.drawImage(reflections,cx-.7*size,base-.07*size,reflections.width/reflectRatio,reflections.height/reflectRatio);
    }
    c.globalAlpha=1-out;
    crown(cx,top+size*.014,unit*(34+sin(time*2)*1.3));
    c.globalAlpha=1;
    const flakes=min(ctx?165:snow.length,Math.ceil(w*h/2200)+70);
    for(let i=0;i<flakes;i++){
      const [x,y,z,f]=snow[i];
      const u=(x*w+cos(f+time*(.32+z*.12))*12+time*5)%w,v=(y*h+time*(8+z*30))%h;
      c.globalAlpha=.2+.53*z;
      circle(u,v,.47+z*1.54,"#f1f9ff");
    }
    c.globalAlpha=1;showFire();
    renderCards(sp,he,rot,ease(clamp((intro-.49)*2)));
  }
  function drag(e){
    if(!moving||e.pointerId!==pointer)return;
    const dx=e.clientX-downX;
    if(!dragged&&abs(dx)<3)return;
    if(!dragged){
      dragged=true;
      // Keep the pointer when a photo rotates behind the branches.
      if(e.type==="pointermove")W.setPointerCapture(pointer);
    }
    const perPixel=4.55/max(300,size);
    const seconds=max(.003,(e.timeStamp-lastEvent)/1000);
    const velocity=(e.clientX-lastX)*perPixel/seconds;
    speed+=(max(-6,min(6,velocity))-speed)*(1-Math.exp(-seconds*34));
    lastEvent=e.timeStamp;lastX=e.clientX;
    sampleTime=mix(sampleTime,max(.006,min(.042,seconds)),.6);
    turn=angle0+dx*perPixel;
    lastAction=performance.now();
  }
  W.addEventListener("pointerdown",e=>{
    if(!e.isPrimary||e.button!==0||view!=="tree")return;
    moving=true;dragged=false;pointer=e.pointerId;
    downX=lastX=e.clientX;lastEvent=e.timeStamp;lastAction=performance.now();sampleTime=1/60;
    angle0=turn=angle;speed=0;
    e.target.setPointerCapture(pointer);
  });
  W.addEventListener("pointermove",drag,{passive:true});
  function release(e){
    if(!moving||e.pointerId!==pointer)return;
    if(e.type==="lostpointercapture"&&e.target!==W&&W.hasPointerCapture(pointer))return;
    if(e.type==="pointerup"&&lastX!==e.clientX)drag(e);
    if(calm||e.type!=="pointerup"||!dragged||e.timeStamp-lastEvent>90)speed=0;
    else speed*=Math.exp(-max(0,e.timeStamp-lastEvent-12)/35);
    if(dragged)angle=turn;
    moving=false;pointer=null;lastAction=performance.now();
  }
  for(const evt of ["pointercancel","pointerup","lostpointercapture"])W.addEventListener(evt,release);
  W.addEventListener("click",e=>{if(dragged&&e.detail){e.preventDefault();e.stopPropagation();dragged=false}},true);
  W.addEventListener("wheel",e=>{
    if(view!=="tree"||e.ctrlKey||moving)return;
    const dx=e.shiftKey&&!e.deltaX?e.deltaY:e.deltaX;
    if(abs(dx)<.2)return;
    e.preventDefault();
    const amt=dx*(e.deltaMode===1?16:e.deltaMode===2?w:1);
    turn=angle-=amt*3.1/max(300,size);speed=0;lastAction=performance.now();
  },{passive:false});
  window.Forest={pageSize:12,hang,get dragging(){return moving&&dragged},mode(v){
    view=v;lastAction=performance.now();speed=0;moving=false;pointer=null;dragged=false;
    if(v==="wish")burstTime=time+.4;
  },turn(amount){if(!moving){speed=0;turn+=amount;lastAction=performance.now()}}};
  resize();start=performance.now();requestAnimationFrame(frame);
})();

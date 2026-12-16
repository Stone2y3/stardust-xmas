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
  let cards=[],snow=[],balls=[],stars=[],rockets=[],ground=[],last=0,quality=1;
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
  // Layered boughs grow from the trunk in golden-angle spirals.
  for(let k=0;k<9;k++){
    const count=10+k*3;
    for(let j=0;j<count;j++){
      const a=(j+rand()*.35)*tau/count+k*2.4;
      let t=.148+k*.101+rand()*.027,r=(.073+.043*k)*(.88+.14*rand());
      for(let n=0;n<39;n++){
        const v=rand()**.63;
        const l=t-(.06+.11*t)*(1-v**1.65)+(rand()-.5)*.04;
        const p=particle(l,r*v,a+(rand()-.5)*(.32-.14*v),rand()<.61?0:rand()<.87?1:2,
          .7+rand()**3*2.15,.4+.52*rand());
        if(n===1&&j%3===0)balls.push({x:p.x,y:p.y,z:p.z,rad:.007+rand()*.012,tint:rand()<.55});
      }
    }
  }
  for(let i=0;i<2280;i++){
    const t=.046+rand()**.67*.92;
    particle(t,(.015+t*.404)*(.24+.82*rand()),rand()*tau,i%16===0?6:i%4?3:4,1.4+rand()**5*5,.6+rand()*.39);
  }
  for(let j=0;j<1710;j++){
    const v=j/1710,r=.024+v*.412;
    particle(.042+v*.93+(rand()-.5)*.022,r+rand()*.015,
      .56+tau*(v*3.67+.38*Math.sqrt(v))+(rand()-.5)*.051,j%5===0?5:j%4?3:4,1.1+rand()**2*3.7,.8);
  }
  for(let i=0;i<125;i++){
    const t=.08+rand()**.65*.885;
    particle(t,(.022+.407*t)*(.84+rand()*.21),rand()*tau,i%5?4:6,7+rand()**2*14,1);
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
  // CPU perspective projection, with the same additive point sprites on the GPU or canvas.
  const vertices=new Float32Array(stars.length*7);
  let idx=0,ctx,gl,loc;
  function initDraw(){
    gl=dust.getContext("webgl",{alpha:true,antialias:false,depth:false,preserveDrawingBuffer:false});
    if(!gl){ctx=dust.getContext("2d");return}
    const p=gl.createProgram();
    const shader=(kind,src)=>{
      const v=gl.createShader(kind);gl.shaderSource(v,src);gl.compileShader(v);gl.attachShader(p,v);
    };
    shader(gl.VERTEX_SHADER,"attribute vec3 pt; attribute vec4 col; uniform vec3 screen; varying vec4 rgba; void main(){gl_Position=vec4((pt.xy/screen.xy*2.0-1.0)*vec2(1.0,-1.0),0.,1.);gl_PointSize=max(1.0,pt.z*screen.z);rgba=col;}");
    shader(gl.FRAGMENT_SHADER,"precision mediump float; varying vec4 rgba;void main(){float r=length(gl_PointCoord-.5)*2.;float v=(1.-smoothstep(.135,.33,r))*.84+.3*pow(max(0.,1.-r),2.);gl_FragColor=vec4(rgba.rgb,rgba.a*v);}");
    gl.linkProgram(p);gl.useProgram(p);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    for(const [name,n,off] of [["pt",3,0],["col",4,12]]){
      const a=gl.getAttribLocation(p,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,n,gl.FLOAT,false,28,off);
    }
    loc=gl.getUniformLocation(p,"screen");
  }
  initDraw();
  dust.addEventListener("webglcontextlost",e=>e.preventDefault());
  dust.addEventListener("webglcontextrestored",()=>{initDraw();resize()});
  function dot(x,y,s,i,a){
    if(ctx){
      ctx.globalAlpha=min(1,a);
      if(s<4.5){ctx.fillStyle=palette[i];ctx.fillRect(x,y,.38*s,.38*s)}
      else ctx.drawImage(sprites[i],x-s/2,y-s/2,s,s);
      return;
    }
    const col=rgb[i];
    vertices[idx++]=x;vertices[idx++]=y;vertices[idx++]=s;vertices[idx++]=col[0];vertices[idx++]=col[1];vertices[idx++]=col[2];vertices[idx++]=a;
  }
  function begin(){
    idx=0;
    if(ctx){ctx.globalCompositeOperation="lighter";ctx.clearRect(0,0,w,h)}
    else{gl.viewport(0,0,dust.width,dust.height);gl.clear(gl.COLOR_BUFFER_BIT)}
  }
  function finish(){
    if(!gl)return;
    gl.uniform3f(loc,w,h,dpr);
    gl.bufferData(gl.ARRAY_BUFFER,vertices.subarray(0,idx),gl.DYNAMIC_DRAW);gl.drawArrays(gl.POINTS,0,idx/7);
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
    dpr=min(window.devicePixelRatio||1,sml?1.85:1.5);
    cx=w*(sml?.5:.671);
    const startY=sml?h*.285:max(87,h*.16),endY=sml?h-164:h*.815;
    size=min(endY-startY,w*(sml?1.03:.535));
    size=max(size,110);top=(startY+endY-size)/2;base=top+size;
    heartSize=min(w*.375,h*.275);
    c=setup(front,dpr);
    if(ctx)ctx=setup(dust,dpr);else{dust.width=Math.round(w*dpr);dust.height=Math.round(h*dpr)}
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
  new ResizeObserver(()=>{clearTimeout(resizeTick);resizeTick=setTimeout(resize,80)}).observe(W);
  function arrange(){
    const n=cards.length;
    if(!n)return;
    const cols=sml?(n<=2?1:2):n<=3?n:n===4?2:n<=6?3:4;
    const rows=Math.ceil(n/cols);
    const high=h<580&&!sml?h-134:sml?h*.81-147:h*.78-154;
    const room=w*(sml?.9:.81);
    const s=min(232,room/cols*.8,high/rows*.83,n===1?w*.65:350);
    const pin=min(max(46,size*.126),94);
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
    const poses=[[.348,-.54],[.552,.74],[.766,-.84],[.836,.54],[.635,-.18],[.45,-1.03],[.714,1.18],[.903,-.22]];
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
      item.el.dataset.x=x;item.el.dataset.y=y;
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
    if(!w||now-last<(calm?45:1000/(quality===1?50:34)-1))return;
    const dt=min(.065,(now-last)*.001);last=now;
    if(dt>.049&&now-start>2450)quality=.65;
    if(!calm)time+=dt;
    if(!moving){turn+=speed*dt;speed*=Math.exp(-dt*5)}
    angle+=min(1,dt*11)*(turn-angle);
    const rot=angle+.145*sin(time*.34), ca=cos(rot),sa=sin(rot);
    const step=calm?1:1-Math.exp(-dt*4.1);
    spread+=((view==="album"?1:0)-spread)*step;
    wish+=((view==="wish"?1:0)-wish)*step;
    const sp=ease(spread),he=ease(wish),out=clamp(sp+he);
    const intro=calm?1:ease(clamp((now-start-120)/1400));
    const unit=max(.7,size/470),alpha=min(1,intro*1.5);
    const span=sin(time*.18)*.22,cs=cos(span),ss=sin(span);
    c.clearRect(0,0,w,h);
    begin();
    for(let i=0;i<stars.length;i++){
      const p=stars[i];
      if(i%100>quality*100&&p.radius<4)continue;
      const z=ca*p.z-sa*p.x,perspective=3.55/(3.55-z);
      let x=cx+size*(ca*p.x+sa*p.z)*perspective;
      let y=top+size*((p.y-.48)*perspective+.48+z*.038);
      let lum=p.alpha*(.82+.18*sin(time*2.3+p.f))*(.68+z*.99);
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
      if(!ctx){d*=1.17+.26*(1-out);lum*=1.15}
      dot(x,y,d,tone,lum*alpha);
      if(p.radius>8&&p.phase<1.87){
        c.globalAlpha=min(1,lum*1.45)*alpha;
        flare(x,y,d*(.22+.10*sin(time*2.1+p.phase)),tone===6?"#ff9f73":"#fff7d0");
      }
    }
    finish();
    c.globalAlpha=(1-out)*alpha;
    if(out<.99){
      for(const p of balls){
        const z=ca*p.z-sa*p.x;
        if(z<.024)continue;
        const q=3.55/(3.55-z);
        const x=cx+size*(ca*p.x+sa*p.z)*q,y=top+size*((p.y-.48)*q+.48+z*.038),r=p.rad*size;
        const fill=c.createRadialGradient(x-r*.38,y-r*.45,0,x,y,r);
        fill.addColorStop(0,"#fff7bd");fill.addColorStop(.25,p.tint?"#ff9180":"#ffd875");
        fill.addColorStop(.75,p.tint?"#bb2320":"#b96a15");fill.addColorStop(1,p.tint?"#6e0e16":"#754012");circle(x,y,r,fill);
      }
      glow(cx,base+size*.057,size*.62,"#fbc86229",.1);
      for(const [dx,dy,a,b] of ground){
        c.globalAlpha=alpha*(1-out)*(1-dy)*a*.69;c.fillStyle=b<.4?"#70d8c5":"#ffda87";
        c.fillRect(cx+size*dx*.66,base+size*(.04+.134*dy),1+6*b,unit);
      }
    }
    c.globalAlpha=1-out;
    crown(cx,top+size*.014,unit*(34+sin(time*2)*1.3));
    c.globalAlpha=1;
    for(const [x,y,z,f] of snow){
      const u=(x*w+cos(f+time*(.32+z*.12))*12+time*5)%w,v=(y*h+time*(8+z*30))%h;
      c.globalAlpha=.2+.53*z;
      circle(u,v,.47+z*1.54,"#f1f9ff");
    }
    c.globalAlpha=1;showFire();
    renderCards(sp,he,rot,ease(clamp((intro-.49)*2)));
  }
  W.addEventListener("pointerdown",e=>{
    if(!e.isPrimary||e.button)return;
    moving=true;dragged=false;downX=e.clientX;angle0=turn;speed=0;
    e.target.setPointerCapture(e.pointerId);
  });
  W.addEventListener("pointermove",e=>{
    if(!moving||!e.isPrimary)return;
    const dx=e.clientX-downX;
    if(abs(dx)>7)dragged=true;
    if(dragged&&view==="tree"){const target=angle0+dx*5/size;speed=max(-3,min(3,(target-turn)*22));turn=target}
  });
  for(let evt of ["pointercancel","pointerup","lostpointercapture"])W.addEventListener(evt,e=>{if(e.isPrimary)moving=false});
  W.addEventListener("click",e=>{if(dragged&&e.detail){e.stopPropagation();dragged=false}},true);
  window.Forest={hang,mode(v){view=v;if(v==="wish")burstTime=time+.4},turn(amount){turn+=amount}};
  resize();start=performance.now();requestAnimationFrame(frame);
})();

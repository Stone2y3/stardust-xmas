// Three-dimensional sprays of evergreen needles. Both backends project the same branch geometry.
window.makeFir = function(){
  "use strict";
  const {sin,cos,PI}=Math;
  let seed=31846;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const img=document.createElement("canvas");
  img.width=320;img.height=196;
  const c=img.getContext("2d");
  function stroke(x,y,a,b,color,width){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke();
  }
  const dark=["#02231f","#012f26","#083932","#053127","#07442d"];
  const green=["#124233","#155440","#19654a","#237450","#0a4d39","#196447","#388261","#477451"];
  function leaf(x,y,a,b,len,pass){
    const vx=a-x,vy=b-y,l=Math.hypot(vx,vy),ux=vx/l,uy=vy/l;
    stroke(x,y,a,b,pass?"#335132":"#072c23",pass?2:8);
    for(let i=0;i<64;i++){
      const t=i/65,side=i%2?1:-1,hx=x+t*vx,hy=y+t*vy;
      const u=len*(.6+.48*rnd())*(1-.53*t),v=side*(.21+.66*rnd())*u;
      const f=rnd();
      let color=pass?(f>.956?"#7eac70":green[Math.floor(rnd()*green.length)]):dark[Math.floor(rnd()*dark.length)];
      stroke(hx,hy,hx+ux*u-uy*v,hy+uy*u+ux*v,color,pass?.8+rnd()*1.8:5.5);
    }
  }
  for(let pass=0;pass<2;pass++){
    stroke(0,98,290,98,pass?"#4c5835":"#01241d",pass?3:14);
    for(let i=0;i<24;i++){
      const u=i/24,x=2+u*249,y=98+5*sin(u*4);
      leaf(x,y,x+45+rnd()*46*(1-u),y+(i%2?1:-1)*(67-44*u)*(.72+rnd()*.38),30-12*u,pass);
    }
    leaf(138,99,296,94,31,pass);
  }
  const vertex=[],items=[],ends=[];
  const layerY=[.135,.221,.321,.423,.539,.666,.795,.928];
  const radius=[.055,.092,.14,.19,.241,.293,.352,.411];
  function spray(y,r,a,rootY,rootR,bend,width,shade,roll){
    const dx=r*sin(a),dz=r*cos(a);
    const from=[rootR*sin(a+bend),rootY,rootR*cos(a+bend)];
    const to=[dx,y,dz];
    const slope=[width*cos(a)*cos(roll),width*sin(roll),-width*sin(a)*cos(roll)];
    items.push({from,to,slope,shade,z:0});
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
      const b=u?to:from,s=v-.5;
      vertex.push(b[0]+s*slope[0],b[1]+s*slope[1],b[2]+s*slope[2],u,v,shade);
    }
  }
  for(let k=7;k>=0;k--){
    const n=8+2*k;
    for(let j=0;j<n;j++){
      const a=2*PI*(j+rnd()*.21)/n+2.39*k;
      const y=layerY[k]+(rnd()-.45)*(.021+.023*k/7);
      const r=radius[k]*(.92+.115*rnd()),dy=.089+.092*y;
      const width=.057+.098*y;
      const light=.81+.42*rnd();
      spray(y-.038,r*.88,a,y-dy*1.22,r*.07,.1,width*1.66,.58,(-.75+rnd()*1.5));
      spray(y+.008,r,a,y-dy,r*.21,-.074,width*1.22,light,rnd()*.55-.28);
      for(let b of [-1,1]){
        const end=a+b*(.103+.33/(k+2));
        spray(y-.014-rnd()*.024,r*(.84+.17*rnd()),end,y-dy*.82,r*.47,-b*.14,width*.91,light*(.85+.18*rnd()),b*(.6+rnd()*.51));
      }
      spray(y+.014,r*(.93+.09*rnd()),a,y-.1,r*.69,.02,width*.91,light*1.18,1.35+rnd()*.4);
      ends.push([y,r,a]);
    }
  }
  let program,count,buffer,texture,attrs,params;
  function init(gl){
    const v=`attribute vec3 p;
    attribute vec3 uv;
    uniform vec4 tree;
    uniform mediump vec4 spin;
    varying vec2 tex;
    varying float light;
    void main(){
      float z=spin.x*p.z-spin.y*p.x;
      float x=spin.x*p.x+spin.y*p.z;
      float q=3.55/(3.55-z);
      vec2 pt=vec2(x*q,(p.y-.48)*q+.48+.038*z);
      pt=(pt-vec2(0.,.48))*spin.w+vec2(0.,.48);
      gl_Position=vec4(tree.xy+tree.zw*pt,-z,1.);
      tex=uv.xy;
      light=uv.z*(.55+.63*tex.x)*(.88+.75*z-.42*x);
    }`;
    const f=`precision mediump float;
    uniform sampler2D bough;
    uniform mediump vec4 spin;
    varying vec2 tex;
    varying float light;
    void main(){
      vec4 v=texture2D(bough,tex);
      if(v.a<.31)discard;
      gl_FragColor=vec4(v.rgb*light,spin.z*smoothstep(.3,.72,v.a));
    }`;
    program=gl.createProgram();
    for(const [src,type] of [[v,gl.VERTEX_SHADER],[f,gl.FRAGMENT_SHADER]]){
      const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);gl.deleteShader(sh);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    attrs=["p","uv"].map(n=>gl.getAttribLocation(program,n));
    params=["tree","spin"].map(n=>gl.getUniformLocation(program,n));
    buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertex),gl.STATIC_DRAW);count=vertex.length/6;
    texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    const tmp=document.createElement('canvas');tmp.width=512;tmp.height=256;
    tmp.getContext('2d').drawImage(img,0,0,512,256);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tmp);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_NEAREST);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  function paint(gl,w,h,x,y,size,ca,sa,alpha){
    if(alpha<.025)return;
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    attrs.forEach((a,i)=>{gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,24,i*12)});
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.uniform4f(params[0],2*x/w-1,1-2*y/h,2*size/w,-2*size/h);
    gl.uniform4f(params[1],ca,sa,alpha,.86+.14*alpha);
    gl.drawArrays(gl.TRIANGLES,0,count);
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
  }
  // Cache the symmetric inner canopy in 2D. The outer boughs rotate independently.
  const core=document.createElement("canvas"),tip=document.createElement("canvas");
  tip.width=100;tip.height=62;
  const small=tip.getContext("2d");small.imageSmoothingQuality="high";
  small.drawImage(img,0,0,tip.width,tip.height);
  core.width=core.height=0;
  const surface=items.filter((b,i)=>i%5===4||i%5===1);
  function canopy(g,x,y,sz,ca,sa,alpha,full,list){
    if(alpha<.025)return;
    for(let it of list)it.z=ca*it.to[2]-sa*it.to[0];
    list.sort((a,b)=>a.z-b.z);
    g.save();g.globalCompositeOperation="source-over";g.translate(x,y);
    for(const it of list){
      const s=it.slope,a=it.from,b=it.to,z=it.z;
      if(z<(full?-.025:.005))continue;
      const q=3.55/(3.55-z),q2=3.55/(3.55-ca*a[2]+sa*a[0]);
      const x0=(ca*a[0]+sa*a[2])*q2,y0=(a[1]-.48)*q2+.48+(ca*a[2]-sa*a[0])*.038;
      const up=(ca*s[0]+sa*s[2])*q,side=s[1]*q;
      g.save();
      g.transform(((ca*b[0]+sa*b[2])*q-x0)*sz/320,((b[1]-.48)*q+.48+z*.038-y0)*sz/320,
                  up*sz/196,side*sz/196,(x0-up*.5)*sz,(y0-side*.5)*sz);
      g.globalAlpha=Math.min(1,alpha*it.shade);g.drawImage(full?img:tip,0,0,320,196);g.restore();
    }
    g.restore();
  }
  function canvas(g,x,y,sz,ca,sa,alpha){
    if(alpha<.025)return;
    const n=Math.min(800,Math.ceil(sz*1.25));
    if(core.width!==n){
      core.width=core.height=n;
      const backup=core.getContext("2d");
      canopy(backup,n*.50,.02*n,n*.9,1,0,1,true,items);
      backup.globalCompositeOperation="source-atop";
      backup.fillStyle="#001d1a54";backup.fillRect(0,0,n,n);
    }
    g.save();g.globalAlpha=alpha;
    g.drawImage(core,x-sz/1.8,y-.02*sz/.90,sz/.90,sz/.90);
    g.restore();
    canopy(g,x,y,sz,ca,sa,alpha*.88,false,surface);
  }
  return {init,paint,canvas,ends};
};

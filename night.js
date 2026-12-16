/* A seeded, single-frame winter landscape. The main renderer owns the moving lights. */
(() => {
  "use strict";
  const {sin,cos,min,max,floor,abs,sqrt,PI}=Math;
  const mix=(a,b,t)=>a+(b-a)*t, sat=x=>min(1,max(0,x));
  const rng=n=>()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);

  // Orthographic relief, composed from ridged noise. Paint far to near to get
  // snowfields on sunward facets and shadowed rock faces on the steeper slopes.
  function mountains(c,w,h,water,far){
    const rand=rng(far?101:93);
    const W=min(1460,Math.ceil(w*1.36)),D=95,H=Math.ceil(h*.27*W/w);
    const tile=document.createElement("canvas");
    tile.width=W;tile.height=H;
    const g=tile.getContext("2d"),img=g.createImageData(W,H),pix=img.data;
    const field=new Float32Array(D*W);
    let strength=.21;
    for(let size=65;size>1;size*=.48){
      const step=size*max(1.4,H*.011);
      const nx=Math.ceil(W/step)+2,nz=Math.ceil(D/size)+2;
      const lattice=Float32Array.from({length:nx*nz},rand);
      for(let z=0;z<D;z++){
        const v=z/size,base=floor(v)*nx,b=v-floor(v);
        for(let x=0;x<W;x++){
          const t=x/step,u=floor(t),a=t-u,i=u+base;
          const n=mix(mix(lattice[i],lattice[i+1],a),mix(lattice[i+nx],lattice[i+nx+1],a),b);
          field[z*W+x]+=strength*(.42-abs(n*2-1));
        }
      }
      strength*=.60;
    }
    const peaks=far?
      [[-.02,.66,.5],[.107,.74,.39],[.235,.54,.25],[.315,.49,.59],[.412,.34,.34],[.522,.40,.31],[.66,.35,.49],[.747,.46,.54],[.866,.68,.38],[.932,.61,.44],[1,.64,.42]]:
      [[0,.52,.39],[.201,.40,.48],[.36,.24,.23],[.56,.21,.3],[.72,.26,.51],[.794,.42,.24],[.975,.57,.45]];
    // Restrict the inner loop to peaks whose ridges can reach this column.
    const peaksByX=Array.from({length:W},(_,x)=>peaks.filter(([cx,b])=>abs(x/W-cx)*min(2.3,w/h)*2.25 < b+.21));
    const relief=new Float32Array(W*D),spread=min(2.3,w/h)*2.25;
    for(let z=0;z<D;z++){
      for(let x=0;x<W;x++){
        let v=-1,warp=0;
        const group=peaksByX[x];
        for(let j=0;j<group.length;j++){
          const peak=group[j];
          const dx=(x/W-peak[0])*spread,dy=(z/D-peak[2])*1.25;
          const elev=peak[1]-sqrt(dx*dx+dy*dy);
          if(elev>v){
            v=elev;warp=dx*max(-.48,min(.48,dy))*.39;
          }
        }
        const src=min(W-1,max(0,x-W*warp*1.6/spread));
        const index=floor(src)+z*W;
        relief[z*W+x]=(v+mix(field[index],field[index+1]||0,src-floor(src)))*H;
      }
    }
    const lo=far?[14,41,56]:[7,27,40], ice=far?[81,128,139]:[46,84,95];
    for(let z=1;z<D-1;z++)for(let x=0;x<W;x++){
      const k=z*W+x,p=relief[k],q=relief[k+W];
      if(p<0||q>p)continue;
      const dx=x&&x<W-1?(relief[k+1]-relief[k-1])*.5:0;
      const slope=(q-relief[k-W])*.5*D/H;
      const intensity=sat((.36+dx*.69-slope*.13)/sqrt(.55+dx*dx+slope*slope*.17));
      const snow=sat((p/H-(far?.35:.41)) * 6+rand()*.32+(.65-abs(dx))*.39);
      const t=.12+.27*intensity+(.16+intensity*.45)*snow;
      const r=mix(lo[0],ice[0],t),green=mix(lo[1],ice[1],t),blue=mix(lo[2],ice[2],t);
      for(let y=max(0,H-1-floor(p));y<min(H,H-floor(q));y++){
        const i=(x+y*W)*4;
        pix[i]=r;pix[i+1]=green;pix[i+2]=blue;pix[i+3]=255;
      }
    }
    g.putImageData(img,0,0);
    c.drawImage(tile,0,water-h*.27,w,h*.27+2);
  }

  window.paintNight=(c,w,h,centerX,baseY,treeHeight)=>{
    if(w<2||h<2)return;
    c.save();
    const r=rng(21990),gauss=()=>(r()+r()+r()+r()-2)*1.7;
    const unit=max(.72,min(1.65,Math.min(h,w*1.32)/800));
    const water=min(h*.82,max(h*.694,baseY-.051*h));
    function gradient(y,height,colors){
      const g=c.createLinearGradient(0,y,0,y+height);
      for(const [t,color] of colors)g.addColorStop(t,color);
      c.fillStyle=g;c.fillRect(0,y,w,height+.5);
    }
    function glow(x,y,a,b,col,alpha=1){
      c.save();c.translate(x,y);c.scale(a,b);c.globalAlpha=alpha;
      const g=c.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,col);g.addColorStop(1,col+"00");c.fillStyle=g;
      c.fillRect(-1,-1,2,2);c.restore();
    }
    function shape(points,ink){
      c.beginPath();
      for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
      c.closePath();c.fillStyle=ink;c.fill();
    }
    gradient(0,h,[[0,"#020915"],[.31,"#051728"],[.51,"#0c303e"],[.65,"#21555c"],[.78,"#214555"],[1,"#010913"]]);
    glow(centerX,water*.87,w*.61,h*.4,"#307065",.48);
    c.save();
    c.globalCompositeOperation="screen";
    for(let i=0;i<104;i++){
      const t=r(),x=w*t,y=water*(.78-.86*t+.08*sin(5*t)+gauss()*.07);
      const s=h*(.045+r()*.18);
      glow(x,y,s,s*.62,i%4?"#427787":"#ac8967",.01+r()*.028);
    }
    for(let i=0;i<w*h/811;i++){
      const t=r(),x=w*t,y=water*(.78-.86*t+.08*sin(5*t)+gauss()*.082);
      c.fillStyle="#b9e1e9";c.globalAlpha=.04+r()*.29;
      const size=r()*.98+.28;c.fillRect(x,y,size,size);
    }
    for(let i=0;i<w*h/1140;i++){
      const x=r()*w,y=r()*water,sz=(.37+r()**6*1.64)*unit;
      const color=r()<.38?"#ffe3b4":"#d4eaff",alpha=(.21+r()*.66)*(1-y/water*.43);
      c.globalAlpha=alpha;c.fillStyle=color;
      c.beginPath();c.arc(x,y,sz*.52,0,2*PI);c.fill();
      if(sz>1.2){
        glow(x,y,sz*4,sz*4,color,alpha*.23);
        if(i%4===0)shape([x-.17*sz,y-.2*sz,x,y-sz*3.2,x+.17*sz,y-.2*sz,x+2*sz,y,x+.17*sz,y+.2*sz,x,y+3.2*sz,x-.17*sz,y+.2*sz,x-2*sz,y],color);
      }
    }
    c.restore();
    mountains(c,w,h,water,true);
    glow(centerX,water-h*.069,w*.76,.1*h,"#439692",.21);
    mountains(c,w,h,water,false);
    for(let j=0;j<32;j++)glow(w*r(),water-h*(.025+.059*r()),w*(.1+.28*r()),h*(.003+.023*r()),"#69a7a6",.02+r()*.044);

    function fir(x,y,s,ink,detailed=false){
      const top=y-s,spread=.13+.075*r(),tilt=(r()-.5)*s*.068;
      const n=detailed?floor(19+12*r()):7;
      c.fillStyle=ink;c.fillRect(x-.009*s,y-s*.89,.018*s,s*.89);
      c.beginPath();
      for(const sign of [-1,1]){
        c.moveTo(x+tilt,top);
        for(let i=1;i<=n;i++){
          const f=i/n,stem=x+tilt*(1-f),L=s*spread*f**.69*(.49+r()*.58)*sign;
          const b=top+(f*.93+.045)*s;
          const Y=b-s*(.07+.07*r());
          if(detailed){
            c.lineTo(stem+L*.33,Y);
            for(let j=1;j<=6;j++){
              const t=j/6;
              c.lineTo(stem+L*(.31+.75*t),mix(Y,b,t)+s*(r()-.5)*.052);
              c.lineTo(stem+L*(.18+.62*t),mix(Y,b,t)+s*(r()-.5)*.034);
            }
          }else c.lineTo(stem+L,b);
          c.lineTo(stem+L*(.15+.39*r()),b-s*(.034+r()*.05));
        }
        c.lineTo(x,y);c.closePath();
      }
      c.fill();
    }
    const slope=(x,z)=>{
      const u=x/w,s=Math.abs(u-.5)*2;
      return min(water-.002*h,water-h*(.037-.021*z+(s**2)*(.124-z*.036)+.016*sin(13*u+z)*sin(18*u-z)+.006*sin(44*u+z)));
    };
    const shades=["#12303d","#092334","#051827"];
    for(let z=0;z<3;z++){
      const ink=shades[z];
      c.beginPath();c.moveTo(-1,water+2);
      for(let x=0;x<=w+3;x+=2)c.lineTo(x,slope(x,z));
      c.lineTo(w+3,water+2);c.fillStyle=ink;c.fill();
      for(let x=-8;x<w+8;x+=unit*(.85+r()*(1+z))){
        const t=Math.abs(x/w-.5)*2;
        fir(x,slope(x,z)+4,unit*(7+(11+z*10)*(t+.25)*r()**1.3),ink);
      }
      if(z<2)glow(centerX,water,w*.87,.085*h,"#64aca5",.16);
    }

    const lanterns=[];
    function cottage(x,y,a){
      const height=.81*a;
      const top=y-height;
      glow(x,y,a*2.3,a*1.58,"#ffa641",.11);
      c.fillStyle="#071721";c.fillRect(x-a*.57,top+a*.31,a*1.15,height-a*.24);
      shape([x-a*.63,top+a*.33,x-a*.26,top,x+a*.23,top,x+a*.63,top+a*.34],"#143346");
      shape([x-a*.26,top,x+a*.23,top,x+a*.63,top+a*.34,x+a*.05,top+a*.34],"#63828b");
      shape([x-a*.73,top+a*.34,x-a*.26,top-a*.04,x+a*.12,top+a*.34,x+a*.03,top+a*.34,x-a*.25,top+a*.065,x-a*.63,top+a*.36],"#82a2a7");
      c.fillStyle="#102632";c.fillRect(x+a*.07,top-.094*a,a*.1,a*.23);
      for(const dx of [-.41,-.19,.15,.36]){
        if(r()<.16)continue;
        glow(x+dx*a,top+.54*a,a*.33,a*.31,"#ff9b2f",.57);
        c.fillStyle="#ffdc88";c.fillRect(x+dx*a,top+.46*a,a*.098,a*.16);
      }
      glow(x,y-a*.27,a*1.1,a*.53,"#ffac4f",.19);
      lanterns.push(x);
    }
    for(let side of [-1,1]){
      for(let j=0;j<4;j++){
        const u=(side<0?.189:.84)+(j-1.5)*.036,x=w*u,y=slope(x,2)-h*.005;
        const size=min(23*unit,.029*w)*(j===(side<0?1:2)?1:.34+r()*.32);
        cottage(x,y,size);
        for(let i=0;i<5;i++){
          const sx=x+(r()-.5)*size*4;
          fir(sx,y+size*.34,(.3+r()*1.22)*size,"#061a25");
        }
      }
    }
    // Reflection in the ice, broken up in narrow bands.
    const ratio=c.getTransform().a;
    const reflection=document.createElement("canvas");
    reflection.width=Math.ceil(w);reflection.height=Math.ceil(h-water)+1;
    const rc=reflection.getContext("2d");
    rc.translate(0,reflection.height);rc.scale(1,-1);
    rc.drawImage(c.canvas,0,(water-reflection.height)*ratio,w*ratio,reflection.height*ratio,0,0,w,reflection.height);
    gradient(water,h-water,[[0,"#0d2c34"],[.31,"#071b25"],[1,"#020916"]]);
    for(let j=0;j<reflection.height;j++){
      const f=j/reflection.height;
      c.globalAlpha=.43*(1-f)**3;
      c.drawImage(reflection,0,j,w,1,(r()-.5)*(2+f*21),water+j,w,1.24);
    }
    c.globalAlpha=1;
    glow(centerX,water,w*.43,h*.16,"#295959",.22);
    for(let i=0;i<w*1.4;i++){
      let f=r()**2,x=r()*w,y=water+h*f*.19;
      c.fillStyle="#8cc5c5";c.globalAlpha=r()*.13*(1-f);
      c.fillRect(x,y,unit*r()*(1+f*20),r()*.83+.19);
    }
    for(const x of lanterns){
      for(let i=0;i<53;i++){
        let f=r()**1.8;
        c.globalAlpha=r()*.45*(1-f);
        c.fillStyle="#f1ab54";c.fillRect(x+(r()-.5)*(11+f*16)*unit,water+h*f*.088,(1+r()*6)*unit,.2+r()*.86);
      }
    }
    c.globalAlpha=1;
    for(let side of [-1,1]){
      const corner=side===-1?0:w;
      const reach=w*(side===-1?.153:.127);
      for(let row=0;row<3;row++){
        const ground=t=>water+h*(.014+row*.018-.082*(1-t)**2+.004*sin(14*t+side));
        const ink=["#09212d","#051723","#03111b"][row];
        const len=reach*(1-.21*row);
        c.beginPath();c.moveTo(corner,ground(1)+h*.02);
        for(let i=0;i<=48;i++)c.lineTo(corner-side*len*i/48,ground(i/48));
        for(let i=24;i>=0;i--)c.lineTo(corner-side*len*i/24,ground(1)+h*.022*(1-i/24)+r()*1.95);
        c.fillStyle=ink;c.fill();
        for(let i=0;i<26;i++){
          const t=i/26,x=corner-side*len*t;
          const s=min(.38*w,.33*h)*(.05+(.25+row*.34)*(.18+r()**3)*((1-t)**.74));
          fir(x,ground(t),s,ink,s>30);
        }
      }
    }
    c.restore();
  };
})();

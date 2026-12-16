window.makeOrnamentAtlas = function() {
  return [0,1,2,3].map(id=>{
    const el=document.createElement("canvas");
    el.width=el.height=192;
    const c=el.getContext("2d"),tau=2*Math.PI;
    const path=(d,f,s,w=1)=>{
      const p=new Path2D(d);
      if(f){c.fillStyle=f;c.fill(p)}
      if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke(p)}
    };
    const fill=(g,colors)=>{colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g};
    const metal=(x,y,X,Y)=>fill(c.createLinearGradient(x,y,X,Y),["#945103","#ffe380","#fffce3","#eba421","#9c530e","#ffe496"]);
    const oval=(x,y,rx,ry,f,r=0)=>{
      c.fillStyle=f;c.beginPath();c.ellipse(x,y,rx,ry,r,0,tau);c.fill();
    };
    if(id===3){
      const silk=(x,y,X,Y)=>fill(c.createLinearGradient(x,y,X,Y),["#780212","#cd081a","#ff6651","#ed1423","#bb0015","#68050d"]);
      const half=()=>{
        path("M96 80C77 93 57 118 34 124Q13 128 9 157L37 148 41 173C61 151 88 165 96 80",silk(55,115,70,156),"#750211",1.5);
        path("M98 76Q91 129 55 142Q76 119 68 99Z","#770013");
        path("M96 70C65 77 58 149 32 184L57 170 73 189C96 144 69 128 103 73",silk(49,130,86,143),"#780311",1.6);
        path("M38 179Q58 146 63 121Q60 151 38 179","#ffbf86aa");
        path("M99 59C70 40 17 -2 10 27Q-1 72 9 95Q21 123 96 83Z",silk(39,16,20,103),"#680214",2);
        path("M8 86C16 37 64 82 97 77Q17 128 8 86",fill(c.createLinearGradient(30,58,42,102),["#34030e","#780112","#d41320"]),"#ff7c55",2);
        path("M11 34C17 -7 65 46 87 60Q16 8 11 34","#ffb092bf");
        path("M15 43Q52 43 92 72Q39 52 15 43","#ffae82ab");
        path("M91 61Q69 47 52 46L92 72 55 64 92 78Z","#7a001586");
      };
      half();c.save();c.translate(192,0);c.scale(-1,1);half();c.restore();
      path("M81 51Q101 44 112 53Q124 72 111 91Q93 100 79 89Q68 74 81 51",silk(74,70,117,68),"#9b0013",2);
      path("M80 55Q96 45 110 53",null,"#ffb990",2.5);
      return el;
    }
    c.translate(96,106);
    path("M-6 -87C-27 -109 26 -109 6 -87",null,metal(-13,0,12,0),4);
    path("M-18 -74L-15 -92H15L18 -74Z",metal(-17,0,17,0),"#b57e34",1.6);
    for(let j=-12;j<15;j+=6)path("M"+j+" -88v13",null,"#a05220a0",2);
    const colors=[
      ["#ffbda2","#fc4133","#d30319","#8c0016","#530015","#a40b0e"],
      ["#fffbc8","#ffec95","#ffa928","#bc610d","#924405","#ffcd4b"],
      ["#ffffff","#fffdee","#ffedc9","#eccca2","#bd9584","#fae9c5"]
    ][id];
    oval(0,0,82,82,fill(c.createRadialGradient(-30,-46,2,-8,5,95),colors));
    c.save();c.clip();
    if(id===1){
      for(let j=0;j<12;j++){
        c.rotate(tau/12);
        path("M0 -6L-20 -60 0 -93 20 -60Z",j%4===1?"#fff9df45":"#9e550c36","#fffbce55",1.5);
        path("M0 -6L0 -93 20 -60Z",j%3===1?"#fffeefd9":"#8439003b");
      }
    }
    c.lineCap="round";
    const gold=metal(-32,-52,40,65);
    if(id===2) {
      c.save();c.rotate(.16);
      for(let i=0;i<6;i++){
        c.rotate(tau/6);
        path("M0 0V-64M-14 -49L0 -35 14 -49M-16 -9L0 -31 16 -9",null,"#bf771e",5);
        path("M0 0V-64M-14 -49L0 -35 14 -49M-16 -9L0 -31 16 -9",null,"#ffda75",2);
        oval(0,-66,4,5,gold);
      }
      c.restore();oval(0,0,10,10,gold);
    }else if(id===0){
      for(const y of [-11,12,17]){
        path("M-84 "+y+"q84 35 168 0",null,gold,y===12?4:2.4);
      }
      for(let i=-4;i<=4;i++){
        let x=Math.sin(i*.36)*79;
        c.save();c.translate(x,17-x*x*.00245);c.rotate(x*-.004);
        path("M-9 0L-2 -2 0 -10 2 -2 9 0 2 2 0 10 -2 2Z","#ffe69e");c.restore();
      }
    }
    oval(0,0,82,82,fill(c.createRadialGradient(0,0,69,0,0,83),["#ffffff00","#ffc86028","#ffe9be9c"]));
    oval(-28,-49,31,12,"#fff9dc94",-.48);
    oval(-37,-45,14,7,"#fffffff5",-.48);
    oval(-56,-25,6,5,"white");
    oval(51,36,3.5,16,"#ffda98b5",.56);
    c.restore();
    return el;
  });
};

(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const {Forest,Carol,HandsInput,AlbumApi}=window;
  const DEFAULT_GREETING="愿你的每一个冬天，都有星光，\n也有人陪你看雪。";
  const demo=["下第一场雪时，又想起了你。","那天的晚霞，慢得刚刚好。","今晚的月亮，分你一半。"].map((caption,i)=>{
    const a=document.createElement("canvas");a.width=900;a.height=660;
    const c=a.getContext("2d");c.scale(3,3);drawPrint(c,i);
    return {src:a.toDataURL("image/jpeg",.95),caption};
  });
  const viewer=$("viewer"),settings=$("settings"),adminDlg=$("adminDlg"),hint=$("clue"),pointer=$("pointer");
  const caption=$("caption"),file=$("file");
  const dialogs=[$("helpDlg"),settings,adminDlg,viewer];
  let album={photos:[],greeting:DEFAULT_GREETING,limit:8},editing=null,images=[],nodes=[],current=0,mode="tree",pick=0,editVersion=0;
  let isAdmin=false,albumLoading=true,albumError=null,saving=false,loginBusy=false;
  let audioOn=false,cam=false,turnX=null,was="",active=-1,hideLater,cameraSeq=0,lastPinch=-1000;
  const hasDialog=()=>dialogs.some(d=>d.open);
  const compact=matchMedia("(max-aspect-ratio:10/11),(max-width:760px) and (orientation:portrait)");
  function notify(text,ms=3700){
    clearTimeout(hideLater);$("toast").textContent=text;$("toast").hidden=false;
    hideLater=setTimeout(()=>$("toast").hidden=true,ms);
  }
  function icon(button,ref){
    button.querySelector("use").setAttribute("href","#"+ref);
  }
  function hintText(){
    if(albumLoading){hint.textContent="正在加载云端相册…";return;}
    if(albumError&&!cam){hint.textContent="云端相册加载失败，请稍后重试";return;}
    if(cam)hint.textContent=({tree:"张掌展开相册 · 双手比心",album:"食指指向照片，捏合打开",wish:"握拳回到圣诞树"})[mode];
    else hint.textContent=({tree:compact.matches?"左右拖动旋转，轻点照片":"左右拖动旋转圣诞树，轻点照片查看回忆",album:"点照片查看回忆",wish:"愿你圣诞快乐"})[mode];
  }
  compact.addEventListener("change",hintText);
  function dialogMayClose(dlg){
    return !((dlg===settings&&saving)||(dlg===adminDlg&&loginBusy));
  }
  for(const dlg of dialogs){
    dlg.querySelector("[data-close]").onclick=()=>{if(dialogMayClose(dlg))dlg.close()};
    dlg.addEventListener("click",e=>{
      if(e.target!==dlg||!dialogMayClose(dlg))return;
      const b=dlg.getBoundingClientRect();
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close();
    });
    dlg.addEventListener("cancel",e=>{if(!dialogMayClose(dlg))e.preventDefault()});
  }
  adminDlg.addEventListener("close",()=>{$("adminPassword").value=""});
  settings.addEventListener("close",()=>{editVersion++});
  function change(v){
    if(viewer.open)viewer.close();
    if(v===mode)return;
    mode=v;document.body.dataset.view=v;Forest.mode(v);
    $("spread").querySelector("span").textContent=v==="tree"?"散开星尘":"聚成圣诞树";
    icon($("spread"),v==="tree"?"spark":"tree");
    $("memories").inert=v==="wish";
    hintText();
  }
  $("spread").onclick=()=>change(mode==="tree"?"album":"tree");
  $("wish").onclick=()=>change("wish");
  $("guide").onclick=()=>$("helpDlg").showModal();
  function render(){
    images=album.photos.length?album.photos:demo;
    $("message").textContent=album.greeting||DEFAULT_GREETING;
    nodes=images.map((item,i)=>{
      const b=document.createElement("button"),pr=document.createElement("span"),img=new Image();
      img.src=item.src;img.alt="";img.draggable=false;
      pr.className="print";pr.style.setProperty("--tilt",[-9,8,-5,9,-8,4,8,-4][i]+"deg");
      pr.append(img);b.append(pr);b.setAttribute("aria-label","打开照片 "+(i+1)+" "+item.caption);
      b.addEventListener("click",()=>show(i));return b;
    });
    $("memories").replaceChildren(...nodes);Forest.hang(nodes);
  }
  function show(i){
    current=(i+images.length)%images.length;
    const entry=images[current];
    $("large").src=entry.src;$("large").alt=entry.caption||"我的照片";
    $("memoryLine").textContent=entry.caption;
    $("index").textContent=(current+1)+" / "+images.length;
    $("previous").hidden=$("next").hidden=images.length<2;
    if(!viewer.open)viewer.showModal();
  }
  $("previous").onclick=()=>show(current-1);
  $("next").onclick=()=>show(current+1);
  let beginSwipe=0;
  $("large").addEventListener("pointerdown",e=>{beginSwipe=e.clientX;e.target.setPointerCapture(e.pointerId)});
  $("large").addEventListener("pointerup",e=>{if(Math.abs(e.clientX-beginSwipe)>44)show(current+(e.clientX<beginSwipe?1:-1))});
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!hasDialog())change("tree");
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    const dir=e.key==="ArrowLeft"?-1:1;
    if(viewer.open)show(current+dir);
    else if(!hasDialog()&&mode==="tree")Forest.turn(.38*dir);
  });
  const music=$("audio");
  function silence(){
    audioOn=false;Carol.stop();icon(music,"mute");music.title="播放 All I Want for Christmas Is You · 从 0:48 开始";music.setAttribute("aria-label","播放音乐");music.setAttribute("aria-pressed","false");
  }
  music.onclick=async()=>{
    if(audioOn){silence();return}
    audioOn=true;
    try{
      await Carol.start();if(!audioOn)return;
      icon(music,"music");music.title="暂停音乐";music.setAttribute("aria-label",music.title);music.setAttribute("aria-pressed","true");
      notify("♪ All I Want for Christmas Is You",2100);
    }catch(e){if(e.name==="AbortError")return;silence();notify("音乐暂时无法播放，请重试。")}
  };
  $("soundtrack").addEventListener("pause",()=>{if(audioOn&&$("soundtrack").paused)silence()});

  function newId(){
    if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{
      const r=crypto.getRandomValues(new Uint8Array(1))[0]&15;
      return (c==="x"?r:(r&3)|8).toString(16);
    });
  }
  function errorText(error){
    return error&&error.message?error.message:"操作失败，请稍后重试。";
  }
  async function loadAlbum(){
    albumLoading=true;albumError=null;$("customize").disabled=true;hintText();
    try{
      const data=await AlbumApi.getAlbum();
      album={
        photos:Array.isArray(data.photos)?data.photos:[],
        greeting:typeof data.greeting==="string"&&data.greeting?data.greeting:DEFAULT_GREETING,
        limit:Number.isInteger(data.limit)&&data.limit>0?data.limit:8
      };
      isAdmin=Boolean(data.isAdmin);
      render();
    }catch(error){
      albumError=error;
      notify(errorText(error),4900);
    }finally{
      albumLoading=false;$("customize").disabled=false;hintText();
    }
  }
  function editor(){
    const custom=editing.photos.length,entries=custom?editing.photos:demo;
    pick=Math.max(0,Math.min(pick,entries.length-1));
    $("strip").replaceChildren(...entries.map((v,i)=>{
      const b=document.createElement("button"),img=new Image();img.src=v.src;img.alt="";
      b.setAttribute("aria-label","选择照片 "+(i+1));b.setAttribute("aria-pressed",String(i===pick));
      b.onclick=()=>{if(!saving){pick=i;editor()}};b.append(img);return b;
    }));
    $("count").textContent=custom?custom+" / "+album.limit:"示例插画";
    $("remove").disabled=!custom||saving;$("upload").disabled=custom>=album.limit||saving;
    $("privacy").textContent="请谨慎选择要上传的照片：上传后，你的照片和祝福将被所有访问者看到。"+(custom?"移除全部照片后会恢复示例插画。":"添加第一张照片时会换下示例插画。");
    caption.value=custom?entries[pick].caption:(editing.pendingCaption||"");
    caption.disabled=saving;
    caption.placeholder=custom?"记下那一天":"可先写下想说的话，添加照片后会填到第一张照片上";
    $("greeting").disabled=saving;$("logout").disabled=saving;$("save").disabled=saving;
    if(!saving)$("save").textContent="保存到圣诞树";
  }
  function openSettings(){
    editVersion++;pick=0;editing={photos:album.photos.map(x=>({...x,isNew:false})),greeting:album.greeting,pendingCaption:""};
    $("warning").textContent="";$("greeting").value=editing.greeting;
    editor();settings.showModal();settings.scrollTop=0;
  }
  function openAdminDialog(){
    if(adminDlg.open)return;
    $("adminWarning").textContent="";
    $("adminPassword").value="";
    adminDlg.showModal();
    $("adminPassword").focus();
  }
  $("customize").onclick=async()=>{
    if(saving||albumLoading)return;
    if(albumError){
      await loadAlbum();
      if(albumError)return;
    }
    if(!isAdmin){openAdminDialog();return;}
    openSettings();
  };
  async function loginAdmin(e){
    e.preventDefault();
    if(loginBusy)return;
    const password=$("adminPassword").value;
    if(!password){$("adminWarning").textContent="请输入管理员口令。";return;}
    loginBusy=true;
    const button=$("adminLogin"),close=adminDlg.querySelector("[data-close]");
    button.disabled=true;button.textContent="登录中…";close.disabled=true;
    try{
      const data=await AlbumApi.login(password);
      isAdmin=Boolean(data&&data.isAdmin);
      if(isAdmin){
        adminDlg.close();
        openSettings();
      }else{
        $("adminWarning").textContent="登录未成功，请重试。";
      }
    }catch(error){
      $("adminWarning").textContent=errorText(error);
    }finally{
      loginBusy=false;button.disabled=false;button.textContent="登录";close.disabled=false;
    }
  }
  $("adminForm").addEventListener("submit",loginAdmin);
  function setSavingUi(on){
    for(const id of ["save","upload","remove","greeting","caption","logout"])$(id).disabled=on;
    $("save").textContent=on?"正在保存…":"保存到圣诞树";
    settings.querySelector("[data-close]").disabled=on;
  }
  caption.oninput=()=>{if(editing&&editing.photos[pick])editing.photos[pick].caption=caption.value;else if(editing)editing.pendingCaption=caption.value};
  $("remove").onclick=()=>{
    if(saving||!editing)return;
    editing.photos.splice(pick,1);editor();
  };
  $("upload").onclick=()=>{if(!saving)file.click()};
  async function compress(f){
    if(!f.type.startsWith("image/")||f.type==="image/svg+xml")throw Error();
    const u=URL.createObjectURL(f);
    try{
      const pic=new Image();pic.src=u;await pic.decode();
      const a=document.createElement("canvas"),factor=Math.min(1,1440/Math.max(pic.naturalWidth,pic.naturalHeight));
      a.width=Math.max(1,Math.round(pic.naturalWidth*factor));a.height=Math.max(1,Math.round(pic.naturalHeight*factor));
      const c=a.getContext("2d");c.fillStyle="#fff7e7";c.fillRect(0,0,a.width,a.height);c.drawImage(pic,0,0,a.width,a.height);
      return a.toDataURL("image/jpeg",.87);
    }finally{URL.revokeObjectURL(u)}
  }
  file.onchange=async()=>{
    if(saving||!editing)return;
    const files=Array.from(file.files),job=editVersion;file.value="";
    if(!files.length)return;
    const space=album.limit-editing.photos.length;
    if(space<=0){$("warning").textContent="最多可以挂 "+album.limit+" 张照片。";return;}
    $("save").disabled=$("upload").disabled=$("remove").disabled=true;
    $("warning").textContent="正在整理照片…";
    let failed=0;
    for(const f of files.slice(0,space)){
      try{
        const src=await compress(f);if(job!==editVersion)return;
        const first=editing.photos.length===0,pending=first?(editing.pendingCaption||"").trim():"";
        editing.photos.push({id:newId(),src,caption:pending,isNew:true});if(first)editing.pendingCaption="";
        pick=editing.photos.length-1;
      }catch{failed++}
    }
    if(job!==editVersion)return;
    $("warning").textContent=failed?"部分照片无法读取，请选用 JPG 或 PNG。":files.length>space?"最多可以挂 "+album.limit+" 张照片，已添加前 "+space+" 张。":"";
    $("save").disabled=false;editor();
  };
  async function saveAlbum(){
    if(saving||!editing)return;
    if(editing.photos[pick])editing.photos[pick].caption=caption.value;
    editing.greeting=$("greeting").value.trim()||DEFAULT_GREETING;
    saving=true;setSavingUi(true);$("warning").textContent="正在同步到云端…";
    try{
      const wanted=new Set(editing.photos.map(p=>p.id));
      const removed=album.photos.filter(p=>!wanted.has(p.id));
      for(const photo of removed){
        $("warning").textContent="正在删除照片…";
        await AlbumApi.deletePhoto(photo.id);
        album.photos=album.photos.filter(p=>p.id!==photo.id);
      }
      const newPhotos=editing.photos.filter(p=>p.isNew);
      let done=0;
      for(const photo of newPhotos){
        $("warning").textContent="正在上传第 "+(done+1)+" / "+newPhotos.length+" 张照片…";
        const response=await AlbumApi.uploadPhoto({
          id:photo.id,caption:photo.caption,src:photo.src,
          onProgress:f=>{
            const pct=Math.round(((done+f)/newPhotos.length)*100);
            $("warning").textContent="正在上传第 "+(done+1)+" / "+newPhotos.length+" 张照片… "+pct+"%";
          }
        });
        const serverPhoto=response&&response.photo;
        if(!serverPhoto)throw new Error("上传返回数据不完整。");
        const albumIndex=album.photos.findIndex(p=>p.id===serverPhoto.id);
        if(albumIndex>=0)album.photos[albumIndex]=serverPhoto;else album.photos.push(serverPhoto);
        photo.id=serverPhoto.id;photo.src=serverPhoto.src;photo.createdAt=serverPhoto.createdAt;
        photo.contentType=serverPhoto.contentType;photo.sizeBytes=serverPhoto.sizeBytes;photo.isNew=false;
        done++;
        $("warning").textContent="正在上传第 "+done+" / "+newPhotos.length+" 张照片… 100%";
      }
      for(const photo of editing.photos){
        const serverPhoto=album.photos.find(p=>p.id===photo.id);
        if(!serverPhoto||serverPhoto.caption===photo.caption)continue;
        $("warning").textContent="正在保存照片文字…";
        const response=await AlbumApi.updatePhoto(photo.id,photo.caption);
        const updated=response&&response.photo;
        if(!updated)throw new Error("更新返回数据不完整。");
        const idx=album.photos.findIndex(p=>p.id===photo.id);
        if(idx>=0)album.photos[idx]=updated;
        photo.src=updated.src;photo.createdAt=updated.createdAt;photo.contentType=updated.contentType;
        photo.sizeBytes=updated.sizeBytes;photo.caption=updated.caption;
      }
      if(album.greeting!==editing.greeting){
        $("warning").textContent="正在保存祝福…";
        const response=await AlbumApi.updateGreeting(editing.greeting);
        if(!response||typeof response.greeting!=="string")throw new Error("祝福保存返回数据不完整。");
        album.greeting=response.greeting;
      }
      album.photos=editing.photos.map(photo=>{
        const {isNew,...serverView}=photo;return serverView;
      });
      album.greeting=editing.greeting;
      saving=false;setSavingUi(false);
      render();settings.close();change("tree");$("warning").textContent="";
      notify("已保存到云端",2100);
    }catch(error){
      saving=false;setSavingUi(false);
      if(error&&error.status===401)isAdmin=false;
      const message=errorText(error);
      editor();
      $("warning").textContent=error&&error.status===401?"管理员登录已过期，请关闭本窗口后重新登录。":message;
      render();
      notify($("warning").textContent,4900);
    }
  }
  $("save").onclick=saveAlbum;
  $("logout").onclick=async()=>{
    if(saving)return;
    $("logout").disabled=true;
    try{
      await AlbumApi.logout();
      isAdmin=false;$("logout").disabled=false;settings.close();notify("已退出管理员登录",2100);
    }catch(error){
      $("logout").disabled=false;
      $("warning").textContent=errorText(error);
      notify(errorText(error),4900);
    }
  };
  function highlight(i){
    if(i===active)return;
    nodes[active]?.classList.remove("focus");active=i;nodes[i]?.classList.add("focus");
  }
  function handle({gesture:g,x,y,error}){
    if(!cam)return;
    if(error){disable();notify(error);return}
    const label={none:"等待手势",open:"张开手掌",heart:"双手比心",move:"移动中",point:"食指指向",pinch:"捏合",fist:"握拳"};
    $("reading").textContent=label[g]||"等待手势";
    const prev=was;was=g;
    if(settings.open||adminDlg.open||$("helpDlg").open){pointer.hidden=true;return}
    const X=Math.max(0,Math.min(1,(x-.5)*1.36+.5))*innerWidth,Y=Math.max(0,Math.min(1,(y-.5)*1.38+.5))*innerHeight;
    pointer.hidden=!["point","pinch","move"].includes(g)||viewer.open||mode==="wish";
    pointer.style.transform="translate("+(X-14)+"px,"+(Y-14)+"px)";
    if(g==="point"&&!viewer.open&&mode==="tree"){
      if(turnX!=null)Forest.turn((x-turnX)*4.7);
      turnX=x;
    }else turnX=null;
    if(g==="pinch"&&prev!==g&&performance.now()-lastPinch>480){
      lastPinch=performance.now();
      if(viewer.open)viewer.close();
      else if(active>=0)show(active);
    }
    if(g==="heart"&&prev!==g)change("wish");
    if(g==="fist"&&prev!==g)change("tree");
    if(g==="open"&&prev!==g&&!viewer.open)change("album");
    let candidate=-1,best=Infinity;
    if(!pointer.hidden&&!viewer.open)nodes.forEach((item,i)=>{
      const b=item.getBoundingClientRect(),d=Math.hypot(b.x+b.width/2-X,b.y+b.height/2-Y);
      if(d<best&&getComputedStyle(item).visibility==="visible"&&(mode==="album"||d<Math.max(95,b.width*1.45))){candidate=i;best=d}
    });
    highlight(candidate);
  }
  const camera=$("camera");
  function disable(){
    cam=false;cameraSeq++;turnX=null;was="";highlight(-1);
    HandsInput.stop();$("tracking").hidden=true;pointer.hidden=true;camera.setAttribute("aria-pressed","false");
    camera.querySelector("span").textContent="开启手势";camera.setAttribute("aria-label","开启手势");hintText();
  }
  camera.setAttribute("aria-label","开启手势");
  camera.onclick=async()=>{
    if(cam){disable();return}
    const seq=++cameraSeq;cam=true;$("tracking").hidden=false;$("reading").textContent="正在准备…";
    camera.setAttribute("aria-pressed","true");camera.querySelector("span").textContent="关闭手势";camera.setAttribute("aria-label","关闭手势");
    hintText();
    try{await HandsInput.start($("live"),handle);if(seq===cameraSeq)notify("张开手掌试试，握拳可以收回星尘。",3000)}
    catch(e){if(seq===cameraSeq){disable();notify(e.message,4900)}}
  };
  window.addEventListener("pagehide",()=>{disable();silence()});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&cam)disable()});
  render();hintText();
  loadAlbum();
})();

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
  let album={photos:[],greeting:DEFAULT_GREETING,total:0},editing=null,images=[],nodes=[],current=0,mode="tree",pick=0;
  let isAdmin=false,albumLoading=false,albumError=null,saving=false,loginBusy=false;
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

  function change(v){
    if(viewer.open)viewer.close();
    if(v===mode)return;
    mode=v;document.body.dataset.view=v;Forest.mode(v);
    $("spread").querySelector("span").textContent=v==="tree"?"散开星尘":"聚成圣诞树";
    icon($("spread"),v==="tree"?"spark":"tree");
    $("memories").inert=v==="wish";updatePages();
    hintText();
  }
  $("spread").onclick=()=>change(mode==="tree"?"album":"tree");
  $("wish").onclick=()=>change("wish");
  $("guide").onclick=()=>$("helpDlg").showModal();
  function render(){
    active=-1;
    images=album.photos.length?album.photos:demo;
    $("message").textContent=album.greeting||DEFAULT_GREETING;
    nodes=images.map((item,i)=>{
      const b=document.createElement("button"),pr=document.createElement("span"),img=new Image();
      img.loading="lazy";img.decoding="async";img.src=item.thumb||item.src;img.alt="";img.draggable=false;
      pr.className="print";pr.style.setProperty("--tilt",((i%2?1:-1)*(4+(i*7+5)%6))+"deg");
      pr.append(img);b.append(pr);b.setAttribute("aria-label","打开照片 "+(i+1)+" "+item.caption);
      b.addEventListener("click",()=>show(i));return b;
    });
    $("memories").replaceChildren(...nodes);Forest.hang(nodes);
  }
  async function show(i){
    if(albumLoading)return;
    if(album.total>step&&(i<0||i>=images.length)){
      const target=i<0?(offset?offset-step:Math.floor((album.total-1)/step)*step):(album.nextCursor??0);
      const wasOpen=viewer.open;
      if(!await loadAlbum(target)||(wasOpen&&!viewer.open))return;
      i=i<0?images.length-1:0;
    }
    current=(i+images.length)%images.length;
    const entry=images[current];
    $("large").src=entry.src;$("large").alt=entry.caption||"我的照片";
    $("memoryLine").textContent=entry.caption;
    $("index").textContent=(offset+current+1)+" / "+(album.total||images.length);
    $("previous").hidden=$("next").hidden=(album.total||images.length)<2;
    if(!viewer.open)viewer.showModal();
  }
  $("large").onerror=()=>{
    if(viewer.open)$("memoryLine").textContent="这张照片暂时无法查看，请返回相册重试。";
  };
  viewer.addEventListener("close",()=>$("large").removeAttribute("src"));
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
  const step=Forest.pageSize;
  let offset=0, authMode="login", section="photos", editOffset=0, refreshNeeded=false;
  const action=$("customize");
  function updatePages(){
    const multi=album.total>step && mode!=="wish";
    $("pager").hidden=!multi;
    hint.hidden=multi;
    $("pageInfo").textContent=(1+Math.floor(offset/step))+" / "+Math.ceil(album.total/step)+" 页 · "+album.total+" 张";
    $("pageBack").disabled=albumLoading||!offset;
    $("pageNext").disabled=albumLoading||album.nextCursor==null;
    $("accountLabel").textContent=albumError?"重试加载":isAdmin?"管理相册":album.user?"我的照片":"登录 / 注册";
    action.disabled=albumLoading;
  }
  async function loadAlbum(start=0){
    if(albumLoading)return false;
    albumLoading=true;albumError=null;hintText();updatePages();
    try{
      let data=await AlbumApi.getAlbum(start,step);
      if(!data.photos.length&&start){
        start=Math.max(0,Math.floor((data.total-1)/step)*step);
        data=await AlbumApi.getAlbum(start,step);
      }
      if(!Number.isInteger(data.globalLimit)||data.photos.length>step)throw Error("相册接口版本不匹配。");
      album=data;offset=start;isAdmin=data.isAdmin;
      render();return true;
    }catch(error){
      albumError=error;notify(errorText(error),4900);return false;
    }finally{
      albumLoading=false;hintText();updatePages();
    }
  }
  $("pageBack").onclick=()=>loadAlbum(offset-step);
  $("pageNext").onclick=()=>loadAlbum(album.nextCursor);

  function switchAuth(value){
    authMode=value;
    const admin=value==="admin",register=value==="register";
    $("adminTitle").textContent=admin?"管理员登录":register?"加入星光相册":"欢迎回来";
    $("adminNote").textContent=admin?"输入站点管理口令。":register?"每个邀请码只能使用一次。注册成功后自动登录。":"登录后，可以上传和管理自己的照片。";
    for(const b of $("authTabs").children)b.setAttribute("aria-pressed",b.dataset.mode===value);
    $("usernameBox").hidden=admin;$("username").disabled=admin;$("username").required=!admin;
    $("inviteBox").hidden=!register;$("inviteCode").disabled=!register;$("inviteCode").required=register;
    $("passwordLabel").textContent=admin?"管理员口令":"密码";
    const password=$("adminPassword");
    password.value="";password.maxLength=admin?1024:128;password.minLength=admin?1:8;
    password.placeholder=admin?"输入管理员口令":"至少 8 个字符";
    password.autocomplete=register?"new-password":"current-password";
    $("adminLogin").textContent=register?"注册并登录":"登录";$("adminWarning").textContent="";
  }
  for(const button of $("authTabs").children)button.onclick=()=>switchAuth(button.dataset.mode);
  adminDlg.addEventListener("close",()=>$("adminForm").reset());
  action.onclick=async()=>{
    if(albumLoading||saving)return;
    if(albumError){await loadAlbum(offset);return;}
    if(!isAdmin&&!album.user){switchAuth("login");adminDlg.showModal();return;}
    await openSettings();
  };
  $("adminForm").onsubmit=async e=>{
    e.preventDefault();if(loginBusy)return;
    const password=$("adminPassword").value;
    loginBusy=true;
    for(const b of adminDlg.querySelectorAll("button"))b.disabled=true;
    $("adminWarning").textContent="正在登录…";
    try{
      if(authMode==="admin")await AlbumApi.login(password);
      else await AlbumApi.authenticate(authMode==="register",{
        username:$("username").value,password,inviteCode:authMode==="register"?$("inviteCode").value:undefined
      });
      adminDlg.close();
      if(await loadAlbum(offset))await openSettings();
    }catch(error){$("adminWarning").textContent=errorText(error);}
    finally{
      loginBusy=false;
      for(const b of adminDlg.querySelectorAll("button"))b.disabled=false;
    }
  };

  function discardDraft(){
    for(const p of editing?.photos||[])if(p.preview)URL.revokeObjectURL(p.preview);
    editing=null;
    $("strip").replaceChildren();
  }
  settings.addEventListener("close",()=>{
    discardDraft();$("records").replaceChildren();
    if(refreshNeeded){refreshNeeded=false;loadAlbum(offset);}
  });
  function dirty(){
    return editing&&(editing.photos.length!==editing.original.length||
      editing.photos.some((p,i)=>p.isNew||p.caption!==editing.original[i]?.caption)||
      (isAdmin&&$("greeting").value!==editing.greeting));
  }
  async function busy(task){
    if(saving)return;
    saving=true;settings.inert=true;$("warning").textContent="正在处理…";
    try{
      await task();$("warning").textContent="";
    }catch(error){
      if(error.status===401||error.code==="BANNED"||error.code==="FORBIDDEN"){
        refreshNeeded=true;settings.close();notify("会话已失效，请重新登录。");
      }else $("warning").textContent=errorText(error);
    }finally{saving=false;settings.inert=false;}
  }
  async function openSettings(){
    if(!isAdmin&&!album.user)return;
    $("editTitle").textContent=isAdmin?"相册管理":album.user.username+" 的照片";
    $("adminTabs").hidden=!isAdmin;
    $("greetingBox").hidden=!isAdmin;
    $("editContent").hidden=$("manageContent").hidden=$("managePager").hidden=true;
    settings.showModal();
    await busy(()=>panel("photos",0));
  }
  async function panel(kind,start){
    const photos=kind==="photos",invites=kind==="invites";
    const result=photos?await AlbumApi.getAlbum(start,step,isAdmin?"all":"mine"):await AlbumApi.list(kind,start,step);
    if(photos&&(result.isAdmin!==isAdmin||result.user?.id!==album.user?.id)){
      refreshNeeded=true;settings.close();notify("登录身份已变化，正在刷新相册。");return;
    }
    if(start&&!(result.photos||result.items).length)return panel(kind,0);
    discardDraft();section=kind;editOffset=start;pick=0;
    for(const b of $("adminTabs").children)b.setAttribute("aria-pressed",b.dataset.section===kind);
    $("editContent").hidden=!photos;$("manageContent").hidden=photos;
    $("managePager").hidden=!start&&result.nextCursor==null;
    $("manageBack").disabled=!start;$("manageNext").disabled=result.nextCursor==null;
    $("managePage").textContent="第 "+(1+start/step)+" 页";
    settings.scrollTop=0;
    if(photos){
      editing={...result,original:result.photos,photos:result.photos.map(p=>({...p})),pendingCaption:""};
      $("greeting").value=result.greeting;editor();return;
    }
    $("generate").hidden=!invites;
    $("manageHint").textContent=invites?"仅有效的邀请码可复制，每个码限注册一次。":"封禁会使该用户退出登录。已公开的照片可在照片页单独隐藏。";
    const list=$("records");list.replaceChildren();
    if(!result.items.length)list.textContent=invites?"还没有邀请码":"还没有注册用户";
    for(const item of result.items){
      const row=document.createElement("div"),label=document.createElement("span");
      row.className="line";row.append(label);list.append(row);
      label.textContent=invites?(item.code||item.id.slice(0,8)+" · "+(item.used?"已使用":"已停用")):item.username;
      if(invites&&!item.code)continue;
      const control=document.createElement("button");
      control.textContent=invites?"停用":item.banned?"解封":"封禁";
      if(invites){
        const copy=document.createElement("button");copy.textContent="复制";
        copy.onclick=async()=>{
          try{await navigator.clipboard.writeText(item.code);copy.textContent="已复制";}
          catch{$("warning").textContent="请选中邀请码手动复制。";}
        };
        row.append(copy);
      }
      control.onclick=()=>busy(async()=>{
        if(!confirm("确定"+control.textContent+" "+label.textContent+"？"))return;
        await AlbumApi.moderate(kind,item.id,invites?{disabled:true}:{banned:!item.banned});
        await panel(kind,start);
      });
      row.append(control);
    }
  }
  function navigate(kind,start){
    if(dirty()&&!confirm("切换后将丢弃未保存的修改，继续吗？"))return;
    return busy(()=>panel(kind,start));
  }
  for(const b of $("adminTabs").children)b.onclick=()=>navigate(b.dataset.section,0);
  $("manageBack").onclick=()=>navigate(section,editOffset-step);
  $("manageNext").onclick=()=>navigate(section,editOffset+step);
  $("generate").onclick=()=>busy(async()=>{
    await AlbumApi.invite();await panel("invites",0);
  });

  function available(){
    const delta=editing.photos.length-editing.original.length;
    const personal=isAdmin?Infinity:editing.userLimit-editing.userUsed-delta;
    return Math.max(0,Math.min(editing.globalLimit-editing.globalUsed-delta,personal,step-editing.photos.filter(p=>p.isNew).length));
  }
  function editor(){
    const entries=editing.photos;
    pick=Math.max(0,Math.min(pick,entries.length-1));
    const photo=entries[pick];
    $("strip").replaceChildren(...entries.map((p,i)=>{
      const b=document.createElement("button"),img=new Image();
      img.alt="";img.loading="lazy";img.src=p.preview||p.thumb;
      b.setAttribute("aria-label","选择照片 "+(i+1)+(p.hidden?" 已隐藏":""));
      b.setAttribute("aria-pressed",String(i===pick));
      if(p.hidden)b.className="concealed";
      b.onclick=()=>{pick=i;editor();};b.append(img);return b;
    }));
    const delta=entries.length-editing.original.length;
    $("sectionTitle").textContent=isAdmin?"全部照片":"我的照片";
    $("count").textContent=(isAdmin?"":"个人 "+(editing.userUsed+delta)+" / "+editing.userLimit+" · ")+
      "全站 "+(editing.globalUsed+delta)+" / "+editing.globalLimit;
    $("remove").disabled=!photo;
    $("upload").disabled=available()===0;
    $("upload").textContent=available()?"添加照片":"已达上限";
    $("visibility").hidden=!photo||photo.isNew;
    const owner=isAdmin&&photo?.ownerName?photo.ownerName+" · ":"";
    $("photoStatus").textContent=owner+(photo?.hidden?"已隐藏，仅本人和管理员可见":"已公开");
    $("hidePhoto").hidden=!isAdmin;$("hidePhoto").textContent=photo?.hidden?"恢复公开":"隐藏照片";
    caption.value=photo?photo.caption:editing.pendingCaption;
    caption.placeholder=photo?"记下那一天":"先写一句话，添加照片后会自动填入";
    $("save").disabled=!isAdmin&&!entries.length&&!editing.original.length;
  }
  $("hidePhoto").onclick=()=>busy(async()=>{
    const p=editing.photos[pick];
    await AlbumApi.moderate("photos",p.id,{hidden:!p.hidden});
    p.hidden=!p.hidden;refreshNeeded=true;editor();
  });
  caption.oninput=()=>{
    if(editing.photos[pick])editing.photos[pick].caption=caption.value;
    else editing.pendingCaption=caption.value;
  };
  $("remove").onclick=()=>{
    const [p]=editing.photos.splice(pick,1);
    if(p.preview)URL.revokeObjectURL(p.preview);
    $("warning").textContent=p.isNew?"":"保存后将永久删除移除的照片。";editor();
  };
  $("upload").onclick=()=>file.click();
  async function compress(f){
    if(!f.type.startsWith("image/")||f.type==="image/svg+xml")throw Error();
    const url=URL.createObjectURL(f);
    try{
      const pic=new Image();pic.src=url;await pic.decode();
      const encode=(edge,quality)=>new Promise((resolve,reject)=>{
        const canvas=document.createElement("canvas"),factor=Math.min(1,edge/Math.max(pic.naturalWidth,pic.naturalHeight));
        canvas.width=Math.max(1,Math.round(pic.naturalWidth*factor));
        canvas.height=Math.max(1,Math.round(pic.naturalHeight*factor));
        const c=canvas.getContext("2d");c.fillStyle="#fff7e7";c.fillRect(0,0,canvas.width,canvas.height);
        c.drawImage(pic,0,0,canvas.width,canvas.height);
        canvas.toBlob(blob=>blob?resolve(blob):reject(Error()),"image/jpeg",quality);
      });
      const blob=await encode(1440,.87),thumbnail=await encode(384,.76);
      return {blob,thumbnail,preview:URL.createObjectURL(thumbnail)};
    }finally{URL.revokeObjectURL(url);}
  }
  file.onchange=()=>busy(async()=>{
    const files=Array.from(file.files),space=available();file.value="";
    let failed=0;
    $("warning").textContent="正在整理照片…";
    for(const f of files.slice(0,space)){
      try{
        const media=await compress(f);
        editing.photos.push({id:newId(),...media,caption:editing.pendingCaption,isNew:true});
        editing.pendingCaption="";pick=editing.photos.length-1;
      }catch{failed++;}
    }
    editor();
    if(failed)throw Error("部分照片无法读取，请选用 JPG 或 PNG。");
    if(files.length>space)throw Error("受剩余配额或批次限制，本次已添加前 "+space+" 张。");
  });
  $("save").onclick=()=>busy(async()=>{
    const removed=editing.original.filter(p=>!editing.photos.some(q=>q.id===p.id));
    if(removed.length&&!confirm("将永久删除 "+removed.length+" 张照片。确定保存吗？"))return;
    refreshNeeded=true;
    try{
      for(const p of removed){
        await AlbumApi.deletePhoto(p.id);
        editing.original=editing.original.filter(q=>q.id!==p.id);
        editing.globalUsed--;if(!isAdmin)editing.userUsed--;
      }
      for(const p of editing.photos){
        if(p.isNew){
          const {photo}=await AlbumApi.uploadPhoto({...p,onProgress:f=>{
            $("warning").textContent="正在上传… "+Math.round(f*100)+"%";
          }});
          editing.original.push(photo);p.isNew=false;p.thumb=photo.thumb;p.ownerName="管理员";
          editing.globalUsed++;if(!isAdmin)editing.userUsed++;
        }
        const original=editing.original.find(q=>q.id===p.id);
        if(original.caption!==p.caption){
          await AlbumApi.updatePhoto(p.id,p.caption);
          original.caption=p.caption;
        }
      }
      if(isAdmin&&editing.greeting!==$("greeting").value){
        await AlbumApi.updateGreeting($("greeting").value);
      }
      offset=0;settings.close();change("tree");notify("已保存到云端",2100);
    }catch(error){editor();throw error;}
  });
  $("logout").onclick=()=>busy(async()=>{
    if(isAdmin)await AlbumApi.logout();else await AlbumApi.logoutUser();
    isAdmin=false;album.user=null;refreshNeeded=true;settings.close();notify("已退出登录",2100);
  });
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

// Optional browser smoke test. All requests are intercepted locally, including /api.
// node tests/browser-smoke.mjs [path-to-playwright-core/index.mjs] [chrome-executable] [screenshot-directory]
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { makeHandler } from "./fake-album.mjs";

const {chromium}=await import(process.argv[2]?pathToFileURL(process.argv[2]):"playwright-core");
const browser=await chromium.launch({executablePath:process.argv[3],headless:true,env:{},
  args:["--disable-background-networking","--disable-sync","--disable-component-update"]});
try {
  const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:"reduce",serviceWorkers:"block"});
  const {db,blob,handler}=makeHandler();
  const env={ALBUM_ADMIN_PASSWORD:randomUUID(),ALBUM_SESSION_SECRET:randomUUID()};
  const origin="https://example.test";
  const errors=[],requests=[];
  page.setDefaultTimeout(7000);
  page.on("dialog",d=>d.accept());
  page.on("pageerror",e=>{errors.push(e.message);console.log(e.message);});
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
  await page.route("**/*",async route=>{
    const r=route.request(),url=new URL(r.url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname.startsWith("/api/")){
      requests.push(url);
      const request=new Request(url,{method:r.method(),headers:await r.allHeaders(),body:r.postDataBuffer()});
      const response=await handler({request,env});
      const body=Buffer.from(await response.arrayBuffer());
      if(!response.ok)console.log(url.pathname,response.status,body.toString().slice(0,100));
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    }
    const file=url.pathname==="/"?"index.html":url.pathname.slice(1);
    if(!/^[\w.-]+$/.test(file))return route.abort();
    const type={js:"text/javascript",html:"text/html",css:"text/css",ttf:"font/ttf",mp3:"audio/mpeg"}[file.split(".").pop()];
    return route.fulfill({body:await readFile(new URL("../dist/"+file,import.meta.url)),contentType:type});
  });
  const click=s=>page.locator(s).click();
  const fill=(s,t)=>page.locator(s).fill(t);
  const wait=s=>page.locator(s).waitFor();
  const shot=async name=>{if(process.argv[4])await page.screenshot({path:process.argv[4]+"/"+name+".png"});};
  const admin=async()=>{
    await click("#customize");await click('[data-mode="admin"]');
    await fill("#adminPassword",env.ALBUM_ADMIN_PASSWORD);await click("#adminLogin");await wait("#editContent");
  };
  const logout=async()=>{await click("#logout");await page.getByText("登录 / 注册",{exact:true}).waitFor();};
  await page.goto(origin);
  await wait("#customize:enabled");
  const jpeg=Buffer.from(await page.locator("#memories img").first().evaluate(el=>el.src.split(",")[1]),"base64");
  await admin();
  await click('[data-section="invites"]');await click("#generate");await wait("#records span");
  const code=await page.locator("#records span").textContent();
  await logout();
  await page.setViewportSize({width:390,height:844});
  await click("#customize");await click('[data-mode="register"]');await shot("register");
  await fill("#inviteCode",code);await fill("#username","snow");await fill("#adminPassword",randomUUID());
  await click("#adminLogin");await wait("#editContent");
  await fill("#caption","雪夜");
  await page.setInputFiles("#file",{name:"snow.jpg",mimeType:"image/jpeg",buffer:jpeg});
  await wait("#strip img");assert.equal(await page.locator("#upload").isDisabled(),true);
  await click("#save");await wait('#memories button[aria-label*="雪夜"]');
  assert.equal(db.tables.album_photos.length,1);
  assert.equal(blob.objects.size,2);
  assert.equal(await page.evaluate(()=>document.cookie),"");
  await click("#customize");await wait("#strip img");await shot("mine");await logout();
  await admin();await click("#hidePhoto");await wait('#hidePhoto:text("恢复公开")');
  assert.equal(db.tables.album_photos[0].hidden,true);
  assert.match(await page.locator("#photoStatus").textContent(),/snow/);
  await click("#hidePhoto");await wait('#hidePhoto:text("隐藏照片")');
  await click('[data-section="users"]');await click("#records button");await wait('#records button:text("解封")');
  await logout();
  console.log("Browser: invite, registration, JPEG upload, hide, restore, ban passed");
  const source=db.tables.album_photos[0];
  for(let i=1;i<300;i++) db.tables.album_photos.push({...source,id:randomUUID(),caption:"回忆 "+i});
  requests.length=0;
  await page.reload();await wait("#pager");await page.waitForTimeout(1300);
  assert.equal(await page.locator("#memories img").count(),12);
  assert.equal(requests.filter(u=>u.pathname.endsWith("/image")&&!u.search).length,0);
  await shot("tree-mobile");
  await page.setViewportSize({width:320,height:568});await page.waitForTimeout(550);
  await shot("tree-compact");
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(350);
  await click("#pageNext");await wait('#pageInfo:text("2 / 25")');await click("#spread");
  await page.waitForTimeout(1000);await shot("album-mobile");
  await page.locator("#memories button").last().click();await click("#next");await wait('#index:text("25 / 300")');
  await click("#viewer [data-close]");await click("#spread");
  await page.setViewportSize({width:1280,height:800});await page.waitForTimeout(1000);await shot("tree");
  for(let i=4;i<=25;i++){
    await click("#pageNext");await wait('#pageInfo:text("'+i+' / 25")');
    assert.equal(await page.locator("#memories img").count(),12);
  }
  assert.equal(await page.locator("#pageNext").isDisabled(),true);
  assert.ok(requests.filter(u=>u.pathname==="/api/photos").every(u=>u.searchParams.get("limit")==="12"));
  await page.setViewportSize({width:667,height:375});await click("#spread");
  await page.waitForTimeout(700);await shot("landscape");
  await click("#wish");await wait('body[data-view="wish"]');
  assert.deepEqual(errors,[]);
  console.log("Browser: 25 pages, 12 cards, thumbnail-first loading, cross-page viewer and wish passed");
} finally {await browser.close();}

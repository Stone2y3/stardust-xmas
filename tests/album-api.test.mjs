import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GREETING,
  buildSessionCookie,
  createHandler,
  createSessionToken
} from "../cloud-functions/api/[[default]].js";

const SECRET = "0123456789abcdef0123456789abcdef";
const ENV = { ALBUM_SESSION_SECRET: SECRET };
import { makeHandler } from "./fake-album.mjs";
const JP = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const COOKIE = buildSessionCookie(createSessionToken(SECRET), false).split(";")[0];

function contextFor(url, init = {}, env = ENV) {
  return {
    request: new Request(url, init),
    env,
    uuid: "test-request-id",
    clientIp: "203.0.113.10"
  };
}

function adminHeaders(extra = {}) {
  return { cookie: COOKIE, origin: "https://example.com", ...extra };
}

async function upload(handler, { id, cookie = COOKIE, caption = "", bytes = JP, type = "image/jpeg" } = {}) {
  const form = new FormData();
  if (id !== undefined) form.append("id", id);
  form.append("caption", caption);
  form.append("thumbnail", new Blob([JP], { type: "image/jpeg" }), "thumb.jpg");
  form.append("photo", new Blob([bytes], { type }), "photo.jpg");
  return handler(
    contextFor("https://example.com/api/photos", {
      method: "POST",
      headers: adminHeaders({ cookie }),
      body: form
    })
  );
}

test("cloud photo API lifecycle with an in-memory database and blob store", async () => {
  const { handler, db, blob } = makeHandler();
  const id = "00000000-0000-4000-8000-000000000001";

  let response = await handler(
    contextFor("https://example.com/api/photos", { headers: adminHeaders() })
  );
  assert.equal(response.status, 200);
  let body = await response.json();
  assert.deepEqual(body.photos, []);
  assert.equal(body.greeting, DEFAULT_GREETING);
  assert.equal(body.globalLimit, 300);
  assert.equal(body.isAdmin, true);

  response = await upload(handler, { id, caption: "圣诞快乐" });
  assert.equal(response.status, 201);
  body = await response.json();
  assert.equal(body.photo.id, id);
  assert.equal(body.photo.caption, "圣诞快乐");
  assert.equal(body.photo.src, `/api/photos/${id}/image`);
  assert.equal(db.tables.album_photos.length, 1);
  assert.equal(blob.objects.size, 2);
  const storedKey = db.tables.album_photos[0].object_key;
  assert.match(storedKey, /^photos\/[0-9a-f-]+\.jpg$/);

  response = await upload(handler, { id, caption: "不应该覆盖" });
  assert.equal(response.status, 200);
  body = await response.json();
  assert.equal(body.duplicate, true);
  assert.equal(body.photo.caption, "圣诞快乐");
  assert.equal(db.tables.album_photos.length, 1);
  assert.equal(blob.objects.size, 2);

  response = await handler(
    contextFor("https://example.com/api/photos", { headers: adminHeaders() })
  );
  body = await response.json();
  assert.equal(body.photos.length, 1);
  assert.equal(body.photos[0].src, `/api/photos/${id}/image`);

  response = await handler(
    contextFor(`https://example.com/api/photos/${id}/image`, {}, ENV)
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), JP);

  response = await handler(
    contextFor(`https://example.com/api/photos/${id}`, {
      method: "PUT",
      headers: adminHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ caption: "新的照片文字" })
    })
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).photo.caption, "新的照片文字");

  response = await handler(
    contextFor("https://example.com/api/settings", {
      method: "PUT",
      headers: adminHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ greeting: "新的祝福\n第二行" })
    })
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).greeting, "新的祝福\n第二行");

  response = await handler(
    contextFor("https://example.com/api/photos", { headers: adminHeaders() })
  );
  body = await response.json();
  assert.equal(body.greeting, "新的祝福\n第二行");
  assert.equal(body.photos[0].caption, "新的照片文字");

  response = await handler(
    contextFor(`https://example.com/api/photos/${id}`, {
      method: "DELETE",
      headers: adminHeaders()
    })
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(db.tables.album_photos.length, 0);
  assert.equal(blob.objects.size, 0);

  response = await handler(
    contextFor(`https://example.com/api/photos/${id}/image`, {}, ENV)
  );
  assert.equal(response.status, 404);
});

test("cloud photo API rejects invalid files and enforces the photo limit", async () => {
  const { handler, db, blob } = makeHandler();

  let response = await upload(handler, {
    id: "00000000-0000-4000-8000-000000000010",
    type: "text/plain"
  });
  assert.equal(response.status, 415);
  assert.equal(db.tables.album_photos.length, 0);
  assert.equal(blob.objects.size, 0);

  response = await upload(handler, {
    id: "00000000-0000-4000-8000-000000000011",
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47])
  });
  assert.equal(response.status, 415);
  assert.equal(db.tables.album_photos.length, 0);
  assert.equal(blob.objects.size, 0);

  for (let i = 0; i < db.tables.album_settings[0].global_limit; i += 1) {
    db.tables.album_photos.push({
      id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      object_key: `photos/existing-${i}.jpg`,
      caption: "",
      content_type: "image/jpeg",
      size_bytes: 8,
      created_at: new Date().toISOString()
    });
  }

  response = await upload(handler, {
    id: "00000000-0000-4000-8000-000000000999",
    caption: "超出全局配额"
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "PHOTO_LIMIT");
  assert.equal(db.tables.album_photos.length, db.tables.album_settings[0].global_limit);
  assert.equal(blob.objects.size, 0);
});

test("cloud photo API requires a session for writes", async () => {
  const { handler } = makeHandler();
  const id = "00000000-0000-4000-8000-000000000020";

  const form = new FormData();
  form.append("photo", new Blob([JP], { type: "image/jpeg" }), "photo.jpg");
  let response = await handler(
    contextFor("https://example.com/api/photos", {
      method: "POST",
      headers: { origin: "https://example.com" },
      body: form
    })
  );
  assert.equal(response.status, 401);

  response = await handler(
    contextFor(`https://example.com/api/photos/${id}`, {
      method: "PUT",
      headers: { origin: "https://example.com", "content-type": "application/json" },
      body: JSON.stringify({ caption: "x" })
    })
  );
  assert.equal(response.status, 401);

  response = await handler(
    contextFor(`https://example.com/api/photos/${id}`, {
      method: "DELETE",
      headers: { origin: "https://example.com" }
    })
  );
  assert.equal(response.status, 401);
});

function api(handler, path, cookie = "", body, method = body ? "POST" : "GET") {
  return handler(contextFor("https://example.com/api/" + path, {
    method, headers: adminHeaders({ cookie, "content-type": "application/json" }),
    body: JSON.stringify(body)
  }));
}
async function invite(handler) {
  const response = await api(handler, "admin/invites", COOKIE, {});
  assert.equal(response.status, 201);
  return response.json();
}
const register = (handler, inviteCode, username) => api(handler, "auth/register", "",
  { inviteCode, username, password: "test-password" });
async function member(handler, name) {
  const res = await register(handler, (await invite(handler)).code, name);
  assert.equal(res.status, 201);
  const cookie = res.headers.get("set-cookie");
  assert.match(cookie, /^stardust_user=.*HttpOnly.*Secure/);
  const { user } = await res.json();
  assert.deepEqual(Object.keys(user).sort(), ["id","username"]);
  return { cookie: cookie.split(";")[0], ...user };
}

test("one invitation, one registration even with simultaneous requests", async () => {
  const { handler, db } = makeHandler();
  const { code } = await invite(handler);
  const results = await Promise.all(["alpha","beta"].map(name => register(handler, code, name)));
  assert.deepEqual(results.map(r => r.status).sort(), [201,409]);
  assert.equal(db.tables.album_users.length, 1);
  assert.equal(db.tables.album_users[0].id, db.tables.album_invites[0].used_by);
  const list = await (await api(handler, "admin/invites", COOKIE)).json();
  assert.equal(list.items[0].used, true);
  assert.equal(list.items[0].code, null);
});

test("disabled codes fail, duplicate names do not spend codes, password salts differ", async () => {
  const { handler, db } = makeHandler();
  const { id, code } = await invite(handler);
  assert.equal((await (await api(handler, "admin/invites", COOKIE)).json()).items[0].code, code);
  assert.equal((await api(handler, "admin/invites/"+id, COOKIE, { disabled: true }, "PUT")).status, 200);
  assert.equal((await register(handler, code, "alice")).status, 409);
  await member(handler, "Alice");
  const next = await invite(handler);
  assert.equal((await register(handler, next.code, "ＡＬＩＣＥ")).status, 409);
  assert.equal((await register(handler, next.code, "bob")).status, 201);
  const hashes = db.tables.album_users.map(u => u.password_hash);
  assert.notEqual(hashes[0], hashes[1]);
  assert.match(hashes[0], /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/);
});

test("user session, login, role separation, ban and logout", async () => {
  const { handler } = makeHandler();
  const { cookie, id } = await member(handler, "小雪");
  assert.equal((await api(handler,"admin/invites",cookie)).status,401);
  assert.equal((await api(handler,"admin/users",cookie)).status,401);
  assert.equal((await api(handler,"settings",cookie,{ greeting:"test" },"PUT")).status,401);
  assert.equal((await api(handler,"admin/invites",cookie.replace("stardust_user","stardust_admin"))).status,401);
  const login = password => api(handler,"auth/login","",{ username:"小雪",password });
  assert.equal((await login("bad-password")).status,401);
  const signed = (await login("test-password")).headers.get("set-cookie").split(";")[0];
  assert.equal((await (await api(handler,"auth/me",signed)).json()).user.id,id);
  assert.match((await api(handler,"auth/logout",signed,{})).headers.get("set-cookie"),/^stardust_user=.*Max-Age=0/);
  assert.equal((await api(handler,"admin/users/"+id,COOKIE,{ banned:true },"PUT")).status,200);
  assert.equal((await upload(handler,{cookie})).status,403);
  assert.equal((await login("test-password")).status,403);
  await api(handler,"admin/users/"+id,COOKIE,{ banned:false },"PUT");
  assert.equal((await upload(handler,{cookie})).status,401);
  assert.equal((await login("test-password")).status,200);
});

test("ownership, personal quota race, thumbnails, visibility, restore and delete", async () => {
  const { handler, blob, db } = makeHandler();
  const { cookie } = await member(handler, "one");
  const other = (await member(handler, "two")).cookie;
  const results = await Promise.all([upload(handler,{cookie}),upload(handler,{cookie})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  assert.equal(blob.objects.size,2);
  const { photo: { id } } = await results.find(r=>r.status===201).json();
  const path = "photos/"+id;
  assert.equal((await upload(handler,{cookie,id})).status,200);
  assert.equal((await upload(handler,{cookie:other,id})).status,403);
  assert.equal((await api(handler,path,other,{caption:"no"},"PUT")).status,404);
  assert.equal((await api(handler,path,other,undefined,"DELETE")).status,403);
  assert.equal((await api(handler,path,cookie,{caption:"yes"},"PUT")).status,200);
  assert.equal((await api(handler,"photos?scope=all",cookie)).status,403);
  const managed=await (await api(handler,"photos?scope=all",COOKIE)).json();
  assert.equal(managed.photos[0].ownerName,"one");
  const visible=await (await api(handler,"photos")).json();
  assert.equal(visible.photos[0].ownerName,undefined);
  assert.equal(visible.photos[0].ownerId,undefined);
  const toggle = (hidden, who=COOKIE) => api(handler,"admin/"+path,who,{hidden},"PUT");
  assert.equal((await toggle(true,other)).status,401);
  assert.equal((await toggle(true)).status,200);
  assert.equal((await (await api(handler,"photos")).json()).total,0);
  const mine = await (await api(handler,"photos?scope=mine",cookie)).json();
  assert.equal(mine.userUsed,1);
  assert.equal(mine.photos[0].hidden,true);
  assert.equal((await upload(handler,{cookie})).status,409);
  for (const suffix of ["/image","/image?size=thumb"]) {
    assert.equal((await api(handler,path+suffix,other)).status,404);
    assert.equal((await api(handler,path+suffix)).status,404);
    assert.equal((await api(handler,path+suffix,COOKIE)).status,200);
  }
  await toggle(false);
  assert.equal((await api(handler,path+"/image")).status,200);
  assert.equal((await api(handler,path,cookie,undefined,"DELETE")).status,200);
  assert.equal(blob.objects.size,0);
  db.tables.album_settings[0].user_limit = 2;
  assert.equal((await upload(handler,{cookie})).status,201);
  assert.equal((await upload(handler,{cookie})).status,201);
  assert.equal((await api(handler,"photos/"+db.tables.album_photos[0].id,COOKIE,undefined,"DELETE")).status,200);
});

test("300 photos traverse 25 bounded pages without duplicate rows", async () => {
  const { handler, db } = makeHandler();
  for (let i=0;i<300;i++) db.tables.album_photos.push({
    id:crypto.randomUUID(), created_at:"2026-12-18", hidden:false
  });
  const ids = new Set();
  let cursor=0;
  do {
    const page=await (await api(handler,"photos?limit=12&cursor="+cursor)).json();
    assert.equal(page.photos.length,12);
    assert.equal(page.total,300);
    page.photos.forEach(p=>ids.add(p.id));
    cursor=page.nextCursor;
  } while(cursor!==null);
  assert.equal(ids.size,300);
  assert.equal((await api(handler,"photos?limit=300")).status,400);
  assert.equal((await api(handler,"photos?cursor=-1")).status,400);
});

test("thumbnail write failure leaves no original and no quota usage", async () => {
  const { handler, blob, db } = makeHandler();
  const write = blob.set.bind(blob);
  blob.set = async (key, value) => {
    if (key.startsWith("thumbs/")) throw new Error("test storage failure");
    await write(key,value);
  };
  assert.equal((await upload(handler)).status,503);
  assert.equal(blob.objects.size,0);
  assert.equal(db.tables.album_photos.length,0);
});

test("concurrent uploads compete for the final global slot and clean up rejected files", async () => {
  const { handler, blob, db } = makeHandler();
  db.tables.album_settings[0].global_limit=1;
  const results=await Promise.all([upload(handler),upload(handler)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  assert.equal((await results.find(r=>r.status===409).json()).code,"PHOTO_LIMIT");
  assert.equal(blob.objects.size,2);
  assert.equal(db.tables.album_photos.length,1);
});

test("management lists are bounded and reject non-boolean changes", async () => {
  const {handler}=makeHandler();
  for(let i=0;i<13;i++) await invite(handler);
  const first=await (await api(handler,"admin/invites",COOKIE)).json();
  assert.equal(first.items.length,12);
  const last=await (await api(handler,"admin/invites?cursor="+first.nextCursor,COOKIE)).json();
  assert.equal(last.items.length,1);
  assert.equal(last.nextCursor,null);
  assert.equal((await api(handler,"admin/invites/"+last.items[0].id,COOKIE,{disabled:"true"},"PUT")).status,400);
});

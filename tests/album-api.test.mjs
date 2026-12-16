import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GREETING,
  LIMITS,
  buildSessionCookie,
  createHandler,
  createSessionToken
} from "../cloud-functions/api/[[default]].js";

const SECRET = "0123456789abcdef0123456789abcdef";
const ENV = { ALBUM_SESSION_SECRET: SECRET };
const quietLogger = () => {};
const JP = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const COOKIE = buildSessionCookie(createSessionToken(SECRET), false).split(";")[0];

function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

class FakeQuery {
  constructor(db, table) {
    this.db = db;
    this.table = table;
    this.action = "GET";
    this.payload = undefined;
    this.filters = [];
    this.limitValue = null;
    this.orders = [];
    this.want = "many";
    this.selected = false;
  }

  select(columns) {
    this.selected = columns || "*";
    return this;
  }

  insert(row) {
    this.action = "POST";
    this.payload = row;
    return this;
  }

  update(patch) {
    this.action = "PATCH";
    this.payload = patch;
    return this;
  }

  delete() {
    this.action = "DELETE";
    return this;
  }

  eq(column, value) {
    this.filters.push([column, value]);
    return this;
  }

  order(column, options = {}) {
    this.orders.push({ column, ascending: options.ascending !== false });
    return this;
  }

  limit(count) {
    this.limitValue = count;
    return this;
  }

  single() {
    this.want = "single";
    return this;
  }

  maybeSingle() {
    this.want = "maybeSingle";
    return this;
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }

  matches(row) {
    return this.filters.every(([column, value]) => row[column] === value);
  }

  pick(rows) {
    const data = rows.map(clone);
    if (this.want === "single") {
      if (data.length !== 1) {
        return {
          data: null,
          error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" }
        };
      }
      return { data: data[0], error: null };
    }
    if (this.want === "maybeSingle") {
      if (data.length > 1) {
        return {
          data: null,
          error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" }
        };
      }
      return { data: data[0] ?? null, error: null };
    }
    return { data, error: null };
  }

  async execute() {
    const table = this.db.tables[this.table];
    if (!table) {
      return { data: null, error: { code: "42P01", message: `relation ${this.table} does not exist` } };
    }

    if (this.action === "GET") {
      let rows = table.filter((row) => this.matches(row));
      for (const order of [...this.orders].reverse()) {
        rows = [...rows].sort((a, b) => {
          const left = a[order.column];
          const right = b[order.column];
          if (left === right) return 0;
          const result = left < right ? -1 : 1;
          return order.ascending ? result : -result;
        });
      }
      if (this.limitValue !== null) rows = rows.slice(0, this.limitValue);
      return this.pick(rows);
    }

    if (this.action === "POST") {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = [];
      for (const row of incoming) {
        const next = { ...row };
        if (this.table === "album_photos") {
          if (table.some((item) => item.id === next.id)) {
            return {
              data: null,
              error: { code: "23505", message: "duplicate key value violates unique constraint" }
            };
          }
          if (table.length >= LIMITS.PHOTO_LIMIT) {
            return { data: null, error: { code: "P0001", message: "album photo limit reached" } };
          }
          next.created_at = next.created_at || new Date().toISOString();
        }
        if (this.table === "album_settings") {
          if (table.some((item) => item.id === next.id)) {
            return {
              data: null,
              error: { code: "23505", message: "duplicate key value violates unique constraint" }
            };
          }
          next.updated_at = next.updated_at || new Date().toISOString();
        }
        table.push(next);
        inserted.push(next);
      }
      return this.pick(inserted);
    }

    if (this.action === "PATCH") {
      const updated = [];
      for (const row of table) {
        if (!this.matches(row)) continue;
        Object.assign(row, this.payload);
        if (this.table === "album_settings") row.updated_at = new Date().toISOString();
        updated.push(row);
      }
      return this.pick(updated);
    }

    if (this.action === "DELETE") {
      const removed = [];
      for (let i = table.length - 1; i >= 0; i -= 1) {
        if (this.matches(table[i])) removed.unshift(table.splice(i, 1)[0]);
      }
      return this.pick(removed);
    }

    return { data: null, error: { code: "INTERNAL", message: "unsupported query" } };
  }
}

class FakeDb {
  constructor() {
    this.tables = {
      album_photos: [],
      album_settings: [
        { id: 1, greeting: DEFAULT_GREETING, updated_at: new Date().toISOString() }
      ]
    };
  }

  from(table) {
    return new FakeQuery(this, table);
  }
}

class FakeBlobStore {
  constructor() {
    this.objects = new Map();
  }

  async set(key, value) {
    let bytes;
    if (value instanceof Blob) bytes = new Uint8Array(await value.arrayBuffer());
    else if (value instanceof Uint8Array) bytes = new Uint8Array(value);
    else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
    else if (typeof value === "string") bytes = new TextEncoder().encode(value);
    else throw new Error("unsupported fake blob value");
    this.objects.set(key, bytes);
  }

  async get(key, options = {}) {
    const bytes = this.objects.get(key);
    if (!bytes) return null;
    if (options.type === "arrayBuffer") {
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    }
    if (options.type === "blob") return new Blob([bytes]);
    return new TextDecoder().decode(bytes);
  }

  async delete(key) {
    this.objects.delete(key);
  }
}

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

function makeHandler() {
  const db = new FakeDb();
  const blob = new FakeBlobStore();
  const handler = createHandler({
    logger: quietLogger,
    createDatabase: () => db,
    createBlobStore: () => blob
  });
  return { handler, db, blob };
}

async function upload(handler, { id, caption = "", bytes = JP, type = "image/jpeg" } = {}) {
  const form = new FormData();
  if (id !== undefined) form.append("id", id);
  form.append("caption", caption);
  form.append("photo", new Blob([bytes], { type }), "photo.jpg");
  return handler(
    contextFor("https://example.com/api/photos", {
      method: "POST",
      headers: adminHeaders(),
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
  assert.equal(body.limit, LIMITS.PHOTO_LIMIT);
  assert.equal(body.isAdmin, true);

  response = await upload(handler, { id, caption: "圣诞快乐" });
  assert.equal(response.status, 201);
  body = await response.json();
  assert.equal(body.photo.id, id);
  assert.equal(body.photo.caption, "圣诞快乐");
  assert.equal(body.photo.src, `/api/photos/${id}/image`);
  assert.equal(db.tables.album_photos.length, 1);
  assert.equal(blob.objects.size, 1);
  const storedKey = db.tables.album_photos[0].object_key;
  assert.match(storedKey, /^photos\/[0-9a-f-]+\.jpg$/);

  response = await upload(handler, { id, caption: "不应该覆盖" });
  assert.equal(response.status, 200);
  body = await response.json();
  assert.equal(body.duplicate, true);
  assert.equal(body.photo.caption, "圣诞快乐");
  assert.equal(db.tables.album_photos.length, 1);
  assert.equal(blob.objects.size, 1);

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

  for (let i = 0; i < LIMITS.PHOTO_LIMIT; i += 1) {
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
    id: "00000000-0000-4000-8000-000000000099",
    caption: "第九张"
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "PHOTO_LIMIT");
  assert.equal(db.tables.album_photos.length, LIMITS.PHOTO_LIMIT);
  assert.equal(blob.objects.size, 0);
});

test("cloud photo API requires the admin session for writes", async () => {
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

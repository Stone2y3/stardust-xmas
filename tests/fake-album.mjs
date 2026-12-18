import { randomUUID } from "node:crypto";
import { DEFAULT_GREETING, createHandler } from "../cloud-functions/api/[[default]].js";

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

  in(column, values) { return this.eq(column, values); }

  is(column, value) { return this.eq(column, value); }

  range(start, end) {
    this.offset = start;
    return this.limit(end - start + 1);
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
    return this.filters.every(([column, value]) => Array.isArray(value) ? value.includes(row[column]) : row[column] === value);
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
      if (this.offset) rows = rows.slice(this.offset);
      if (this.limitValue !== null) rows = rows.slice(0, this.limitValue);
      return this.pick(rows);
    }

    if (this.action === "POST") {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = [];
      for (const row of incoming) {
        const next = { ...row };
        if (this.table === "album_invites") {
          Object.assign(next, { disabled: false, used_by: null, created_at: new Date().toISOString() });
        }
        if (this.table === "album_photos") {
          next.hidden = false;
          const config = this.db.tables.album_settings[0];
          if (next.owner_id && table.filter(p => p.owner_id === next.owner_id).length >= config.user_limit) {
            return { data: null, error: { code: "P1004" } };
          }
          if (table.some((item) => item.id === next.id)) {
            return {
              data: null,
              error: { code: "23505", message: "duplicate key value violates unique constraint" }
            };
          }
          if (table.length >= config.global_limit) {
            return { data: null, error: { code: "P1002", message: "album photo limit reached" } };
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
      album_photos: [], album_users: [], album_invites: [],
      album_settings: [
        { id: 1, global_limit: 300, user_limit: 1, greeting: DEFAULT_GREETING, updated_at: new Date().toISOString() }
      ]
    };
  }

  async rpc(name, params) {
    const { album_settings: [config], album_photos: photos, album_invites: codes, album_users: users } = this.tables;
    if (name === "album_stats") {
      return { data: [{ ...config, total: photos.length, published: photos.filter(p => !p.hidden).length,
        owned: photos.filter(p => params.p_owner && p.owner_id === params.p_owner).length }] };
    }
    if (name !== "album_register") throw new Error("unknown RPC");
    const invite = codes.find(c => c.code_hash === params.p_hash && !c.disabled && !c.used_by);
    if (!invite) return { error: { code: "P1001" } };
    if (users.some(u => u.username === params.p_name)) return { error: { code: "23505" } };
    const row = { id: randomUUID(), session_version: randomUUID(), username: params.p_name,
      password_hash: params.p_password_hash, banned: false, created_at: new Date().toISOString() };
    users.push(row);
    invite.used_by = row.id;
    return { data: [clone(row)] };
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

export function makeHandler() {
  const db = new FakeDb();
  const blob = new FakeBlobStore();
  const handler = createHandler({
    logger: () => {},
    createDatabase: () => db,
    createBlobStore: () => blob
  });
  return { handler, db, blob };
}

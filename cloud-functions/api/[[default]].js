// 星尘成树（Stardust Noel）云端相册 API
//
// 部署入口：EdgeOne Makers Cloud Functions / Node.js
// 文件路径：cloud-functions/api/[[default]].js
// 对应路由：/api/*
//
// 权限模型（当前版本）：
//   * 浏览相册：公开
//   * 上传、删除、修改文字/祝福：需要管理员登录（HttpOnly 会话 Cookie）
//   * 浏览器端永远拿不到 PostgreSQL 或 Blob 的访问密钥
//
// 存储模型：
//   * PostgreSQL 保存照片 ID、对象键、文字、时间等元数据
//   * EdgeOne Blob 保存 JPEG 文件本身
//   * 照片最多 8 张、单张最大 4 MiB、JPEG 格式；数据库层也有相应约束

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createClient } from "@edgeone/makers-pg";
import { getStore } from "@edgeone/pages-blob";

export const DEFAULT_GREETING = "愿你的每一个冬天，都有星光，\n也有人陪你看雪。";

export const LIMITS = Object.freeze({
  PHOTO_LIMIT: 8,
  MAX_PHOTO_BYTES: 4 * 1024 * 1024,
  MAX_UPLOAD_REQUEST_BYTES: 5 * 1024 * 1024,
  CAPTION_MAX: 66,
  GREETING_MAX: 90,
  SESSION_TTL_SECONDS: 7 * 24 * 60 * 60,
  SESSION_COOKIE: "stardust_admin",
  BLOB_STORE_DEFAULT: "stardust-album",
  LOGIN_MAX_FAILURES: 5,
  LOGIN_WINDOW_MS: 15 * 60 * 1000,
  LOGIN_MAX_ENTRIES: 1000
});

const PHOTO_COLUMNS = "id, object_key, caption, content_type, size_bytes, created_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CAPTION_CONTROL_RE = /[\u0000-\u001f\u007f]/;
const GREETING_CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export class AlbumHttpError extends Error {
  constructor(status, code, message, headers = {}) {
    super(message);
    this.name = "AlbumHttpError";
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

export function isJpegSignature(bytes) {
  return (
    bytes instanceof Uint8Array &&
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}

export function normalizeCaption(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new AlbumHttpError(400, "INVALID_CAPTION", "照片文字格式不正确。");
  }
  if (value.length > LIMITS.CAPTION_MAX) {
    throw new AlbumHttpError(400, "CAPTION_TOO_LONG", `照片文字最多 ${LIMITS.CAPTION_MAX} 个字符。`);
  }
  if (CAPTION_CONTROL_RE.test(value)) {
    throw new AlbumHttpError(400, "INVALID_CAPTION", "照片文字包含不支持的字符。");
  }
  return value;
}

export function normalizeGreeting(value) {
  if (typeof value !== "string") {
    throw new AlbumHttpError(400, "INVALID_GREETING", "祝福文字格式不正确。");
  }
  const greeting = value.replace(/\r\n?/g, "\n").trim();
  if (!greeting) return DEFAULT_GREETING;
  if (greeting.length > LIMITS.GREETING_MAX) {
    throw new AlbumHttpError(400, "GREETING_TOO_LONG", `祝福文字最多 ${LIMITS.GREETING_MAX} 个字符。`);
  }
  if (GREETING_CONTROL_RE.test(greeting)) {
    throw new AlbumHttpError(400, "INVALID_GREETING", "祝福文字包含不支持的字符。");
  }
  return greeting;
}

export function parseCookies(header) {
  const cookies = {};
  if (typeof header !== "string" || !header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    if (!name || Object.prototype.hasOwnProperty.call(cookies, name)) continue;
    let value = part.slice(index + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

export function createSessionToken(secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("session secret must be at least 32 characters");
  }
  const payload = Buffer.from(
    JSON.stringify({
      role: "admin",
      iat: nowSeconds,
      exp: nowSeconds + LIMITS.SESSION_TTL_SECONDS
    }),
    "utf8"
  ).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifySessionToken(token, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string" || typeof secret !== "string" || secret.length < 32) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!payload || !signature) return false;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const givenBuffer = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (givenBuffer.length !== expectedBuffer.length || !timingSafeEqual(givenBuffer, expectedBuffer)) {
    return false;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return (
      data &&
      data.role === "admin" &&
      Number.isFinite(data.iat) &&
      Number.isFinite(data.exp) &&
      data.iat <= nowSeconds + 300 &&
      data.exp > nowSeconds
    );
  } catch {
    return false;
  }
}

export function buildSessionCookie(token, secure) {
  const parts = [
    `${LIMITS.SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${LIMITS.SESSION_TTL_SECONDS}`
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookie(secure) {
  const parts = [
    `${LIMITS.SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers
    }
  });
}

function mergeEnv(context) {
  return { ...(process.env || {}), ...((context && context.env) || {}) };
}

function readAdminConfig(env) {
  const password = typeof env.ALBUM_ADMIN_PASSWORD === "string" ? env.ALBUM_ADMIN_PASSWORD : "";
  const sessionSecret = typeof env.ALBUM_SESSION_SECRET === "string" ? env.ALBUM_SESSION_SECRET : "";
  return {
    password,
    sessionSecret,
    configured: password.length >= 8 && sessionSecret.length >= 32
  };
}

function passwordMatches(candidate, expected) {
  if (typeof candidate !== "string" || typeof expected !== "string" || !expected) return false;
  const candidateDigest = createHash("sha256").update(candidate).digest();
  const expectedDigest = createHash("sha256").update(expected).digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}

function isAdminRequest(request, env) {
  const config = readAdminConfig(env);
  if (config.sessionSecret.length < 32) return false;
  const token = parseCookies(request.headers.get("cookie"))[LIMITS.SESSION_COOKIE];
  return verifySessionToken(token, config.sessionSecret);
}

function requireAdmin(request, env) {
  if (!isAdminRequest(request, env)) {
    throw new AlbumHttpError(401, "UNAUTHORIZED", "需要管理员权限。");
  }
}

function writeOriginAllowed(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  let source;
  try {
    source = new URL(origin);
  } catch {
    return false;
  }
  const sourceHost = source.host.toLowerCase();
  const sourceHostname = source.hostname.toLowerCase();
  const candidates = new Set();
  const addHost = value => {
    if (!value) return;
    const first = String(value).split(",")[0].trim();
    if (!first) return;
    try {
      const parsed = new URL(first.includes("://") ? first : `https://${first}`);
      candidates.add(parsed.host.toLowerCase());
      candidates.add(parsed.hostname.toLowerCase());
    } catch {
      // Ignore malformed forwarding headers.
    }
  };
  addHost(request.headers.get("host"));
  addHost(request.headers.get("x-forwarded-host"));
  addHost(request.headers.get("x-original-host"));
  try {
    addHost(new URL(request.url).host);
  } catch {
    // request.url was already validated by the handler.
  }
  if (candidates.has(sourceHost) || candidates.has(sourceHostname)) return true;
  // EdgeOne 的预览/函数运行环境可能改写 Host 和 request.url。浏览器同源 fetch/XHR
  // 会带 Sec-Fetch-Site: same-origin，页面脚本不能伪造该请求头；跨站请求不会通过这里。
  if ((request.headers.get("sec-fetch-site") || "").toLowerCase() === "same-origin") return true;
  return false;
}

function isHttpsRequest(request) {
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0].trim().toLowerCase() === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function getClientIp(context, request) {
  const direct =
    (context && context.clientIp) ||
    request.headers.get("eo-connecting-ip") ||
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip");
  if (direct) return String(direct).slice(0, 128);
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first.slice(0, 128);
  }
  return "unknown";
}

async function readJsonBody(request, maxBytes = 16 * 1024) {
  const contentType = request.headers.get("content-type") || "";
  if (!/^application\/json\b/i.test(contentType)) {
    throw new AlbumHttpError(415, "UNSUPPORTED_MEDIA_TYPE", "请求格式必须是 JSON。");
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new AlbumHttpError(413, "PAYLOAD_TOO_LARGE", "请求内容过大。");
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new AlbumHttpError(400, "INVALID_JSON", "请求内容不是有效的 JSON。");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AlbumHttpError(400, "INVALID_JSON", "请求内容必须是 JSON 对象。");
  }
  return body;
}

function serializePhoto(row) {
  const id = String(row && row.id ? row.id : "");
  return {
    id,
    caption: typeof row.caption === "string" ? row.caption : "",
    src: `/api/photos/${encodeURIComponent(id)}/image`,
    createdAt: row.created_at,
    contentType: row.content_type,
    sizeBytes: row.size_bytes
  };
}

function isSqlState(code) {
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code);
}

function defaultCreateDatabase(env) {
  if (!env.MY_PG_URL || !env.MY_PG_SECRET_KEY) {
    throw new AlbumHttpError(
      503,
      "DATABASE_NOT_BOUND",
      "云端数据库尚未绑定，请先完成 EdgeOne PostgreSQL 配置。"
    );
  }
  return createClient(env.MY_PG_URL, env.MY_PG_SECRET_KEY);
}

const blobStores = new Map();

function defaultCreateBlobStore(env) {
  const name = env.ALBUM_BLOB_STORE || LIMITS.BLOB_STORE_DEFAULT;
  if (!blobStores.has(name)) {
    blobStores.set(name, getStore(name));
  }
  return blobStores.get(name);
}

function getRequestId(context) {
  return context && typeof context.uuid === "string" && context.uuid
    ? context.uuid
    : randomUUID();
}

export function createHandler(options = {}) {
  const createDatabase = options.createDatabase || defaultCreateDatabase;
  const createBlobStore = options.createBlobStore || defaultCreateBlobStore;
  const logger = options.logger || ((...args) => console.error(...args));
  const loginFailures = new Map();

  function logError(where, error, requestId) {
    logger("[stardust-api]", {
      where,
      requestId,
      code: error && error.code,
      message: error && error.message ? String(error.message) : String(error)
    });
  }

  function asDatabaseError(error, requestId, where) {
    logError(where, error, requestId);
    return new AlbumHttpError(503, "DATABASE_UNAVAILABLE", "云端相册数据库暂时不可用，请稍后重试。");
  }

  function asStorageError(error, requestId, where) {
    logError(where, error, requestId);
    const code = error && error.code;
    if (code === "QUOTA_EXCEEDED" || (error && error.name === "QuotaExceededError")) {
      return new AlbumHttpError(507, "STORAGE_QUOTA_EXCEEDED", "云端照片空间额度已满，请稍后再试。");
    }
    if (code === "RATE_LIMITED" || (error && error.name === "RateLimitedError")) {
      return new AlbumHttpError(429, "STORAGE_BUSY", "云端照片存储繁忙，请稍后重试。");
    }
    return new AlbumHttpError(503, "STORAGE_UNAVAILABLE", "云端照片存储暂时不可用，请稍后重试。");
  }

  function getDatabase(env, requestId) {
    try {
      return createDatabase(env);
    } catch (error) {
      if (error instanceof AlbumHttpError) throw error;
      throw asDatabaseError(error, requestId, "create database client");
    }
  }

  function getBlobStore(env, requestId) {
    try {
      return createBlobStore(env);
    } catch (error) {
      throw asStorageError(error, requestId, "create blob store");
    }
  }

  function isLoginBlocked(ip) {
    const entry = loginFailures.get(ip);
    if (!entry) return false;
    if (Date.now() >= entry.resetAt) {
      loginFailures.delete(ip);
      return false;
    }
    return entry.count >= LIMITS.LOGIN_MAX_FAILURES;
  }

  function recordLoginFailure(ip) {
    const now = Date.now();
    const entry = loginFailures.get(ip);
    if (entry && now < entry.resetAt) {
      entry.count += 1;
      return;
    }
    if (loginFailures.size >= LIMITS.LOGIN_MAX_ENTRIES) {
      for (const [key, value] of loginFailures) {
        if (now >= value.resetAt) loginFailures.delete(key);
      }
      if (loginFailures.size >= LIMITS.LOGIN_MAX_ENTRIES) {
        const oldest = loginFailures.keys().next().value;
        if (oldest !== undefined) loginFailures.delete(oldest);
      }
    }
    loginFailures.set(ip, { count: 1, resetAt: now + LIMITS.LOGIN_WINDOW_MS });
  }

  async function login(request, env, context, requestId) {
    const config = readAdminConfig(env);
    if (!config.configured) {
      logError("admin configuration", { message: "ALBUM_ADMIN_PASSWORD / ALBUM_SESSION_SECRET not configured" }, requestId);
      throw new AlbumHttpError(503, "ADMIN_NOT_CONFIGURED", "管理员登录尚未配置，请联系站点管理员。");
    }

    const ip = getClientIp(context, request);
    if (isLoginBlocked(ip)) {
      throw new AlbumHttpError(429, "TOO_MANY_ATTEMPTS", "尝试次数过多，请稍后再试。");
    }

    const body = await readJsonBody(request, 4096);
    if (typeof body.password !== "string" || body.password.length === 0 || body.password.length > 1024) {
      recordLoginFailure(ip);
      throw new AlbumHttpError(400, "INVALID_INPUT", "请输入管理员口令。");
    }
    if (!passwordMatches(body.password, config.password)) {
      recordLoginFailure(ip);
      throw new AlbumHttpError(401, "INVALID_PASSWORD", "管理员口令不正确。");
    }

    loginFailures.delete(ip);
    const token = createSessionToken(config.sessionSecret);
    return jsonResponse(
      { isAdmin: true },
      200,
      { "set-cookie": buildSessionCookie(token, isHttpsRequest(request)) }
    );
  }

  function logout(request) {
    return jsonResponse(
      { isAdmin: false },
      200,
      { "set-cookie": buildClearSessionCookie(isHttpsRequest(request)) }
    );
  }

  async function listPhotos(request, env, requestId) {
    const db = getDatabase(env, requestId);
    let photosResult;
    let settingsResult;
    try {
      [photosResult, settingsResult] = await Promise.all([
        db
          .from("album_photos")
          .select(PHOTO_COLUMNS)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true }),
        db.from("album_settings").select("greeting").eq("id", 1).maybeSingle()
      ]);
    } catch (error) {
      throw asDatabaseError(error, requestId, "list photos");
    }
    if (photosResult.error) throw asDatabaseError(photosResult.error, requestId, "list photos");
    if (settingsResult.error) throw asDatabaseError(settingsResult.error, requestId, "read greeting");

    const rows = Array.isArray(photosResult.data) ? photosResult.data : [];
    const greeting =
      settingsResult.data && typeof settingsResult.data.greeting === "string"
        ? settingsResult.data.greeting
        : DEFAULT_GREETING;

    return jsonResponse({
      photos: rows.map(serializePhoto),
      greeting,
      limit: LIMITS.PHOTO_LIMIT,
      isAdmin: isAdminRequest(request, env)
    });
  }

  async function getPhotoImage(env, id, requestId) {
    if (!isUuid(id)) throw new AlbumHttpError(400, "INVALID_ID", "照片编号不正确。");
    const db = getDatabase(env, requestId);
    let result;
    try {
      result = await db
        .from("album_photos")
        .select("object_key, content_type")
        .eq("id", id.toLowerCase())
        .maybeSingle();
    } catch (error) {
      throw asDatabaseError(error, requestId, "read photo metadata");
    }
    if (result.error) throw asDatabaseError(result.error, requestId, "read photo metadata");
    if (!result.data) throw new AlbumHttpError(404, "PHOTO_NOT_FOUND", "照片不存在。");

    const store = getBlobStore(env, requestId);
    let bytes;
    try {
      bytes = await store.get(result.data.object_key, {
        type: "arrayBuffer",
        consistency: "strong"
      });
    } catch (error) {
      throw asStorageError(error, requestId, "read photo file");
    }
    if (!bytes) throw new AlbumHttpError(404, "PHOTO_FILE_NOT_FOUND", "照片文件不存在。");

    return new Response(bytes, {
      status: 200,
      headers: {
        "content-type": result.data.content_type || "image/jpeg",
        "content-length": String(bytes.byteLength),
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "content-disposition": "inline"
      }
    });
  }

  async function updatePhotoCaption(request, env, id, requestId) {
    if (!isUuid(id)) throw new AlbumHttpError(400, "INVALID_ID", "照片编号不正确。");
    const body = await readJsonBody(request, 8 * 1024);
    if (typeof body.caption !== "string") {
      throw new AlbumHttpError(400, "INVALID_CAPTION", "照片文字格式不正确。");
    }
    const caption = normalizeCaption(body.caption);

    const db = getDatabase(env, requestId);
    let result;
    try {
      result = await db
        .from("album_photos")
        .update({ caption })
        .eq("id", id.toLowerCase())
        .select(PHOTO_COLUMNS)
        .maybeSingle();
    } catch (error) {
      throw asDatabaseError(error, requestId, "update photo caption");
    }
    if (result.error) throw asDatabaseError(result.error, requestId, "update photo caption");
    if (!result.data) throw new AlbumHttpError(404, "PHOTO_NOT_FOUND", "照片不存在。");
    return jsonResponse({ photo: serializePhoto(result.data) });
  }

  async function deletePhoto(env, id, requestId) {
    if (!isUuid(id)) throw new AlbumHttpError(400, "INVALID_ID", "照片编号不正确。");
    const normalizedId = id.toLowerCase();
    const db = getDatabase(env, requestId);
    let rowResult;
    try {
      rowResult = await db
        .from("album_photos")
        .select("id, object_key")
        .eq("id", normalizedId)
        .maybeSingle();
    } catch (error) {
      throw asDatabaseError(error, requestId, "read photo before delete");
    }
    if (rowResult.error) throw asDatabaseError(rowResult.error, requestId, "read photo before delete");
    if (!rowResult.data) throw new AlbumHttpError(404, "PHOTO_NOT_FOUND", "照片不存在。");

    const store = getBlobStore(env, requestId);
    try {
      await store.delete(rowResult.data.object_key);
    } catch (error) {
      throw asStorageError(error, requestId, "delete photo file");
    }

    let deleteResult;
    try {
      deleteResult = await db
        .from("album_photos")
        .delete()
        .eq("id", normalizedId)
        .select("id");
    } catch (error) {
      throw asDatabaseError(error, requestId, "delete photo metadata");
    }
    if (deleteResult.error) {
      throw asDatabaseError(deleteResult.error, requestId, "delete photo metadata");
    }
    return jsonResponse({ ok: true });
  }

  async function uploadPhoto(request, env, requestId) {
    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > LIMITS.MAX_UPLOAD_REQUEST_BYTES) {
      throw new AlbumHttpError(413, "PAYLOAD_TOO_LARGE", "上传内容过大。");
    }

    let form;
    try {
      form = await request.formData();
    } catch {
      throw new AlbumHttpError(400, "INVALID_UPLOAD", "上传内容格式不正确。");
    }

    const rawId = form.get("id");
    let id;
    if (rawId === null || rawId === "") {
      id = randomUUID();
    } else if (typeof rawId === "string" && isUuid(rawId)) {
      id = rawId.toLowerCase();
    } else {
      throw new AlbumHttpError(400, "INVALID_ID", "照片编号不正确。");
    }

    const rawCaption = form.get("caption");
    if (rawCaption !== null && typeof rawCaption !== "string") {
      throw new AlbumHttpError(400, "INVALID_CAPTION", "照片文字格式不正确。");
    }
    const caption = normalizeCaption(rawCaption === null ? "" : rawCaption);

    const db = getDatabase(env, requestId);
    let existingResult;
    try {
      existingResult = await db
        .from("album_photos")
        .select(PHOTO_COLUMNS)
        .eq("id", id)
        .maybeSingle();
    } catch (error) {
      throw asDatabaseError(error, requestId, "check existing photo");
    }
    if (existingResult.error) throw asDatabaseError(existingResult.error, requestId, "check existing photo");
    if (existingResult.data) {
      return jsonResponse({ photo: serializePhoto(existingResult.data), duplicate: true }, 200);
    }

    let countResult;
    try {
      countResult = await db.from("album_photos").select("id").limit(LIMITS.PHOTO_LIMIT);
    } catch (error) {
      throw asDatabaseError(error, requestId, "count photos");
    }
    if (countResult.error) throw asDatabaseError(countResult.error, requestId, "count photos");
    if (Array.isArray(countResult.data) && countResult.data.length >= LIMITS.PHOTO_LIMIT) {
      throw new AlbumHttpError(409, "PHOTO_LIMIT", `最多只能保存 ${LIMITS.PHOTO_LIMIT} 张照片。`);
    }

    const file = form.get("photo");
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      throw new AlbumHttpError(400, "PHOTO_REQUIRED", "请选择要上传的照片。");
    }
    const mime = typeof file.type === "string" ? file.type.toLowerCase() : "";
    if (mime !== "image/jpeg") {
      throw new AlbumHttpError(415, "UNSUPPORTED_PHOTO_TYPE", "只支持上传 JPEG 图片。");
    }
    if (typeof file.size === "number" && file.size > LIMITS.MAX_PHOTO_BYTES) {
      throw new AlbumHttpError(413, "PHOTO_TOO_LARGE", "照片文件过大。");
    }

    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      throw new AlbumHttpError(400, "INVALID_UPLOAD", "无法读取上传的照片。");
    }
    if (bytes.byteLength === 0) {
      throw new AlbumHttpError(400, "PHOTO_EMPTY", "照片文件为空。");
    }
    if (bytes.byteLength > LIMITS.MAX_PHOTO_BYTES) {
      throw new AlbumHttpError(413, "PHOTO_TOO_LARGE", "照片文件过大。");
    }
    if (!isJpegSignature(bytes)) {
      throw new AlbumHttpError(415, "INVALID_PHOTO_FORMAT", "上传内容不是有效的 JPEG 图片。");
    }

    const store = getBlobStore(env, requestId);
    const objectKey = `photos/${randomUUID()}.jpg`;
    try {
      await store.set(objectKey, new Blob([bytes], { type: "image/jpeg" }), {
        contentType: "image/jpeg"
      });
    } catch (error) {
      throw asStorageError(error, requestId, "store uploaded photo");
    }

    async function removeOrphanBlob() {
      try {
        await store.delete(objectKey);
      } catch (error) {
        logError("remove orphan blob", error, requestId);
      }
    }

    let insertResult;
    try {
      insertResult = await db
        .from("album_photos")
        .insert({
          id,
          object_key: objectKey,
          caption,
          content_type: "image/jpeg",
          size_bytes: bytes.byteLength
        })
        .select(PHOTO_COLUMNS)
        .single();
    } catch (error) {
      // 不知道数据库是否已经提交时不删除 Blob，避免留下“有记录但没照片”的数据。
      logError("insert photo (uncertain)", error, requestId);
      throw new AlbumHttpError(503, "DATABASE_UNAVAILABLE", "云端相册数据库暂时不可用，请稍后重试。");
    }

    if (insertResult.error) {
      const error = insertResult.error;
      const code = error && error.code ? String(error.code) : "";
      const message = error && error.message ? String(error.message) : "";
      const isDuplicate = code === "23505" || /duplicate key/i.test(message);
      const isLimit = /album photo limit reached/i.test(message) || (code === "P0001" && /limit/i.test(message));

      if (isDuplicate || isLimit) {
        await removeOrphanBlob();
        let existing;
        try {
          existing = await db
            .from("album_photos")
            .select(PHOTO_COLUMNS)
            .eq("id", id)
            .maybeSingle();
        } catch (lookupError) {
          logError("lookup after insert conflict", lookupError, requestId);
        }
        if (existing && !existing.error && existing.data) {
          return jsonResponse({ photo: serializePhoto(existing.data), duplicate: true }, 200);
        }
        if (isLimit) {
          throw new AlbumHttpError(409, "PHOTO_LIMIT", `最多只能保存 ${LIMITS.PHOTO_LIMIT} 张照片。`);
        }
        throw new AlbumHttpError(409, "PHOTO_CONFLICT", "照片编号冲突，请重试。");
      }

      if (isSqlState(code)) {
        await removeOrphanBlob();
        logError("insert photo rejected", error, requestId);
        throw new AlbumHttpError(503, "DATABASE_ERROR", "保存照片记录失败，请稍后重试。");
      }

      logError("insert photo (uncertain)", error, requestId);
      throw new AlbumHttpError(503, "DATABASE_UNAVAILABLE", "云端相册数据库暂时不可用，请稍后重试。");
    }

    if (!insertResult.data) {
      logError("insert photo (empty result)", { message: "no inserted row returned" }, requestId);
      throw new AlbumHttpError(503, "DATABASE_ERROR", "保存照片记录失败，请稍后重试。");
    }

    return jsonResponse({ photo: serializePhoto(insertResult.data) }, 201);
  }

  async function updateGreeting(request, env, requestId) {
    const body = await readJsonBody(request, 8 * 1024);
    if (typeof body.greeting !== "string") {
      throw new AlbumHttpError(400, "INVALID_GREETING", "祝福文字格式不正确。");
    }
    const greeting = normalizeGreeting(body.greeting);
    const db = getDatabase(env, requestId);

    let result;
    try {
      result = await db
        .from("album_settings")
        .update({ greeting })
        .eq("id", 1)
        .select("id, greeting, updated_at")
        .maybeSingle();
    } catch (error) {
      throw asDatabaseError(error, requestId, "update greeting");
    }
    if (result.error) throw asDatabaseError(result.error, requestId, "update greeting");

    if (!result.data) {
      try {
        result = await db
          .from("album_settings")
          .insert({ id: 1, greeting })
          .select("id, greeting, updated_at")
          .single();
      } catch (error) {
        throw asDatabaseError(error, requestId, "insert greeting");
      }
      if (result.error) throw asDatabaseError(result.error, requestId, "insert greeting");
    }

    return jsonResponse({
      greeting: result.data.greeting,
      updatedAt: result.data.updated_at
    });
  }

  return async function onRequest(context) {
    const requestId = getRequestId(context);
    try {
      if (!context || !context.request || typeof context.request.url !== "string") {
        throw new AlbumHttpError(500, "INVALID_CONTEXT", "服务运行环境异常。");
      }
      const request = context.request;
      const env = mergeEnv(context);
      const method = String(request.method || "GET").toUpperCase();
      const url = new URL(request.url);

      if (!["GET", "HEAD", "OPTIONS"].includes(method) && !writeOriginAllowed(request)) {
        throw new AlbumHttpError(403, "CROSS_ORIGIN", "不允许跨站写入。");
      }

      let path = url.pathname;
      if (path === "/api" || path === "/api/") path = "/";
      else if (path.startsWith("/api/")) path = path.slice(4);
      if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);

      if (method === "GET" && path === "/health") {
        return jsonResponse({ ok: true });
      }

      if (path === "/admin/login") {
        if (method !== "POST") {
          throw new AlbumHttpError(405, "METHOD_NOT_ALLOWED", "不支持的请求方法。", { allow: "POST" });
        }
        return await login(request, env, context, requestId);
      }

      if (path === "/admin/logout") {
        if (method !== "POST") {
          throw new AlbumHttpError(405, "METHOD_NOT_ALLOWED", "不支持的请求方法。", { allow: "POST" });
        }
        return logout(request);
      }

      if (path === "/admin/session") {
        if (method !== "GET") {
          throw new AlbumHttpError(405, "METHOD_NOT_ALLOWED", "不支持的请求方法。", { allow: "GET" });
        }
        return jsonResponse({ isAdmin: isAdminRequest(request, env) });
      }

      if (path === "/photos") {
        if (method === "GET") return await listPhotos(request, env, requestId);
        if (method === "POST") {
          requireAdmin(request, env);
          return await uploadPhoto(request, env, requestId);
        }
        throw new AlbumHttpError(405, "METHOD_NOT_ALLOWED", "不支持的请求方法。", { allow: "GET, POST" });
      }

      let match = path.match(/^\/photos\/([^/]+)\/image$/);
      if (match) {
        if (method !== "GET") {
          throw new AlbumHttpError(405, "METHOD_NOT_ALLOWED", "不支持的请求方法。", { allow: "GET" });
        }
        return await getPhotoImage(env, match[1], requestId);
      }

      match = path.match(/^\/photos\/([^/]+)$/);
      if (match) {
        const id = match[1];
        if (method === "PUT") {
          requireAdmin(request, env);
          return await updatePhotoCaption(request, env, id, requestId);
        }
        if (method === "DELETE") {
          requireAdmin(request, env);
          return await deletePhoto(env, id, requestId);
        }
        throw new AlbumHttpError(405, "METHOD_NOT_ALLOWED", "不支持的请求方法。", { allow: "PUT, DELETE" });
      }

      if (path === "/settings") {
        if (method !== "PUT") {
          throw new AlbumHttpError(405, "METHOD_NOT_ALLOWED", "不支持的请求方法。", { allow: "PUT" });
        }
        requireAdmin(request, env);
        return await updateGreeting(request, env, requestId);
      }

      throw new AlbumHttpError(404, "NOT_FOUND", "接口不存在。");
    } catch (error) {
      if (error instanceof AlbumHttpError) {
        return jsonResponse(
          { error: error.message, code: error.code },
          error.status,
          error.headers
        );
      }
      logError("unhandled", error, requestId);
      return jsonResponse(
        { error: "服务暂时不可用，请稍后重试。", code: "INTERNAL_ERROR" },
        500
      );
    }
  };
}

// EdgeOne 的入口文件识别要求显式导出 Function Handler（不能只导出 createHandler() 的返回值），
// 否则该文件会被当作辅助模块，不会注册 /api/* 路由。
const defaultHandler = createHandler();

export default async function onRequest(context) {
  return defaultHandler(context);
}

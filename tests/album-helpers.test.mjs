import test from "node:test";
import assert from "node:assert/strict";
import defaultHandler, {
  AlbumHttpError,
  DEFAULT_GREETING,
  LIMITS,
  buildClearSessionCookie,
  buildSessionCookie,
  createHandler,
  createSessionToken,
  isJpegSignature,
  isUuid,
  normalizeCaption,
  normalizeGreeting,
  parseCookies,
  verifySessionToken
} from "../cloud-functions/api/[[default]].js";

const SECRET = "0123456789abcdef0123456789abcdef";
const ADMIN_ENV = {
  ALBUM_ADMIN_PASSWORD: "test-password",
  ALBUM_SESSION_SECRET: SECRET
};
const quietLogger = () => {};

function contextFor(url, init = {}, env = {}) {
  return {
    request: new Request(url, init),
    env,
    uuid: "test-request-id",
    clientIp: "203.0.113.10"
  };
}

test("caption validation mirrors the UI limits", () => {
  assert.equal(normalizeCaption(undefined), "");
  assert.equal(normalizeCaption(null), "");
  assert.equal(normalizeCaption(" 圣诞快乐 "), " 圣诞快乐 ");
  assert.throws(
    () => normalizeCaption("a".repeat(LIMITS.CAPTION_MAX + 1)),
    (error) => error instanceof AlbumHttpError && error.code === "CAPTION_TOO_LONG"
  );
  assert.throws(
    () => normalizeCaption("bad\u0000text"),
    (error) => error instanceof AlbumHttpError && error.code === "INVALID_CAPTION"
  );
  assert.throws(
    () => normalizeCaption(123),
    (error) => error instanceof AlbumHttpError && error.code === "INVALID_CAPTION"
  );
});

test("greeting validation trims, keeps line breaks and falls back to the default", () => {
  assert.equal(normalizeGreeting("  hello\r\nworld  "), "hello\nworld");
  assert.equal(normalizeGreeting("   "), DEFAULT_GREETING);
  assert.throws(
    () => normalizeGreeting("a".repeat(LIMITS.GREETING_MAX + 1)),
    (error) => error instanceof AlbumHttpError && error.code === "GREETING_TOO_LONG"
  );
  assert.throws(
    () => normalizeGreeting("bad\u0007text"),
    (error) => error instanceof AlbumHttpError && error.code === "INVALID_GREETING"
  );
});

test("UUID and JPEG signature validation", () => {
  assert.equal(isUuid("00000000-0000-4000-8000-000000000000"), true);
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(isUuid("00000000-0000-4000-8000-000000000000".toUpperCase()), true);
  assert.equal(isJpegSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), true);
  assert.equal(isJpegSignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), false);
  assert.equal(isJpegSignature(new Uint8Array([0xff, 0xd8])), false);
});

test("session tokens are signed, expiring and tamper-evident", () => {
  const now = 1_700_000_000;
  const token = createSessionToken(SECRET, now);
  assert.equal(verifySessionToken(token, SECRET, now + 1), true);
  assert.equal(verifySessionToken(token, `${SECRET}-wrong`, now + 1), false);
  assert.equal(verifySessionToken(token, SECRET, now + LIMITS.SESSION_TTL_SECONDS + 1), false);
  assert.equal(verifySessionToken(`${token}x`, SECRET, now + 1), false);
  assert.equal(verifySessionToken("not-a-token", SECRET, now + 1), false);
  assert.throws(() => createSessionToken("short", now));
});

test("cookie helpers produce secure admin cookies", () => {
  const cookies = parseCookies("a=1; stardust_admin=abc%20def; a=2");
  assert.deepEqual(cookies, { a: "1", stardust_admin: "abc def" });
  const secure = buildSessionCookie("token", true);
  assert.match(secure, /HttpOnly/);
  assert.match(secure, /SameSite=Lax/);
  assert.match(secure, /Max-Age=/);
  assert.match(secure, /Secure/);
  assert.doesNotMatch(buildSessionCookie("token", false), /Secure/);
  assert.match(buildClearSessionCookie(true), /Max-Age=0/);
});

test("health endpoint is public", async () => {
  const handler = createHandler({ logger: quietLogger });
  const response = await handler(contextFor("https://example.com/api/health", {}, {}));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});

test("the module default export is an EdgeOne-callable request handler", async () => {
  const response = await defaultHandler(
    contextFor("https://example.com/api/health", {}, {})
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});

test("admin login issues a session cookie that the session endpoint accepts", async () => {
  const handler = createHandler({ logger: quietLogger });
  const login = await handler(
    contextFor(
      "https://example.com/api/admin/login",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://example.com" },
        body: JSON.stringify({ password: "test-password" })
      },
      ADMIN_ENV
    )
  );
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { isAdmin: true });
  const setCookie = login.headers.get("set-cookie");
  assert.ok(setCookie);
  const cookiePair = setCookie.split(";")[0];

  const session = await handler(
    contextFor(
      "https://example.com/api/admin/session",
      { headers: { cookie: cookiePair } },
      ADMIN_ENV
    )
  );
  assert.equal(session.status, 200);
  assert.deepEqual(await session.json(), { isAdmin: true });

  const logout = await handler(
    contextFor(
      "https://example.com/api/admin/logout",
      {
        method: "POST",
        headers: { cookie: cookiePair, origin: "https://example.com" }
      },
      ADMIN_ENV
    )
  );
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
});

test("login rejects wrong passwords and cross-origin writes", async () => {
  const handler = createHandler({ logger: quietLogger });
  const wrong = await handler(
    contextFor(
      "https://example.com/api/admin/login",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://example.com" },
        body: JSON.stringify({ password: "wrong-password" })
      },
      ADMIN_ENV
    )
  );
  assert.equal(wrong.status, 401);

  const crossOrigin = await handler(
    contextFor(
      "https://example.com/api/admin/login",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://evil.example" },
        body: JSON.stringify({ password: "test-password" })
      },
      ADMIN_ENV
    )
  );
  assert.equal(crossOrigin.status, 403);
});

test("same-origin browser writes pass the origin check when the runtime rewrites host", async () => {
  const handler = createHandler({ logger: quietLogger });
  const response = await handler(
    contextFor(
      "https://internal.invalid/api/admin/login",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://stardust-xmas-preview.edgeone.run",
          referer: "https://stardust-xmas-preview.edgeone.run/",
          "sec-fetch-site": "same-origin"
        },
        body: JSON.stringify({ password: "wrong-password" })
      },
      ADMIN_ENV
    )
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "INVALID_PASSWORD");
});

test("forwarded host is accepted as the request origin host", async () => {
  const handler = createHandler({ logger: quietLogger });
  const response = await handler(
    contextFor(
      "https://internal.invalid/api/admin/login",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://stardust-xmas-preview.edgeone.run",
          "x-forwarded-host": "stardust-xmas-preview.edgeone.run"
        },
        body: JSON.stringify({ password: "wrong-password" })
      },
      ADMIN_ENV
    )
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "INVALID_PASSWORD");
});

test("unauthenticated uploads are refused before touching the database", async () => {
  const handler = createHandler({ logger: quietLogger });
  const form = new FormData();
  form.append("photo", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: "image/jpeg" }), "photo.jpg");
  const response = await handler(
    contextFor(
      "https://example.com/api/photos",
      { method: "POST", headers: { origin: "https://example.com" }, body: form },
      {}
    )
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "UNAUTHORIZED");
});

test("listing without a bound database returns a clear service error", async () => {
  const handler = createHandler({ logger: quietLogger });
  const response = await handler(contextFor("https://example.com/api/photos", {}, {}));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "DATABASE_NOT_BOUND");
});

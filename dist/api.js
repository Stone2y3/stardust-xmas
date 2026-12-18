(() => {
  "use strict";

  class AlbumApiError extends Error {
    constructor(message, status = 0, code = "") {
      super(message);
      this.name = "AlbumApiError";
      this.status = status;
      this.code = code;
    }
  }

  function errorFromResponse(status, text) {
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        // Non-JSON responses are usually platform errors (for example a 404/413 page).
      }
    }
    const message =
      payload && typeof payload.error === "string" && payload.error
        ? payload.error
        : `请求失败（${status}）`;
    return new AlbumApiError(message, status, payload && payload.code ? payload.code : "");
  }

  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(path, {
        ...options,
        credentials: "same-origin",
        headers: {
          ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
          ...(options.headers || {})
        }
      });
    } catch {
      throw new AlbumApiError("无法连接云端，请检查网络后重试。", 0, "NETWORK_ERROR");
    }
    const text = await response.text();
    if (!response.ok) throw errorFromResponse(response.status, text);
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new AlbumApiError("云端返回了无法识别的内容。", response.status, "INVALID_RESPONSE");
    }
  }

  function getAlbum(cursor, limit, scope = "published") {
    return request("/api/photos?" + new URLSearchParams({cursor,limit,scope}));
  }

  function login(password) {
    return request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password })
    });
  }

  function logout() {
    return request("/api/admin/logout", { method: "POST" });
  }

  function updatePhoto(id, caption) {
    return request(`/api/photos/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ caption })
    });
  }

  function updateGreeting(greeting) {
    return request("/api/settings", {
      method: "PUT",
      body: JSON.stringify({ greeting })
    });
  }

  async function deletePhoto(id) {
    try {
      return await request(`/api/photos/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch (error) {
      // Deletion is idempotent: if a previous request already removed it, the goal is met.
      if (error instanceof AlbumApiError && error.status === 404) return { ok: true };
      throw error;
    }
  }

  async function uploadPhoto({ id, caption, blob, thumbnail, onProgress }) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/photos");
      xhr.timeout = 120000;
      xhr.upload.onprogress = event => {
        if (event.lengthComputable && typeof onProgress === "function") {
          onProgress(Math.max(0, Math.min(1, event.loaded / event.total)));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText || "{}"));
          } catch {
            reject(new AlbumApiError("云端返回了无法识别的内容。", xhr.status, "INVALID_RESPONSE"));
          }
          return;
        }
        if (xhr.status === 0) {
          reject(new AlbumApiError("网络中断，照片可能未上传成功，请重试。", 0, "NETWORK_ERROR"));
          return;
        }
        const error = errorFromResponse(xhr.status, xhr.responseText);
        if (xhr.status === 401) error.message = "登录已过期，请重新登录。";
        reject(error);
      };
      xhr.onerror = () => {
        reject(new AlbumApiError("网络中断，照片可能未上传成功，请重试。", 0, "NETWORK_ERROR"));
      };
      xhr.ontimeout = () => {
        reject(new AlbumApiError("上传超时，请重试。", 0, "TIMEOUT"));
      };
      const form = new FormData();
      form.append("id", id);
      form.append("caption", caption);
      form.append("photo", blob, "photo.jpg");
      form.append("thumbnail", thumbnail, "thumb.jpg");
      xhr.send(form);
    });
  }

  window.AlbumApi = {
    getAlbum,
    login,
    logout,
    authenticate: (register, data) => request(register ? "/api/auth/register" : "/api/auth/login",
      { method: "POST", body: JSON.stringify(data) }),
    logoutUser: () => request("/api/auth/logout", { method: "POST" }),
    list: (kind, cursor, limit) => request("/api/admin/" + kind + "?" + new URLSearchParams({cursor,limit})),
    invite: () => request("/api/admin/invites", { method: "POST" }),
    moderate: (kind, id, data) => request("/api/admin/" + kind + "/" + encodeURIComponent(id),
      { method: "PUT", body: JSON.stringify(data) }),
    updatePhoto,
    deletePhoto,
    updateGreeting,
    uploadPhoto
  };
})();

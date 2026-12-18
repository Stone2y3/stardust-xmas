// 这个项目没有编译步骤；构建阶段只检查 dist/ 是否完整，避免发布空站点。
import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const required = [
  "dist/index.html",
  "dist/style.css",
  "dist/api.js",
  "dist/main.js",
  "dist/scene.js",
  "dist/hands.js",
  "dist/vision/vision_bundle.js",
  "dist/vision/hand_landmarker.task",
  "db/migrations/0001_album.sql",
  "cloud-functions/api/[[default]].js"
];

const missing = [];
for (const relativePath of required) {
  try {
    await access(path.join(root, relativePath));
  } catch {
    missing.push(relativePath);
  }
}

if (missing.length) {
  console.error("缺少必要文件：\n- " + missing.join("\n- "));
  process.exit(1);
}

console.log("静态站点与云端后端文件检查通过。");

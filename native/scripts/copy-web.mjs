// Web uygulamasını (deponun kökündeki derlenmiş site) iPhone uygulamasının içine kopyalar.
// native/, supabase/ ve git dosyaları dışarıda kalır.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", ".."), out = path.resolve(here, "..", "www");
const skip = new Set(["native", "supabase", ".git", ".github", "README.md", ".nojekyll", "sw.js", "widget-betik.js", "widget-govde.js", "bildirim-anahtari.html"]);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
let n = 0;
for (const name of fs.readdirSync(root)) {
  if (skip.has(name) || name.startsWith(".")) continue;
  fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });
  n++;
}
console.log(`web dosyaları kopyalandı: ${n} öğe -> ${path.relative(process.cwd(), out) || out}`);

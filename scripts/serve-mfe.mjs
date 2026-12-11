// npm run ui: serves the shell (:4300) and each micro-frontend from its own origin (:4301, :4302), like separate deployments.
// TypeScript is transpiled on the fly with esbuild. No bundler, no framework: the composition is the lesson.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, resolve } from "node:path";
import { transform } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const sites = [
  { port: 4300, dir: "apps/shell", publicDir: "apps/shell/public", name: "shell" },
  { port: 4301, dir: "apps/mfe-answer", name: "mfe-answer (Panel team)" },
  { port: 4302, dir: "apps/mfe-approvals", name: "mfe-approvals (Care Operations)" },
];
const types = { ".html": "text/html", ".json": "application/json", ".js": "text/javascript", ".ts": "text/javascript" };

for (const s of sites) {
  createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path === "/") path = "/index.html";
    // the shell's own code may import shared files from apps/shell/src; remotes import types only
    const candidates = [s.publicDir && join(root, s.publicDir, path), join(root, s.dir, path), join(root, "apps", path)].filter(Boolean);
    for (const file of candidates) {
      if (!file.startsWith(root)) continue;
      try {
        let body = await readFile(file, "utf8");
        if (extname(file) === ".ts") body = (await transform(body, { loader: "ts", format: "esm" })).code.replace(/from "(\.\.?\/[^"]+)\.js"/g, 'from "$1.ts"');
        res.writeHead(200, { "content-type": types[extname(file)] ?? "text/plain", "access-control-allow-origin": "*", "cache-control": "no-store" });
        return res.end(body);
      } catch {}
    }
    res.writeHead(404, { "access-control-allow-origin": "*" }); res.end("not found");
  }).listen(s.port, "127.0.0.1", () => console.log(`${s.name.padEnd(34)} http://localhost:${s.port}`));
}
console.log("Open http://localhost:4300 · the gateway must be running for answers (npm run up)");

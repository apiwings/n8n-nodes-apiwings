// Icons and codex files next to the compiled nodes (n8n reads them from dist)
const { cpSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const dir = join(__dirname, "..", "src", "nodes", "ApiWings");
for (const f of readdirSync(dir)) {
  if (f.endsWith(".svg") || f.endsWith(".json")) cpSync(join(dir, f), join(__dirname, "..", "dist", "nodes", "ApiWings", f));
}

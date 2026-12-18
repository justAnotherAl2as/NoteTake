// Writes latest.json, the file installed copies of NoteTake check for updates.
// Usage: node scripts/latest-json.mjs <version> <setup.exe> <out.json> [base url] [notes]
// The .sig file next to the installer is made by `npm run tauri build` with the signing key set.
import fs from "node:fs";
import path from "node:path";

const [version, installer, out, base, notes] = process.argv.slice(2);
if (!version || !installer || !out) {
  console.error("Usage: node scripts/latest-json.mjs <version> <setup.exe> <out.json> [base url] [notes]");
  process.exit(1);
}
const url = `${base || `https://github.com/justAnotherAl2as/NoteTake/releases/download/v${version}`}/${path.basename(installer)}`;
const latest = {
  version,
  notes: notes ?? `NoteTake ${version}`,
  pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": { signature: fs.readFileSync(`${installer}.sig`, "utf8").trim(), url } },
};
fs.writeFileSync(out, JSON.stringify(latest, null, 2) + "\n");
console.log(`Wrote ${out} for ${version}: ${url}`);

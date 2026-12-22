// Copies the built web editor into the WebNoteTake repo folder, which GitHub Pages serves.
// Usage: node scripts/publish-web.mjs <WebNoteTake folder>
// Build first with `npm run build:web` in app/. Then commit and push the WebNoteTake folder.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2];
const dist = path.join(root, "app", "dist-web");
if (!target) throw new Error("Usage: node scripts/publish-web.mjs <WebNoteTake folder>");
if (!fs.existsSync(path.join(dist, "index.html"))) throw new Error("Build the web editor first: npm run build:web in app/");
// Everything in the target is deleted, so make sure it is the right repo.
const gitConfig = path.join(target, ".git", "config");
if (!fs.existsSync(gitConfig) || !/\/WebNoteTake(\.git)?\s*$/m.test(fs.readFileSync(gitConfig, "utf8"))) {
  throw new Error(`${target} is not the WebNoteTake repo. Refusing to replace its files.`);
}
const { version } = JSON.parse(fs.readFileSync(path.join(root, "app", "package.json"), "utf8"));

// Everything is replaced except the repo itself, so files of older builds don't pile up.
for (const name of fs.readdirSync(target)) {
  if (name !== ".git") fs.rmSync(path.join(target, name), { recursive: true, force: true });
}
// GitHub Pages is set to "GitHub Actions", so this workflow publishes each push. GitHub's built-in
// "Deploy from a branch" workflow used actions that still targeted Node 20. When a newer major version of an
// action comes out, update it here and check that its action.yml says `using: node24` or newer.
fs.mkdirSync(path.join(target, ".github", "workflows"), { recursive: true });
fs.writeFileSync(path.join(target, ".github", "workflows", "pages.yml"), `name: Publish to GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: false
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/configure-pages@v6
      - uses: actions/upload-pages-artifact@v5
        with:
          path: .
      - id: deployment
        uses: actions/deploy-pages@v5
`);
fs.cpSync(dist, target, { recursive: true });
fs.copyFileSync(path.join(root, "LICENSE"), path.join(target, "LICENSE"));
fs.copyFileSync(path.join(root, "NOTICE"), path.join(target, "NOTICE"));
fs.writeFileSync(path.join(target, ".nojekyll"), ""); // Serve the files as they are.
fs.writeFileSync(path.join(target, "README.md"), `# NoteTake web editor

The browser version of [NoteTake](https://github.com/justAnotherAl2as/NoteTake): **https://justanotheral2as.github.io/WebNoteTake/**

Nothing is saved: notes are gone when the tab closes. To keep a note, open the **⋯** menu next to it in the note list and choose **Download**. That saves it as a \`.notetake\` file. **Import note…** opens it again here or in the Windows app.

This repo only holds the built files of NoteTake ${version}. The source code, the issue tracker and the Windows app are in the [NoteTake repo](https://github.com/justAnotherAl2as/NoteTake). Don't edit the files here: they are replaced by \`scripts/publish-web.mjs\` there.

Licence: GNU AGPL 3.0 with an author-credit term, see \`LICENSE\` and \`NOTICE\`.
`);
console.log(`Copied NoteTake ${version} web editor to ${target}`);

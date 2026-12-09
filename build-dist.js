// Build a portable, single-file copy of the game for direct local opening.
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

html = html.replace(/url\('assets\/([^']+)'\)/g, (_, filename) => {
  const bytes = fs.readFileSync(path.join(root, 'assets', filename));
  return `url('data:image/webp;base64,${bytes.toString('base64')}')`;
});

for (const file of ['data.js', 'game.js']) {
  const code = fs.readFileSync(path.join(root, file), 'utf8');
  html = html.replace(`<script src="${file}"></script>`, `<script>\n${code}\n</script>`);
}

fs.mkdirSync(path.join(root, 'dist', 'hollow-deep'), {recursive: true});
fs.writeFileSync(path.join(root, 'dist', 'hollow-deep', 'index.html'), html);
console.log(`Built dist/hollow-deep/index.html (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MiB)`);

const dice = fs.readFileSync(path.join(root, 'dice', 'index.html'), 'utf8').replace(/url\('\.\.\/assets\/([^']+)'\)/g, (_, filename) => {
  const bytes = fs.readFileSync(path.join(root, 'assets', filename));
  return `url('data:image/webp;base64,${bytes.toString('base64')}')`;
});
fs.mkdirSync(path.join(root, 'dist', 'dice'), {recursive: true});
fs.writeFileSync(path.join(root, 'dist', 'index.html'), dice);
fs.writeFileSync(path.join(root, 'dist', 'dice', 'index.html'), dice);
console.log(`Built dist/index.html and dist/dice/index.html (${(Buffer.byteLength(dice) / 1024).toFixed(0)} KiB each)`);

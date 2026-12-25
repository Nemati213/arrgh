'use strict';
// Склеивает page.html, game.js и ui.js в один index.html, чтобы он открывался без сервера.
const fs = require('node:fs');
const path = require('node:path');

const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
function build() {
  return read('page.html').replace(/<script src="([\w.]+)"><\/script>/g, (_, name) => `<script>\n${read(name)}</script>`)
    .replace('<html lang="ru">', '<!-- Собрано из page.html, game.js и ui.js. Править их, потом node prototype/build.js -->\n<html lang="ru">');
}
if (require.main === module) fs.writeFileSync(path.join(__dirname, 'index.html'), build());
module.exports = { build, read };

// Joins src into one file that runs anywhere, even opened straight from disk: node build.js
const fs = require('fs'), path = require('path'), src = f => path.join(__dirname, 'src', f);
const code = ['engine.js', 'art.js', 'sound.js', 'game.js'].map(f => fs.readFileSync(src(f), 'utf8')).join('\n');
const page = fs.readFileSync(src('page.html'), 'utf8').replace('/*FONT*/', () => fs.readFileSync(src('oxanium.woff2'), 'base64')).replace('/*CODE*/', () => code);
fs.writeFileSync(path.join(__dirname, 'docs/index.html'), page);
console.log('docs/index.html', Math.round(page.length / 1024) + ' KB');

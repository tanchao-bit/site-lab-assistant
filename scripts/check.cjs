'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));

function checkTree(folder, expectedVersion) {
  const base = path.join(root, folder);
  const manifest = json(path.join(base, 'manifest.json'));
  assert.equal(manifest.version.name, expectedVersion);
  const source = read(path.join(base, 'assets/catalog.js'));
  const { categories, tools } = JSON.parse(
    source.trim().replace(/^window\.APP_CATALOG\s*=\s*/, '').replace(/;$/, '')
  );
  assert.equal(categories.length, 14);
  assert.equal(tools.length, 48);
  assert.equal(new Set(tools.map(t => t.id)).size, tools.length);
  assert.deepEqual(categories.flatMap(c => c.tools).sort(), tools.map(t => t.id).sort());

  function localFile(parent, relative) {
    const file = path.resolve(parent, relative);
    assert(file.startsWith(base + path.sep), file);
    assert(fs.existsSync(file) && fs.statSync(file).isFile(), file);
    return file;
  }

  const pages = new Set([localFile(base, manifest.launch_path)]);
  for (const tool of tools) {
    assert(categories.some(c => c.id === tool.category && c.tools.includes(tool.id)), tool.name);
    pages.add(localFile(base, tool.path));
  }
  let links = 0;
  for (const file of pages) {
    const html = read(file).replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1</script>');
    for (const [, url] of html.matchAll(/(?:src|href)=["']([^"']+)["']/gi)) {
      if (/^(?:[a-z]+:|\/\/|#|\{|\$)/i.test(url) || url.includes('$' + '{') || url.includes("'+")) continue;
      const target = decodeURI(url.split(/[?#]/)[0]);
      if (target) {
        localFile(path.dirname(file), target);
        links++;
      }
    }
  }
  console.log(folder, expectedVersion, categories.length, '个分类，', tools.length, '个工具，', links, '个本地引用');
}

checkTree('app', json(path.join(root, 'desktop/package.json')).version);
checkTree('mobile', '1.2.3');
const map = json(path.join(root, 'mobile-path-map.json'));
const paths = Object.values(map);
assert.equal(new Set(paths).size, paths.length);
for (const file of paths) {
  assert(fs.statSync(path.join(root, 'mobile', file)).isFile(), file);
}
console.log('移动端路径检查通过，共', paths.length, '个文件。');

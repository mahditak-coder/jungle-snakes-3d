import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PUBLIC = path.join(ROOT, 'public');

test('every local asset referenced by index.html exists', () => {
  const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 2);
  for (const ref of refs) assert.ok(fs.existsSync(path.join(PUBLIC, ref)), `missing asset: ${ref}`);
});

test('main entry imports only existing modules', () => {
  const main = fs.readFileSync(path.join(PUBLIC, 'js', 'main.mjs'), 'utf8');
  const imports = [...main.matchAll(/from\s+'\.\/([^']+)'/g)].map((m) => m[1]);
  assert.ok(imports.includes('logic.mjs'));
  assert.ok(imports.includes('scene.mjs'));
  assert.ok(imports.includes('audio.mjs'));
  for (const ref of imports) assert.ok(fs.existsSync(path.join(PUBLIC, 'js', ref)), `missing module: ${ref}`);
});

test('the game is offline and dependency-free', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(packageJson.dependencies, undefined);
  assert.equal(packageJson.devDependencies, undefined);
  for (const file of fs.readdirSync(path.join(PUBLIC, 'js'))) {
    const code = fs.readFileSync(path.join(PUBLIC, 'js', file), 'utf8');
    assert.equal(/fetch\s*\(|XMLHttpRequest|https?:\/\//.test(code), false, `network usage in ${file}`);
  }
});

test('the board defines exactly ten snakes and ten ladders', async () => {
  const { SNAKES, LADDERS } = await import('../../public/js/logic.mjs');
  assert.equal(Object.keys(SNAKES).length, 10);
  assert.equal(Object.keys(LADDERS).length, 10);
});

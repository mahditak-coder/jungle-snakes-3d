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

test('the animated Fox asset is a valid GLB with skins and the clips we play', () => {
  const buffer = fs.readFileSync(path.join(PUBLIC, 'assets', 'models', 'Fox.glb'));
  assert.equal(buffer.toString('utf8', 0, 4), 'glTF');
  const jsonLength = buffer.readUInt32LE(12);
  const json = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength));
  const animationNames = (json.animations || []).map((animation) => animation.name);
  for (const clip of ['Survey', 'Walk', 'Run']) assert.ok(animationNames.includes(clip), `missing clip ${clip}`);
  assert.ok((json.skins || []).length >= 1, 'the model must be skinned');
  assert.ok((json.meshes || []).length >= 1);
});

test('the GLTF loader modules are vendored', () => {
  for (const file of ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js']) {
    assert.ok(fs.existsSync(path.join(PUBLIC, 'vendor', file)), `missing ${file}`);
  }
  const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  assert.match(html, /"three"\s*:\s*"\.\/vendor\/three\.module\.min\.js"/, 'import map for bare "three" is required');
});

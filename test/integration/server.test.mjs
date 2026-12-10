import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '../..');

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function request(port, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method: 'GET' }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') })
      );
    });
    req.on('error', reject);
    req.end();
  });
}

async function waitForServer(port) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const res = await request(port, '/');
      if (res.status === 200) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('static server did not become reachable');
}

test('static server serves the game and hardens path handling', async (t) => {
  // Sibling directory that must never be reachable through the public root.
  const sibling = path.join(ROOT, 'public-evil');
  fs.mkdirSync(sibling, { recursive: true });
  fs.writeFileSync(path.join(sibling, 'secret.txt'), 'top-secret');

  const port = await freePort();
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  t.after(() => {
    child.kill();
    fs.rmSync(sibling, { recursive: true, force: true });
  });

  await waitForServer(port);

  const index = await request(port, '/');
  assert.equal(index.status, 200);
  assert.match(index.headers['content-type'], /text\/html/);
  assert.match(index.body, /<html/i);

  const three = await request(port, '/vendor/three.module.min.js');
  assert.equal(three.status, 200);
  assert.match(three.headers['content-type'], /javascript/);

  const missing = await request(port, '/does-not-exist.css');
  assert.equal(missing.status, 404);

  // Encoded traversal towards a sibling of the public root must be forbidden.
  // `..%2f` matters: the URL parser keeps it as one segment, and decoding
  // happens afterwards, so `path.join` resolves it to the sibling directory.
  const traversal = await request(port, '/..%2fpublic-evil/secret.txt');
  assert.equal(traversal.status, 403);
  assert.notEqual(traversal.body, 'top-secret');

  // A malformed percent-encoding must yield 400 instead of crashing the server.
  const malformed = await request(port, '/%');
  assert.equal(malformed.status, 400);

  // A NUL byte decoded from the URL must be rejected before touching the filesystem.
  const nullByte = await request(port, '/%00');
  assert.equal(nullByte.status, 403);

  // The server must still answer after the hostile requests above.
  const again = await request(port, '/');
  assert.equal(again.status, 200);
});

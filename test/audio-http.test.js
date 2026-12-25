import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadMap } from '../game.js';
import { makeServer } from '../server.js';

function requestAudio(server, method, range) {
  const request = { url: '/assets/Gruen.wav', method, headers: { range } };
  return new Promise(resolve => {
    server.emit('request', request, {
      setHeader() {},
      writeHead(status, headers) {
        return { end: body => resolve({ status, headers, body }) };
      },
    });
  });
}

test('warning audio serves the byte range Safari requests before starting playback', async t => {
  const server = await makeServer({ map: loadMap({ width: 32, height: 20 }) });
  t.after(() => { server.close(); });
  const file = await readFile(new URL('../public/assets/Gruen.wav', import.meta.url));
  const [probe, suffix, head, unsatisfiable] = await Promise.all([
    requestAudio(server, 'GET', 'bytes=0-1'),
    requestAudio(server, 'GET', 'bytes=-8'),
    requestAudio(server, 'HEAD'),
    requestAudio(server, 'GET', `bytes=${file.length}-`),
  ]);
  assert.equal(probe.status, 206);
  assert.equal(probe.headers['Content-Range'], `bytes 0-1/${file.length}`);
  assert.equal(probe.headers['Content-Length'], 2);
  assert.equal(probe.headers['Content-Type'], 'audio/wav');
  assert.deepEqual(probe.body, file.subarray(0, 2));
  assert.equal(suffix.status, 206);
  assert.deepEqual(suffix.body, file.subarray(-8));
  assert.equal(head.status, 200);
  assert.equal(head.headers['Accept-Ranges'], 'bytes');
  assert.equal(head.headers['Content-Length'], file.length);
  assert.equal(head.body, undefined);
  assert.equal(unsatisfiable.status, 416);
  assert.equal(unsatisfiable.headers['Content-Range'], `bytes */${file.length}`);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { warningPattern } from '../companion/vibration-pattern.js';
import { pairFromFields, pairFromQR, pairRequest, readMessage } from '../companion/pairing.js';

test('A pairing QR and manual entry produce the same authenticated connection', () => {
  const values = { server: 'https://game-2-nachtwache.onrender.com', code: 'DEK24', player: 2, pin: '34ABXY' };
  const qr = 'nachtwache://haptik?' + new URLSearchParams(values);
  const config = pairFromQR(qr);
  assert.deepEqual(config, pairFromFields({ ...values, code: 'dek24', pin: '34abxy' }));
  assert.equal(config.endpoint, 'wss://game-2-nachtwache.onrender.com/live');
  assert.deepEqual(JSON.parse(pairRequest(config)), { type: 'pair-haptics', code: 'DEK24', player: 2, pin: '34ABXY' });
});

test('The companion rejects other invites, invalid pairing inputs and malformed warning states', () => {
  assert.throws(() => pairFromQR('https://game-2-nachtwache.onrender.com/geist?code=DEK24'));
  assert.throws(() => pairFromFields({ code: 'DEK24', player: 4, pin: '34ABXY' }));
  assert.throws(() => pairFromFields({ code: 'DEK24', player: 0, pin: '32' }));
  assert.equal(readMessage('bad json'), null);
  assert.equal(readMessage('{"type":"haptic-state","phase":"playing","level":4}'), null);
  assert.deepEqual(readMessage('{"type":"haptic-state","phase":"playing","level":2}'),
    { type: 'haptic-state', phase: 'playing', level: 2 });
});

test('The Expo Go launch manifest serves the matching iOS bundle', async () => {
  const { companionPreview } = await import('../companion-preview.js');
  const handle = await companionPreview();
  assert.ok(handle);
  function request(path, headers = {}) {
    const req = { method: 'GET', headers: { host: '127.0.0.1:3108', ...headers } };
    const res = {
      writeHead(status, responseHeaders) {
        this.status = status;
        this.headers = responseHeaders;
        return this;
      },
      end(body) { this.body = body; },
    };
    assert.equal(handle(req, res, new URL(path, 'http://127.0.0.1:3108')), true);
    assert.equal(res.status, 200);
    return res;
  }
  assert.match(request('/haptik-app').body, /In Expo Go öffnen/);
  const manifest = JSON.parse(request('/haptik-app?platform=ios').body);
  assert.match(manifest.runtimeVersion, /^exposdk:\d+\.0\.0$/);
  assert.equal(manifest.extra.expoClient.name, 'Nachtwache Haptik');
  const multipart = request('/haptik-app', { 'expo-platform': 'ios', accept: 'multipart/mixed' });
  assert.match(multipart.headers['Content-Type'], /^multipart\/mixed/);
  assert.match(multipart.body, /name="manifest"/);
  assert.match(multipart.body, new RegExp(manifest.id));
  const bundle = request(new URL(manifest.launchAsset.url).pathname).body;
  assert.ok(Buffer.isBuffer(bundle) && bundle.length > 100_000);
  assert.match(bundle.toString(), /Nachtwache Haptik/);
});

test('Strong warning and alarm pulses remain distinct without overlapping system vibrations', () => {
  const warning = warningPattern('system', 1);
  const alarm = warningPattern('system', 2);
  assert.equal(warning.secondAt, null);
  assert.ok(alarm.secondAt > warning.finishAfter);
  assert.ok(alarm.repeatAfter > alarm.finishAfter);
  assert.ok(warning.repeatAfter > warning.finishAfter);
  assert.ok(alarm.finishAfter > warningPattern('impact', 2).finishAfter);
});

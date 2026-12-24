import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const buildFolder = new URL('./companion/preview/', import.meta.url);

function manifestId(digest) {
  return digest.slice(0, 8) + '-' + digest.slice(8, 12) + '-4' + digest.slice(13, 16) +
    '-a' + digest.slice(17, 20) + '-' + digest.slice(20, 32);
}

export async function companionPreview(resolveInvite = () => undefined) {
  let bundle;
  let sdkVersion;
  try {
    bundle = await readFile(new URL('ios.jsbundle', buildFolder));
    ({ sdkVersion } = JSON.parse(await readFile(new URL('sdk.json', buildFolder), 'utf8')));
  } catch (problem) {
    if (problem.code === 'ENOENT') return null;
    throw problem;
  }

  const app = JSON.parse(await readFile(new URL('./companion/app.json', import.meta.url), 'utf8')).expo;
  const digest = createHash('sha256').update(bundle).digest('hex');
  const id = manifestId(digest);
  const createdAt = new Date().toISOString();
  const bundlePath = '/haptik-ios/' + digest + '.jsbundle';

  return function handler(req, res, url) {
    if (url.pathname === bundlePath) {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Content-Length': bundle.length,
        'Cache-Control': 'public, max-age=31536000, immutable',
      }).end(req.method === 'HEAD' ? undefined : bundle);
      return true;
    }
    if (url.pathname !== '/haptik-app') return false;

    let origin;
    try {
      origin = new URL(process.env.RENDER_EXTERNAL_URL || 'http://' + (req.headers.host || 'localhost'));
    } catch {
      res.writeHead(400).end();
      return true;
    }
    const deepLink = (origin.protocol === 'https:' ? 'exps://' : 'exp://') + origin.host + '/haptik-app?platform=ios';
    if (req.headers['expo-platform'] === 'ios' || url.searchParams.get('platform') === 'ios') {
      const code = url.searchParams.get('code');
      const player = url.searchParams.get('player');
      const ticket = url.searchParams.get('ticket');
      const invite = /^[2-9A-HJ-NP-Z]{5}$/.test(code ?? '') && /^[0-3]$/.test(player ?? '') &&
        /^[A-Za-z0-9_-]{20}$/.test(ticket ?? '') ? resolveInvite({ code, player: Number(player), ticket }) : undefined;
      const manifest = {
        id: invite ? manifestId(createHash('sha256').update(digest + ticket).digest('hex')) : id,
        createdAt: invite ? new Date().toISOString() : createdAt,
        runtimeVersion: 'exposdk:' + sdkVersion,
        launchAsset: { key: 'bundle', contentType: 'application/javascript', url: origin.origin + bundlePath },
        assets: [],
        metadata: {},
        extra: {
          eas: {},
          expoClient: { ...app, sdkVersion, platforms: ['ios'], hostUri: origin.host + '/haptik-app',
            ...(invite && { extra: { hapticPair: { ...invite, server: origin.origin } } }),
          },
          expoGo: { debuggerHost: origin.host, developer: { tool: 'expo-cli' },
            packagerOpts: { dev: false }, mainModuleName: 'node_modules/expo/AppEntry' },
          scopeKey: '@nachtwache/haptik',
        },
      };
      const body = JSON.stringify(manifest);
      const multipart = String(req.headers.accept ?? '').includes('multipart/mixed');
      const boundary = 'nachtwache-' + digest.slice(0, 20);
      const content = multipart
        ? '--' + boundary + '\r\nContent-Disposition: form-data; name="manifest"; filename="manifest"\r\n' +
          'Content-Type: application/json\r\n\r\n' + body + '\r\n--' + boundary + '--\r\n'
        : body;
      res.writeHead(200, {
        'Content-Type': multipart ? 'multipart/mixed; boundary=' + boundary : 'application/expo+json',
        'Cache-Control': 'no-store',
        'Expo-Protocol-Version': '0',
        'Expo-Sfv-Version': '0',
      }).end(req.method === 'HEAD' ? undefined : content);
      return true;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(
      req.method === 'HEAD' ? undefined : `<!doctype html><html lang="de"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1"><title>Nachtwache Haptik</title>
      <style>body{margin:0;padding:24px;color:#eff3fa;background:#0d1219;font:17px/1.5 system-ui}main{max-width:390px;margin:6vh auto}a{color:#ffd073}
      .launch{display:block;text-align:center;padding:12px;border-radius:10px;background:#ffd073;color:#0d1219;font-weight:800;text-decoration:none}</style>
      <main><h1>Nachtwache Haptik</h1><p>Öffne diese Seite am iPhone. Installiere zuerst <a href="https://apps.apple.com/app/expo-go/id982107779">Expo Go</a>.</p>
      <p><a class="launch" href="${deepLink}">In Expo Go öffnen</a></p>
      <p>Teste in der App „Warnung“ und „Alarm“. Scanne danach den Koppel-QR vom iPad.</p></main></html>`);
    return true;
  };
}

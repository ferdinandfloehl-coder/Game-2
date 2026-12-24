import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const dist = new URL('./dist/', import.meta.url);
const preview = new URL('./preview/', import.meta.url);
const metadata = JSON.parse(await readFile(new URL('metadata.json', dist), 'utf8'));
const ios = metadata.fileMetadata.ios;
if (!ios?.bundle.endsWith('.js') || ios.assets.length) {
  throw new Error('Das Vorschaupaket braucht ein iOS-JavaScript-Bundle ohne zusätzliche Assets.');
}
const { version } = JSON.parse(await readFile(new URL('./node_modules/expo/package.json', import.meta.url), 'utf8'));
await mkdir(preview, { recursive: true });
await copyFile(new URL(ios.bundle, dist), new URL('ios.jsbundle', preview));
await writeFile(new URL('sdk.json', preview), JSON.stringify({ sdkVersion: version.split('.')[0] + '.0.0' }) + '\n');

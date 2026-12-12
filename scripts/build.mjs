import { build } from 'esbuild';
import { cp, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const entries = [
  ['src/studio-ui.mjs', 'development-studio.mjs'],
  ['src/firmware-ide.mjs', 'firmware-ide.mjs'],
  ['src/field-scene.mjs', 'field-scene.mjs'],
  ['src/circuit-interpreter.mjs', 'circuit-interpreter.mjs'],
];
const packages = new Map([['tailwindcss', 'node_modules/tailwindcss']]);

for (const [entry, output] of entries) {
  const result = await build({
    entryPoints: [entry], outfile: output, bundle: true, minify: true,
    target: 'es2022', format: 'esm', metafile: true, legalComments: 'eof',
  });
  if (output === 'field-scene.mjs') {
    const source = await readFile(output, 'utf8');
    await writeFile(output, source.replace(/[ \t]+$/gm, ''));
  }
  for (const input of Object.keys(result.metafile.inputs)) {
    const parts = input.split('/');
    const start = parts.lastIndexOf('node_modules') + 1;
    if (start === 0) continue;
    const end = start + (parts[start].startsWith('@') ? 2 : 1);
    packages.set(parts.slice(start, end).join('/'), parts.slice(0, end).join('/'));
  }
}

await cp('node_modules/blockly/media', 'vendor/blockly', { recursive: true });
const notices = [];
for (const name of [...packages.keys()].sort()) {
  const dir = packages.get(name);
  const pkg = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
  const info = [name + ' ' + pkg.version + ' (' + pkg.license + ')'];
  const names = (await readdir(dir)).filter(file => /^(licen[cs]e|copying|notice)(\..*)?$/i.test(file));
  for (const file of names.sort()) info.push((await readFile(path.join(dir, file), 'utf8')).trim());
  notices.push(info.join('\n\n'));
}
await writeFile('THIRD_PARTY.txt', notices.join('\n\n' + '='.repeat(72) + '\n\n') + '\n');

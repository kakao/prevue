import { build } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { moduleStyles, pageStyles } from './chunk-names.mjs';

export async function localPages(source, folder) {
  const read = name => readFile(join(folder, name), 'utf8');
  const inline = text => text.replace(/<\/script/gi, '<\\/script');
  const font = (await readFile(join(folder, 'fonts/PretendardVariable.woff2'))).toString('base64');
  const logo = (await readFile(join(folder, 'prevue.svg'))).toString('base64');
  const icon = 'data:image/svg+xml;base64,' + logo;
  const strings = JSON.stringify({ en: JSON.parse(await read('strings/en.json')), ko: JSON.parse(await read('strings/ko.json')) });
  const settings = '<script id="prevue-access" type="application/json">__PREVUE_ACCESS__</script>';
  for (const [name, template, entry] of [['viewer', 'index.html', 'main.tsx'], ['prepare', 'prepare.html', 'preparation/entry-start.ts']]) {
    const result = await build({
      root: source, configFile: false, publicDir: false, logLevel: 'warn',
      build: { write: false, target: 'es2022', minify: true, lib: { entry: join(source, 'src', entry), formats: ['es'], cssFileName: moduleStyles } },
      define: { 'process.env.NODE_ENV': '"production"' },
    });
    const output = (Array.isArray(result) ? result : [result]).flatMap(r => r.output);
    const chunks = output.filter(o => o.type === 'chunk');
    const modules = output.find(o => o.type === 'asset' && o.fileName === `${moduleStyles}.css`);
    if (!modules || output.length !== 2 || chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length) {
      throw Error(`${template} must bundle one script and one stylesheet without external imports`);
    }
    const page = await read(template);
    const sheets = pageStyles(template, page);
    const css = (await Promise.all(sheets.map(path => path === modules.fileName ? modules.source : read(path))))
      .join('\n').replace('fonts/PretendardVariable.woff2', 'data:font/woff2;base64,' + font);
    const script = inline(chunks[0].code.replaceAll('prevue.svg', icon));
    const html = page.replace(/<link [^>]*>/g, '').replace(/<script type="module" src="[^"]+"><\/script>/g, '')
      .replace('<head>', () => `<head><meta charset="utf-8"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src http://127.0.0.1:*; base-uri 'none'; form-action 'none'">
${settings}<script>globalThis.prevueStrings=${inline(strings)}</script><link rel="icon" href="${icon}"><style>${css}</style>`)
      .replace('</body>', () => `<script type="module">${script}</script></body>`);
    await writeFile(join(folder, 'local-' + name + '.html'), html);
  }
}

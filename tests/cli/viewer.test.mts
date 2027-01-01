import assert from 'node:assert/strict';
import { globSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { DomUtils, parseDocument } from 'htmlparser2';

const root = join(import.meta.dirname, '../..');
const source = join(root, 'src/clients/viewer');
const output = join(root, 'build/plugin/viewer');
const strings = join(source, 'assets/strings');
const read = (path: string) => readFileSync(path, 'utf8');
type Dictionary = Record<string, string>;

function slots(text: string) {
  return [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
}

function mismatches(en: Dictionary, other: Dictionary) {
  const keys = [...new Set([...Object.keys(en), ...Object.keys(other)])].sort();
  const both = (key: string) => Object.hasOwn(en, key) && Object.hasOwn(other, key);
  return {
    missing: keys.filter(key => !both(key) && !(key.endsWith('.one') && both(key.slice(0, -4)))),
    slots: keys.filter(key => both(key) && slots(en[key]).join() !== slots(other[key]).join()),
  };
}

test('every language and singular form supplies the English keys and placeholders', () => {
  const languages = globSync('*.json', { cwd: strings }).map(path => basename(path, '.json')).sort();
  assert.ok(languages.length > 1);
  const dictionary = (lang: string): Dictionary => JSON.parse(read(join(strings, lang + '.json')));
  const english = dictionary('en');
  for (const lang of languages) {
    const words = dictionary(lang);
    assert.deepEqual(mismatches(english, words), { missing: [], slots: [] }, lang);
    for (const key of Object.keys(words).filter(name => name.endsWith('.one'))) {
      const original = slots(words[key.slice(0, -4)]);
      assert.ok(original.includes('n'), lang + ' ' + key);
      assert.deepEqual(slots(words[key]), original);
    }
  }
  assert.deepEqual(mismatches({ a: 'x', b: '{n}', 'b.one': '{n}', 'c.one': 'x' }, { b: '{m}' }),
    { missing: ['a', 'c.one'], slots: ['b'] });
  const runtime = read(join(source, 'src/app/runtime/strings.ts'));
  const declared = /const LANGUAGES = \[([^\]]*)\]/.exec(runtime)![1];
  assert.deepEqual([...declared.matchAll(/"(\w+)"/g)].map(match => match[1]).sort(), languages);
  assert.match(runtime, /: "en";/);
});

function page(name: string) {
  const dom = parseDocument(read(join(output, name)));
  const styles = DomUtils.getElementsByTagName('link', dom).filter(element =>
    element.attribs.rel?.toLowerCase().split(/\s+/).includes('stylesheet')).map(element => element.attribs.href);
  return { dom, styles };
}

test('the viewer mounts overlays at runtime and uses the preparation wordmark', () => {
  const local = read(join(output, 'local-prepare.html'));
  assert.match(local, /data:font\/woff2;base64,/);
  assert.doesNotMatch(local, /type="module" src=/);
  const { dom } = page('index.html');
  const viewer = DomUtils.getElementById('viewer', dom)!;
  assert.equal(viewer.parent, DomUtils.getElementsByTagName('body', dom)[0]);
  assert.equal(DomUtils.getElementById('bar', dom)?.parent, viewer);
  assert.equal(DomUtils.getElementById('chooser', dom), null);
  const glyph = /function Glyph.*?<\/svg>/s.exec(read(join(source, 'src/shared/ui/Glyph.tsx')))![0];
  const brand = /<span class="brand".*?<\/svg>/s.exec(read(join(output, 'index.html')))![0];
  const shape = (svg: string) => ['viewBox', 'points', ' d', 'opacity', '(?:stroke-width|strokeWidth)']
    .map(key => [...svg.matchAll(new RegExp(key + '="([^"]+)"', 'g'))].map(match => match[1]));
  assert.deepEqual(shape(brand), shape(glyph));
});

test('each page loads nonempty stylesheets in order and has a single module entry', () => {
  for (const name of ['prepare.html', 'index.html']) {
    const { dom, styles } = page(name);
    assert.deepEqual(styles, ['tokens.css', ...(name === 'index.html' ? ['style.css', 'resize.css'] : []),
      'preparation.css', 'modules.css']);
    for (const sheet of styles) assert.ok(statSync(join(output, sheet)).size > 0);
    const scripts = DomUtils.getElementsByTagName('script', dom);
    assert.equal(scripts.filter(script => script.attribs.type?.trim().toLowerCase() === 'module').length, 1);
    for (const script of scripts) if (!('src' in script.attribs)) assert.doesNotMatch(DomUtils.textContent(script), /import\s*\(/);
  }
});

test('viewer styles cannot reach preparation classes or ids', () => {
  const dir = join(source, 'src/pages/preparation');
  const markup = globSync('*.tsx', { cwd: dir }).map(file => read(join(dir, file))).join('\n');
  const names = new Set([...markup.matchAll(/\b(className|id)="([^"]+)"/g)].flatMap(([, attr, values]) =>
    values.split(/\s+/).filter(Boolean).map(name => (attr === 'id' ? '#' : '.') + name)));
  assert.ok(names.size);
  for (const sheet of page('index.html').styles.filter(name => name !== 'preparation.css')) {
    const css = read(join(output, sheet)).replace(/\/\*.*?\*\//gs, '');
    for (const [, selector] of css.matchAll(/([^{};]+)\{/g)) {
      for (const name of selector.match(/[.#][\w-]+/g) ?? []) assert.ok(!names.has(name), sheet + ': ' + selector);
    }
  }
});

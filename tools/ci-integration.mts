import { globSync, readFileSync } from 'node:fs';
import { SaxesParser } from 'saxes';

export function shardTests(config: string, shard: string, count: number, source: string) {
  const shards = new Map<string, string[]>();
  for (const line of config.trim().split('\n')) {
    const [key, value, extra] = line.split(':').map((part) => part.trim());
    if (!key || !value || extra !== undefined || shards.has(key)) throw Error('Invalid shard: ' + line);
    shards.set(key, value.split(/\s+/));
  }
  const rest = [...shards].filter(([, classes]) => classes.length === 1 && classes[0] === '*');
  if (rest.length !== 1) throw Error("Exactly one shard must be '*'");
  if (shards.size !== count || !shards.has(shard)) throw Error('Matrix shards must match SHARDS keys');
  const declared = new Set(
    [...source.matchAll(/^(?:internal |open )*class (\w+IntegrationTest)\b/gm)].map((match) => match[1]),
  );
  const named = [...shards].filter(([key]) => key !== rest[0][0]).flatMap(([, classes]) => classes);
  if (named.length !== new Set(named).size || named.some((name) => !declared.has(name))) {
    throw Error('Named shards must contain unique declared test classes: ' + named.join(', '));
  }
  const classes =
    shard === rest[0][0] ? [...declared].filter((name) => !named.includes(name)).sort() : shards.get(shard)!;
  if (!classes.length) throw Error('No tests for shard ' + shard);
  return classes.map((name) => '--tests prevue.server.' + name).join(' ');
}

export function newest(xml: string) {
  const parser = new SaxesParser();
  let version = '',
    current = '';
  parser.on('opentag', () => {
    current = '';
  });
  parser.on('text', (text) => {
    current += text;
  });
  parser.on('closetag', (tag) => {
    if (tag.name === 'version' && /^\d{4}\.\d\d\.\d\d$/.test(current) && current > version) version = current;
  });
  parser.write(xml).close();
  if (!version) throw Error('No YYYY.MM.NN version in metadata');
  return version;
}

if (import.meta.main) {
  const { SHARD, SHARDS, SHARD_COUNT, ARTIFACT } = process.env;
  if (process.argv[2] === 'shard') {
    const source = globSync('src/server/app/src/integrationTest/kotlin/**/*.kt')
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    console.log('tests=' + shardTests(SHARDS!, SHARD!, Number(SHARD_COUNT), source));
  } else if (process.argv[2] === 'bom' && ARTIFACT && /^compose-bom(?:-alpha)?$/.test(ARTIFACT)) {
    const response = await fetch(
      'https://dl.google.com/android/maven2/androidx/compose/' + ARTIFACT + '/maven-metadata.xml',
      { signal: AbortSignal.timeout(60000) },
    );
    if (!response.ok) throw Error('Cannot read ' + ARTIFACT + ' metadata: ' + response.status);
    console.log('coordinate=androidx.compose:' + ARTIFACT + ':' + newest(await response.text()));
  } else throw Error('usage: node tools/ci-integration.mts shard | bom');
}

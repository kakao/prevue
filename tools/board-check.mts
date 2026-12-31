import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { Bench } from './nfr_bench.mts';

const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 12);
type Card = { image?: string; index: number };
type Picture = Awaited<ReturnType<Check['board']>>;
export class Check extends Bench {
  results: boolean[] = [];
  async board(target = this.file) {
    const off = this.offset();
    const { code, out } = await this.request('wait', { files: [target], timeout: 90 });
    const cards = new Map<number, string>();
    if (!code) for (const c of (JSON.parse(out).cards as Card[]) ?? []) if (c.image) cards.set(c.index, sha(c.image));
    if (!cards.size) throw Error(`wait 실패(${code}): ${out.slice(0, 600)}`);
    const lines = this.reload(off);
    return {
      cards,
      lines,
      hot: lines.some((line) => line.trimEnd().endsWith(this.a.resource ? ' resources' : ' literals')),
      stale: JSON.parse(out).stale ?? {},
    };
  }
  async focus(index: number) {
    const by = this.a.resource ? 'resource-check' : 'literal-check';
    const result = await this.post('/focus', { index, by, on: true });
    try {
      return sha(result.image);
    } finally {
      await this.post('/focus', { index, by, off: true });
    }
  }
  check(name: string, ok: boolean, detail = '') {
    this.results.push(ok);
    console.log((ok ? '통과 ' : '실패 ') + name + (detail ? '  ' + detail : ''));
  }
  compare(name: string, x: Picture, y: Picture, different = false, requireHot = false) {
    const indexes = [...x.cards.keys()].filter((k) => x.cards.get(k) !== y.cards.get(k));
    this.check(
      name,
      (!requireHot || x.hot) && isDeepStrictEqual(x.cards, y.cards) !== different,
      `${x.cards.size}장 중 다른 장 ${JSON.stringify(indexes)}`
    );
  }
  finish() {
    console.log(`결과: ${this.results.filter(Boolean).length}/${this.results.length} 통과`);
    if (!this.results.every(Boolean)) process.exitCode = 1;
  }
}

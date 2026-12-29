import assert from 'node:assert/strict';
import { previewFilesExample, previewFilesReply } from './preview-files-contract.mjs';

let checked = 0;
const pass = name => console.log(`통과 ${++checked}: ${name}`);
const reply = change => {
  const copy = structuredClone(previewFilesExample);
  change?.(copy);
  return () => previewFilesReply('시험', copy);
};
const blames = (change, field, name) => {
  assert.throws(reply(change), error => error.message.startsWith('픽스처가 틀렸다 — 시험 의 /preview-files.json') && error.message.includes(field), name);
  pass(name);
};

assert.doesNotThrow(reply());
pass('계약 예제는 통과한다');
assert.doesNotThrow(reply(r => { r.files = []; r.composables = []; r.ready = false; }));
pass('빈 목록은 통과한다');
assert.doesNotThrow(reply(r => { r.files[1].shots = null; }));
pass('그린 장이 없는 파일은 통과한다');
blames(r => { delete r.files[0].functions; }, 'files[0].functions 빠짐', '빠진 필드를 이름으로 댄다');
blames(r => { r.files[1].old = []; }, 'files[1].old 은 계약에 없다', '계약에 없는 필드를 이름으로 댄다');
blames(r => { r.files[0].mtime = '1'; }, 'files[0].mtime 타입 string', '타입이 다른 필드를 이름으로 댄다');
blames(r => { r.files[0].functions = [1]; }, 'files[0].functions[0] 타입 number', '목록 안의 다른 타입을 자리로 댄다');
blames(r => { delete r.files[1].shots.front[0].image.url; }, 'files[1].shots.front[0].image.url 빠짐', '깊은 필드도 댄다');
blames(r => { delete r.composables; }, 'composables 빠짐', '최상위 필드도 댄다');
console.log(`완료: ${checked}개 검사`);

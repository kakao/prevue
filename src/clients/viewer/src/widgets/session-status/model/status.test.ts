import { describe, expect, it } from 'vitest';
import board from '../../../../../../server/app/src/test/contract/viewer.state.board.json';
import busy from '../../../../../../server/app/src/test/contract/viewer.state.busy.json';
import type { ViewerState } from '../../../entities/session';
import { statusOf } from './status';

const drawn = { ...board.example, timing: [{ label: 'first', ms: 400, text: '400 ms', head: true, over: false }] } as ViewerState;
const over = { ...drawn, timing: [{ label: 'first', ms: 9000, text: '9000 ms', head: true, over: true }] } as ViewerState;

describe('statusOf', () => {
  it('상태가 오기 전에는 알릴 것이 없다', () => {
    expect(statusOf(null, null)).toBe('none');
    expect(statusOf({ ...drawn, timing: [] }, null)).toBe('none');
  });

  it('바쁨 · 실패 · 기준 초과 · 정상 순으로 앞선다', () => {
    expect(statusOf(busy.example as ViewerState, null)).toBe('busy');
    expect(statusOf({ ...over, busy: true, error: 'boom' }, null)).toBe('busy');
    expect(statusOf({ ...over, error: 'boom' }, null)).toBe('error');
    expect(statusOf({ ...over, stale: [{ head: 'Cards.kt', why: [] }] }, null)).toBe('error');
    expect(statusOf(over, null)).toBe('over');
    expect(statusOf(drawn, null)).toBe('idle');
  });

  it('첫 그림이 빌드를 기다리는 동안은 실패로 표시하지 않는다', () => {
    const held = { ...drawn, board: { ...drawn.board!, groups: [] }, stale: [{ head: 'Gradle', why: [] }] };
    expect(statusOf(held, null)).toBe('none');
    expect(statusOf({ ...held, error: 'boom' }, null)).toBe('error');
    expect(statusOf(held, 'lost')).toBe('error');
  });

  it('연결 상태는 그려 둔 화면보다 앞선다', () => {
    expect(statusOf(drawn, 'restarting')).toBe('busy');
    expect(statusOf({ ...drawn, busy: true }, 'lost')).toBe('error');
    expect(statusOf(null, 'restarting')).toBe('busy');
  });
});

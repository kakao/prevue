import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect } from 'react';
import { DevicePosture } from '../../viewer-src/src/components/Dock';
import { Button, IconButton } from '../../viewer-src/src/components/Primitives';
import { ZoomControls } from '../../viewer-src/src/components/Workspace';
import { zoomView } from '../../viewer-src/src/workspace/view';
import { idleDock, WithView, WorkspaceBody } from '../../viewer-src/stories/workspace';
import { Picker, usePicked } from './picker';
import './type-state.css';

// 눌림 · 비활성 시안 — 조작 독과 기본 버튼에서 1 ~ 4 키로 바꿔 본다. 버튼을 꾹 눌러 눌림을 본다. 고르면 tokens.css 에 옮기고 이 폴더를 지운다.
const meta = { title: '시안/눌림 · 비활성' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const VARIANTS = [
  { key: 'now', name: '지금', why: '눌림은 ▶ 하나뿐이다. 비활성은 독 · 확대가 글자색만, 기본 버튼은 통째로 투명도 50%로 둘이 갈린다.' },
  { key: 'deep', name: '진해지는 바탕', why: '누르면 바탕이 켜짐보다 한 단 진해진다. 비활성은 흐린 글자 + 구분선 색 테두리, 바탕 없음.' },
  { key: 'sink', name: '눌려 들어감', why: '누르면 호버 바탕 그대로 .96 으로 작아진다. 비활성은 흐린 글자 + 옅은 채움, 테두리 없음.' },
  { key: 'both', name: '바탕 + 살짝 줄어듦', why: '누르면 진한 바탕에 .98 로 조금만 작아진다. 비활성은 더 흐린 글자 + 아주 옅은 테두리.' },
] as const;

function Row({ locked, title }: { locked: boolean; title: string }) {
  return <section className="ts-state-row">
    <h3>{title}</h3>
    <div className="ts-state-parts">
      <div className="panel story-dock"><DevicePosture dock={idleDock({ posture: true, foldable: true, locked })} /></div>
      {locked && <WithView store={zoomView} value={{ pct: 100, real: true, atFit: false, menu: false, disabled: true }}>
        <div className="panel story-dock"><ZoomControls /></div>
      </WithView>}
      <div className="ts-buttons">
        <Button variant="primary" disabled={locked}>Open</Button>
        <Button disabled={locked}>Copy path</Button>
        <Button variant="quiet" disabled={locked}>Fit</Button>
        <IconButton label="Help" disabled={locked}>?</IconButton>
      </div>
    </div>
  </section>;
}

function States() {
  const [current, setCurrent] = usePicked(VARIANTS.length);
  const variant = VARIANTS[current];
  useLayoutEffect(() => {
    document.documentElement.dataset.protoState = variant.key;
    return () => { delete document.documentElement.dataset.protoState; };
  }, [variant]);
  return <WorkspaceBody>
    <div className="ts-state">
      <p className="ts-why"><b>{variant.name}</b> — {variant.why}</p>
      <Row locked={false} title="쓸 수 있음 — 눌러 본다" />
      <Row locked title="잠김(비활성)" />
    </div>
    <Picker names={VARIANTS.map(v => v.name)} current={current} onPick={setCurrent} />
  </WorkspaceBody>;
}

export const DockAndButtons: Story = { name: '독 · 버튼', render: () => <States /> };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect } from 'react';
import '../../viewer-src/static/style.css';
import { PreviewBoard } from '../../viewer-src/src/components/PreviewBoard';
import { pearlBoard } from '../../viewer-src/stories/pearl';
import { Picker, usePicked } from './picker';
import './type-state.css';

// 작은 글자 세 단계 시안 — 보드 화면에서 1 ~ 4 키로 바꿔 본다. 고르면 tokens.css 에 옮기고 이 폴더를 지운다.
const meta = { title: '시안/작은 글자 위계' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const font = (weight: string, size: number, lh: number) => `var(--weight-${weight}) ${size}px/${lh} var(--font-sans)`;
type Scale = { name: string; why: string; label_medium?: string; label_small?: string; body_small?: string };
const VARIANTS: Scale[] = [
  { name: '지금', why: '세 단계 모두 12px. 중간 라벨만 500, 작은 라벨 · 작은 본문은 400으로 같다.' },
  { name: '굵기 계단', why: '모두 12px에 두고 굵기 600 · 500 · 400으로 가른다. 크기가 그대로라 자리가 출렁이지 않는다.',
    label_medium: font('semibold', 12, 1.25), label_small: font('medium', 12, 1.25), body_small: font('regular', 12, 1.625) },
  { name: '크기 계단', why: '중간 라벨 · 작은 본문을 13px로 올리고 작은 라벨만 12px에 남긴다. 굵기는 지금 그대로.',
    label_medium: font('medium', 13, 1.25), label_small: font('regular', 12, 1.25), body_small: font('regular', 13, 1.5) },
  { name: '본문 크게 · 라벨 굵게', why: '문장(작은 본문)은 13px로 읽기 쉽게, 라벨은 12px 안에서 600 · 400으로 가른다.',
    label_medium: font('semibold', 12, 1.25), label_small: font('regular', 12, 1.25), body_small: font('regular', 13, 1.5) },
];
const ROLES = ['label-medium', 'label-small', 'body-small'] as const;

function useScale(scale: Scale) {
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    for (const role of ROLES) {
      const value = scale[role.replace('-', '_') as keyof Scale];
      if (value) root.setProperty(`--type-${role}`, value); else root.removeProperty(`--type-${role}`);
    }
    return () => { for (const role of ROLES) root.removeProperty(`--type-${role}`); };
  }, [scale]);
}

function Specimen({ scale }: { scale: Scale }) {
  return <div className="ts-spec">
    <p className="ts-why"><b>{scale.name}</b> — {scale.why}</p>
    <div className="ts-roles">
      <div><code>label-medium</code><span style={{ font: 'var(--type-label-medium)' }}>그룹 머리 · 메뉴 제목 · Open</span></div>
      <div><code>label-small</code><span style={{ font: 'var(--type-label-small)' }}>360 × 640 dp · 파일 이름 · 3 previews</span></div>
      <div><code>body-small</code><span style={{ font: 'var(--type-body-small)' }}>렌더에 실패했어요. 소스를 고쳐 다시 저장하세요.</span></div>
    </div>
  </div>;
}

function Board() {
  const [current, setCurrent] = usePicked(VARIANTS.length);
  const scale = VARIANTS[current];
  useScale(scale);
  return <>
    <Specimen scale={scale} />
    <PreviewBoard board={pearlBoard} screen="board" />
    <Picker names={VARIANTS.map(v => v.name)} current={current} onPick={setCurrent} />
  </>;
}

export const OnBoard: Story = { name: '보드', render: () => <Board /> };

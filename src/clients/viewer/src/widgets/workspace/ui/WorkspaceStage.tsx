import { arcSegments, blurLayers, cameraSlots } from '../../../shared/lib/scene-parts';
import { memo } from 'react';
import type { DeviceInsets, Size } from '../../../entities/session';
import { useMessages } from '../../../shared/i18n/context';
import { InsetMarks, InsetOverlay } from './InsetOverlay';
import { WorkspaceLoading } from './WorkspaceLoading';

type StageProps = { deviceInsets?: DeviceInsets | null; size?: Size | null };

function useT() {
  const { phrase } = useMessages();
  return {
    tip: (key: string) => ({ 'data-t-data-tip': key, 'data-tip': phrase(key) }),
    label: (key: string) => ({ 'data-t-aria-label': key, 'aria-label': phrase(key) }),
  };
}

const cameras = Array.from({ length: cameraSlots }, (_, i) => <div className="cam" key={i} />);
const buttons = Array.from({ length: 5 }, (_, i) => <div className="btn" key={i} />);
const strips = Array.from({ length: 4 * (1 + arcSegments) }, (_, i) => <div className="strip" key={i} />);

function Face({ leaf, rear }: { leaf?: boolean; rear?: boolean }) {
  const screen = leaf || !rear;
  return <div className={rear ? 'face rear' : 'face front'}>
    <div className="gloss" /><div className="rim" />
    {screen && <div className="clip">
      <img className="ly old" alt="" /><div className="veil" /><img className="ly neu" alt="" />
      {leaf ? <>
        {Array.from({ length: blurLayers }, (_, i) => <div key={i} className="smear"><div className="unstretch"><img className="ly" alt="" /></div></div>)}
        <div className="smear" />
      </> : <div className="cast" />}
      {cameras}
    </div>}
    <div className="lit" />{screen && <div className="edge ring" />}<div className="home" />
  </div>;
}

const Unit = ({ id, hidden }: { id: string; hidden?: boolean }) => <div className="unit" id={id} hidden={hidden}>
  {buttons}
  <div className="shell" /><div className="home" /><div className="outline" />
  <div className="stage"><img className="ly l0" alt="" /><div className="veil" /><img className="ly l1" alt="" /><div className="crease" />{cameras}</div>
  <div className="tick t-top" /><div className="tick t-bot" />
</div>;

export function Ruler() {
  const t = useT();
  return <div className="ruler" id="ruler" hidden>
    <svg aria-hidden="true"><path className="ext" id="rlExt" /><path className="dim" id="rlDim" /></svg>
    <input className="rl-badge" id="rlW" type="text" inputMode="numeric" maxLength={4} {...t.label('size.w.label')} {...t.tip('size.w.tip')} />
    <input className="rl-badge" id="rlH" type="text" inputMode="numeric" maxLength={4} {...t.label('size.h.label')} {...t.tip('size.h.tip')} />
    <div className="rl-grip" id="rlGrip" {...t.label('size.grip.label')} {...t.tip('size.grip.tip')} />
  </div>;
}

export function ResizeScene(insets: StageProps) {
  return <div className="resize-scene" id="resizeScene" hidden>
    <Unit id="ua" /><Unit id="ub" hidden />
    <Ruler />
    <InsetMarks {...insets} />
    <div className="rig" id="rig" hidden>
      <div className="lift"><div className="space">
        <div className="plate" />
        <div className="slab base"><Face /><Face rear />{strips}</div>
        <div className="slab leaf"><Face leaf /><Face leaf rear />{strips}</div>
        <div className="spine" />
        <div className="crease" />
        <div className="tick r-top" /><div className="tick r-bot" />
        {buttons}
      </div></div>
    </div>
  </div>;
}

// 외부: WebKit 은 다시 붙인 img 의 옛 MJPEG 연결을 닫지 않는다
export function PreviewStage(insets: StageProps) {
  return <div className="stage" id="stage">
    <img id="shot" alt="preview" />
    <WorkspaceLoading />
    <InsetOverlay {...insets} />
    <div className="marks" id="marks" aria-hidden="true" /><div className="box" id="box" /><div className="box pick" id="pickBox" hidden />
  </div>;
}

export const WorkspaceStage = memo(function WorkspaceStage(insets: StageProps) {
  return <div className="wrap">
    <div className="resize-geometry" id="resizeGeometry"><ResizeScene {...insets} /><PreviewStage {...insets} /></div>
  </div>;
});

import { type ComponentProps, type ReactNode, type Ref } from 'react';
import { useMessages } from '../messages';

function useT() {
  const { phrase } = useMessages();
  return {
    text: (key: string) => ({ 'data-t': key, children: phrase(key) }),
    tip: (key: string) => ({ 'data-t-data-tip': key, 'data-tip': phrase(key) }),
    label: (key: string) => ({ 'data-t-aria-label': key, 'aria-label': phrase(key) }),
  };
}

const Unit = ({ id, hidden }: { id: string; hidden?: boolean }) => <div className="unit" id={id} hidden={hidden}>
  <div className="btn" /><div className="btn" /><div className="btn" /><div className="btn" /><div className="btn" />
  <div className="shell" /><div className="home" /><div className="outline" />
  <div className="stage"><img className="ly l0" alt="" /><div className="veil" /><img className="ly l1" alt="" /><div className="crease" /><div className="cam" /></div>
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

export function ResizeScene({ marks = insetMarksHost() }: { marks?: ReactNode }) {
  return <div className="resize-scene" id="resizeScene" hidden><div className="resize-geometry" id="resizeGeometry">
    <Unit id="ua" /><Unit id="ub" hidden />
    <Ruler />
    {marks}
    <div className="rig" id="rig" hidden>
      <div className="lift"><div className="space">
        <div className="plate" />
        <div className="slab base">
          <div className="face front"><div className="clip"><img className="ly old" alt="" /><div className="veil" /><img className="ly neu" alt="" /><div className="cast" /><div className="cam" /></div><div className="lit" /><div className="edge ring" /></div>
          <div className="face rear"><div className="lit" /></div>
        </div>
        <div className="slab leaf">
          <div className="face front"><div className="clip"><img className="ly old" alt="" /><div className="veil" /><img className="ly neu" alt="" /><div className="cam" /></div><div className="lit" /><div className="edge ring" /></div>
          <div className="face rear"><div className="clip"><img className="ly old" alt="" /><div className="veil" /><img className="ly neu" alt="" /><div className="cam" /></div><div className="lit" /><div className="edge ring" /></div>
        </div>
        <div className="spine" />
        <div className="crease" />
        <div className="tick r-top" /><div className="tick r-bot" />
      </div></div>
    </div>
  </div></div>;
}

export const loadingHost = (ref?: Ref<HTMLDivElement>, children?: ReactNode) =>
  <div className="workspace-loading" id="workspaceLoading" role="status" hidden ref={ref}>{children}</div>;
export const insetOverlayHost = (ref?: Ref<HTMLDivElement>, children?: ReactNode) =>
  <div className="inset-overlay" id="insetOverlay" aria-hidden="true" hidden ref={ref}>{children}</div>;
export const insetMarksHost = (ref?: Ref<HTMLDivElement>, children?: ReactNode) =>
  <div className="inset-marks" id="insetMarks" aria-hidden="true" hidden ref={ref}>{children}</div>;

function ControlGroup({ label, ...props }: ComponentProps<'div'> & { label: string }) {
  const t = useT();
  return <div role="group" {...t.label(label)} {...props} />;
}

export const systemUiHost = (ref?: Ref<HTMLDivElement>, children?: ReactNode) =>
  <ControlGroup className="sys-ui" id="sysUiCtl" label="systemUi.label" hidden ref={ref}>{children}</ControlGroup>;
export const zoomHost = (ref?: Ref<HTMLDivElement>, children?: ReactNode, hidden?: boolean) =>
  <ControlGroup className="zoom at-fit" id="zoomCtl" label="zoom.label" hidden={hidden} ref={ref}>{children}</ControlGroup>;

// 외부: WebKit 은 다시 붙인 img 의 옛 MJPEG 연결을 닫지 않는다
export function PreviewStage({ loading = loadingHost(), inset = insetOverlayHost() }: { loading?: ReactNode; inset?: ReactNode }) {
  return <div className="stage" id="stage">
    <img id="shot" alt="preview" />
    {loading}
    {inset}
    <div className="marks" id="marks" aria-hidden="true" /><div className="box" id="box" /><div className="box pick" id="pickBox" hidden />
  </div>;
}

export function WorkspaceStage({ loading, inset, marks }: { loading?: ReactNode; inset?: ReactNode; marks?: ReactNode }) {
  return <div className="wrap"><ResizeScene marks={marks} /><PreviewStage loading={loading} inset={inset} /></div>;
}

export const menuHost = (ref?: Ref<HTMLDivElement>, children?: ReactNode) =>
  <div className="pn-fold" id="pnFold" ref={ref}>{children}</div>;
export const postureHost = (ref?: Ref<HTMLDivElement>, children?: ReactNode) =>
  <ControlGroup className="dock-seg" id="devCtl" label="posture.label" hidden ref={ref}>{children}</ControlGroup>;
export const slidersHost = (ref?: Ref<HTMLDivElement>, children?: ReactNode) =>
  <ControlGroup className="pn-sl" id="pnSl" label="size.label" hidden ref={ref}>{children}</ControlGroup>;

export function WorkspacePanel({ menu = menuHost(), posture = postureHost(), sliders = slidersHost(), systemUi = systemUiHost() }:
  { menu?: ReactNode; posture?: ReactNode; sliders?: ReactNode; systemUi?: ReactNode }) {
  return <>{menu}{posture}{sliders}{systemUi}</>;
}

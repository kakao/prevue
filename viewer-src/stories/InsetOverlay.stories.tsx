import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import '../static/resize.css';
import device from '../../plugin/daemon/daemon/src/test/contract/viewer.state.device-android.json';
import { InsetMarks, InsetOverlay } from '../src/components/InsetOverlay';
import type { DeviceInsets, Size } from '../src/state';
import { insetOverlayView } from '../src/workspace/view';
import { pearlCard, WithView } from './workspace';

// 인셋 영역 보기를 켠 화면 — 계약 예제의 S26 가로 인셋을 그 크기의 화면 위에 덧그린다. 화면의 그림은 자리 채움이다.
const meta = { title: '작업공간/InsetOverlay' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const { size, deviceInsets } = device.example.focus as { size: Size; deviceInsets: DeviceInsets };
const box = { left: 180, top: 120, width: size.widthDp, height: size.heightDp };

export const Device: Story = { render: () => <WithView store={insetOverlayView} value={{ on: true }}>
  <div className="resize-scene" style={{ position: 'relative', height: box.top * 2 + box.height }}>
    <div className="stage" style={{ position: 'absolute', ...box }}>
      <img src={pearlCard.imageUrl!} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      <InsetOverlay deviceInsets={deviceInsets} size={size} />
    </div>
    <div className="story-inset" style={{ position: 'absolute', ...box }}><InsetMarks deviceInsets={deviceInsets} size={size} /></div>
  </div>
</WithView> };

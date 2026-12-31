import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import '../static/resize.css';
import device from '../../../server/app/src/test/contract/viewer.state.device-android.json';
import type { DeviceInsets, Size } from '../src/entities/session';
import { InsetMarks, InsetOverlay } from '../src/widgets/workspace';
import { pearlCard, WorkspaceExample } from './workspace';

const meta = { title: '작업공간/InsetOverlay' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const { size, deviceInsets } = device.example.focus as { size: Size; deviceInsets: DeviceInsets };
const box = { left: 180, top: 120, width: size.widthDp, height: size.heightDp };

export const Device: Story = { render: () => <WorkspaceExample initial={{ insets: { on: true } }}>
  <div className="resize-scene" style={{ position: 'relative', height: box.top * 2 + box.height }}>
    <div className="stage" style={{ position: 'absolute', ...box }}>
      <img src={pearlCard.imageUrl!} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      <InsetOverlay deviceInsets={deviceInsets} size={size} />
    </div>
    <div className="story-inset" style={{ position: 'absolute', ...box }}><InsetMarks deviceInsets={deviceInsets} size={size} /></div>
  </div>
</WorkspaceExample> };

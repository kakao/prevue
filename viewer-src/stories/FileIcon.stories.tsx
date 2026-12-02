import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { FileIcon, type FileKind } from '../src/components/FileIcon';

const meta = { title: '공통/FileIcon' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const kinds: Array<[FileKind, string]> = [['file', 'Android 전용 모듈'], ['kmp', 'KMP 공유 세트'], ['android', 'KMP androidMain']];
export const Kinds: Story = { render: () => <div className="story-row">
  {kinds.map(([kind, label]) => <div className="rt" key={kind}><FileIcon kind={kind} /><span>{label}</span></div>)}
</div> };

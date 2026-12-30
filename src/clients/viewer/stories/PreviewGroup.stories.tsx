import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { PreviewGroup } from '../src/widgets/preview-board';
import { swapImage } from '../src/runtime/motion';
import { pearlBoard } from './pearl';

const meta = { title: '보드/PreviewGroup', args: { group: 0 }, argTypes: { group: { control: { type: 'range', min: 0, max: pearlBoard.groups.length - 1 } } } } satisfies Meta<{ group: number }>;
export default meta;
type Story = StoryObj<{ group: number }>;
export const Pearl: Story = { render: ({ group }) => <div className="board" id="cards"><PreviewGroup swapImage={swapImage} group={pearlBoard.groups[group]} /></div> };
export const All: Story = { render: () => <div className="board" id="cards">{pearlBoard.groups.map((g, i) => <PreviewGroup swapImage={swapImage} key={i} group={g} />)}</div> };

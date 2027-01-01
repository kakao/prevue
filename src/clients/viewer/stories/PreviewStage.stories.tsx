import type { Meta, StoryObj } from '@storybook/react-vite';
import { PreviewStage } from '../src/widgets/workspace';
import { pearlCard } from './workspace';

const meta = { title: '작업공간/PreviewStage' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function attachShot(node: HTMLDivElement | null) {
  const shot = node?.querySelector<HTMLImageElement>('#shot');
  if (!shot || !pearlCard.imageUrl) return;
  shot.src = pearlCard.imageUrl;
  return () => shot.removeAttribute('src');
}

export const Still: Story = { render: () => <div className="wrap" ref={attachShot}><PreviewStage /></div> };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { pearlBoard } from './pearl';
import { SceneStory, type SceneArgs } from './preparation';

const meta = {
  title: '준비/PreparationScene',
  args: { phase: 'render', form: 'phone', file: pearlBoard.file },
  argTypes: {
    phase: { control: { type: 'select' }, options: ['project', 'environment', 'render', 'drawn'] },
    form: { control: { type: 'select' }, options: ['phone', 'component', 'tablet', 'landscape', 'flat'] },
  },
} satisfies Meta<SceneArgs>;
export default meta;
type Story = StoryObj<SceneArgs>;
const render = (args: SceneArgs) => <SceneStory {...args} />;
export const Chip: Story = { args: { phase: 'project' }, render };
export const Neutral: Story = { args: { phase: 'environment' }, render };
export const Phone: Story = { args: { form: 'phone' }, render };
export const Component: Story = { args: { form: 'component' }, render };
export const Tablet: Story = { args: { form: 'tablet' }, render };
export const Landscape: Story = { args: { form: 'landscape' }, render };
export const Flat: Story = { args: { form: 'flat' }, render };
export const Drawn: Story = { args: { phase: 'drawn' }, render };

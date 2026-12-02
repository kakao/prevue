import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusPill } from '../src/components/StatusPill';
import { tip } from '../src/components/Tooltip';
import { examples } from './examples';

const meta = { title: '재료/Tooltip' } satisfies Meta;
export default meta;
type Story = StoryObj;

const ZOOM_OUT = <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M3.5 8h9" /></svg>;
const ZOOM_IN = <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" /></svg>;

export const IconButtons: Story = {
  render: () => <div className="story-row">
    <button className="tb-btn" type="button" aria-label="Zoom out" {...tip('Zoom out (⌘−)')}>{ZOOM_OUT}</button>
    <button className="tb-btn" type="button" aria-label="Zoom in" {...tip('Zoom in (⌘+)')}>{ZOOM_IN}</button>
    <button className="tb-btn" type="button" aria-label="Locked" disabled {...tip('Locked while rendering')}>{ZOOM_IN}</button>
  </div>,
};

export const LongText: Story = {
  render: () => <div className="story-row">
    <span {...tip('HomeScreenPreview\nShared from commonMain')}>Two lines</span>
    <span {...tip('/Users/someone/projects/sample-app/feature/home/src/commonMain/kotlin/com/example/home/HomeScreenPreview.kt')}>Long path</span>
    <span {...tip('Render failed: java.lang.IllegalStateException: CompositionLocal LocalNavigator not present. Provide it with CompositionLocalProvider before calling HomeScreen.')}>Failure reason</span>
    <span {...tip('')}>Empty — no bubble</span>
  </div>,
};

export const InfoCard: Story = {
  render: () => <div className="story-row" style={{ justifyContent: 'flex-end' }}>
    <button className="tb-btn" type="button" aria-label="Zoom in" {...tip('Zoom in (⌘+)')}>{ZOOM_IN}</button>
    <StatusPill state={examples[0]} />
  </div>,
};

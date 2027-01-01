import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import logo from '../assets/prevue.svg';
import { ShortcutHelp, toggleHelp } from '../src/features/shortcut-help';
import { useMessages } from '../src/shared/i18n/context';
import { shortcutTable, type ShortcutActions } from '../src/app/shortcuts';

const idle: ShortcutActions = {
  screen: () => 'board', tabCount: () => 0, helpOpen: () => true,
  moveCursor() {}, openCursor() {}, exitFocus() {}, openGallery() {}, zoomIn() {}, zoomOut() {}, zoomFit() {}, stepTab() {}, jumpTab() {}, openQuickOpen() {}, toggleHelp() {},
};
const meta = { title: '도움말/ShortcutHelp' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Open: Story = { play: () => toggleHelp(true), render: () => {
  const { phrase } = useMessages();
  return <ShortcutHelp title={phrase('help.title')} table={shortcutTable(phrase, idle)} logo={logo} />;
} };

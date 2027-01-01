import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { useMessages } from '../src/shared/i18n/context';
import { NotificationCapsule, type ToastItem } from '../src/widgets/notification-capsule';

const meta = { title: '공통/NotificationCapsule' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const Example = ({ kinds }: { kinds: Array<'once' | 'error'> }) => {
  const { phrase } = useMessages();
  const texts = { once: phrase('capsule.sharedOnce', { sourceSet: 'commonMain' }), error: phrase('status.lost') };
  const toasts: ToastItem[] = kinds.map(kind => ({ id: kind, kind, text: texts[kind] }));
  return <div className="story-shell"><NotificationCapsule toasts={toasts} dismissLabel={phrase('capsule.dismiss')} onDismiss={() => {}} /></div>;
};
export const Error: Story = { render: () => <Example kinds={['error']} /> };
export const SharedOnce: Story = { render: () => <Example kinds={['once']} /> };
export const Both: Story = { render: () => <Example kinds={['once', 'error']} /> };

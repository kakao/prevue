import type { ComponentProps } from 'react';
import { useMessages } from '../src/shared/i18n/context';
import { StatusPill } from '../src/widgets/session-status';

export function ExamplePill(props: Pick<ComponentProps<typeof StatusPill>, 'state' | 'connection'>) {
  return <StatusPill {...props} {...useMessages()} address={location.host} />;
}

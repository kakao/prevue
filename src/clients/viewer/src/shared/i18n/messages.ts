import { createContext, useContext } from 'react';
import type { Message } from './message';

export type Messages = {
  phrase(key: string, args?: Record<string, unknown>): string;
  serverText(value: Message | number | boolean | null | undefined): string;
};

export const MessagesContext = createContext<Messages>({ phrase: key => key, serverText: () => '' });
export const useMessages = () => useContext(MessagesContext);

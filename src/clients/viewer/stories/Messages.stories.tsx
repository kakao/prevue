import type { Meta, StoryObj } from '@storybook/react-vite';
import { createMessages } from '../src/shared/i18n/messages';
import en from '../assets/strings/en.json';
import ko from '../assets/strings/ko.json';
import board from '../../../server/app/src/test/contract/viewer.state.board.json';

const meta = { title: '재료/Messages' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Dictionaries: Story = { render: () => <table><thead><tr><th>Key</th><th>en</th><th>ko</th></tr></thead><tbody>{Object.keys(en).sort().map(key => <tr key={key}><th><code>{key}</code></th><td>{en[key as keyof typeof en]}</td><td>{ko[key as keyof typeof ko]}</td></tr>)}</tbody></table> };
export const ServerMessages: Story = { render: () => <table><thead><tr><th>JSON</th><th>en</th><th>ko</th></tr></thead><tbody>{[board.example.boardNote, board.example.who, ...board.example.timing.map(part => part.label)].map((message, index) => <tr key={index}><td><code>{JSON.stringify(message)}</code></td><td>{createMessages(en).serverText(message)}</td><td>{createMessages(ko).serverText(message)}</td></tr>)}</tbody></table> };

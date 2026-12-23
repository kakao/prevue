import type { Meta, StoryObj } from '@storybook/react-vite';
import { contracts, exampleNames, exampleOptions } from './examples';

const meta = { title: '재료/StateExamples', args: { example: 0 }, argTypes: { example: { control: 'select', options: exampleOptions, mapping: undefined } } } satisfies Meta<{ example: number }>;
export default meta;
type Story = StoryObj<{ example: number }>;
export const Contract: Story = { render: ({ example }) => <div><h1>{exampleNames[example]}</h1><pre>{JSON.stringify(contracts[example], null, 2)}</pre></div> };

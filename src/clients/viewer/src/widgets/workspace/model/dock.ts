import type { Store } from '../../../shared/lib/store';
import type { SizeRange } from '../lib/slider';

export type Axis = 'w' | 'h';
export type Orientation = 'portrait' | 'landscape-left' | 'landscape-right';
export type DockView = {
  locked: boolean;
  checked: string; rows: Readonly<Record<string, string>>;
  sumTitle: string;
  posture: boolean; sliders: boolean; atOriginal: boolean;
  foldable: boolean; folded: boolean; orientFixed: boolean; orientation: Orientation; hinge: boolean;
  slW: number; slH: number;
};
export type DeviceCatalog = {
  groups: readonly { group: string; ids: readonly string[] }[];
  jumps: readonly { sel: string; name: string }[];
  range: SizeRange;
  device(sel: string): { name: string; short: string; silhouette: string } | null;
  stepOf(event: { shiftKey: boolean }): number;
};
export type SceneDock = {
  catalog: DeviceCatalog;
  view: Pick<Store<DockView>, 'get' | 'subscribe'>;
  pick(sel: string, byKey?: boolean): void;
  orient(orientation: string): void;
  fold(): void;
  hinge(): void;
  cancelRuler(): void;
  grab(axis: Axis, value: number): void;
  drag(axis: Axis, value: number): void;
  release(axis: Axis): void;
  step(axis: Axis, value: number): void;
  lock(on: boolean): void;
};

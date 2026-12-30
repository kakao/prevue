import { createStore } from '../../../shared/lib/store';

export type ZoomView = { pct: number; real: boolean; atFit: boolean; disabled: boolean };
export const zoomView = createStore<ZoomView>({ pct: 100, real: false, atFit: true, disabled: false });

export type LoadingView = { on: boolean; failed: boolean };
export const loadingView = createStore<LoadingView>({ on: false, failed: false });

export type InsetOverlayView = { on: boolean };
export const insetOverlayView = createStore<InsetOverlayView>({ on: false });

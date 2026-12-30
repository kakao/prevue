// 생성물이다. viewer.json에서 sh tools/gen-viewer.sh로 만든다.
export const signedPath = "/viewer/request";
export const viewerGet = {
  project_files: "/project-files.json",
  preview_files: "/preview-files.json",
  card: "/gallery/card",
  app: "/app.json",
  state: "/viewer/state",
  events: "/events",
  stream: "/stream",
  icon: "/app-icon.png",
  shot: "/gallery/shot/{id}.png",
} as const;
export type ViewerQuery = {
  "/gallery/card": { "file": string };
  "/stream": { "v"?: string };
};
export type ViewerBody = {
  "/viewer/open": { "file": string; "fn"?: string };
  "/viewer/reveal": undefined;
  "/viewer/focus": { "index": number };
  "/viewer/exit": undefined;
  "/viewer/tab": { "key": string };
  "/viewer/close": { "key": string };
  "/viewer/cancel": undefined;
  "/viewer/point": { "fileName": string; "line": number; "node"?: string | null; "chain"?: string[]; "userChain"?: string[]; "bounds"?: number[]; "previewId"?: string; "origin"?: string };
  "/viewer/choose": { "path": string };
  "/viewer/catchup": undefined;
  "/viewer/touch": { "x": number; "y": number; "type"?: "tap" | "press" | "drag" | "release" | "long" };
  "/viewer/wheel": { "x": number; "y": number; "dx": number; "dy": number };
  "/viewer/resize": { "size": string; "device"?: never; "folded"?: never; "orientation"?: never } | { "size"?: never; "device": string; "folded"?: boolean; "orientation"?: "portrait" | "landscape-left" | "landscape-right" };
  "/viewer/systemUi": { "systemUi": "annotated" | "on" | "off" };
  "/stream/viewport": { "width"?: number | null; "viewer"?: string };
};
export type ViewerReply = {
  "/viewer/open": "open";
  "/viewer/reveal": "reveal";
  "/viewer/focus": "accepted";
  "/viewer/exit": "accepted";
  "/viewer/tab": "accepted";
  "/viewer/close": "accepted";
  "/viewer/cancel": "accepted";
  "/viewer/point": "point";
  "/viewer/choose": "point";
  "/viewer/catchup": "catchup";
  "/viewer/touch": "accepted";
  "/viewer/wheel": "accepted";
  "/viewer/resize": "accepted";
  "/viewer/systemUi": "accepted";
  "/stream/viewport": "accepted";
};

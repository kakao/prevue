// 생성물이다. npm run generate -w @prevue/sdk 로 만든다.
import { common } from '../common.js';

export const routes = {
  project_files: {
    method: "GET", path: "/project-files.json", reply: "project_files", completion: "snapshot",
    fields: {},
  },
  preview_files: {
    method: "GET", path: "/preview-files.json", reply: "preview_files", completion: "snapshot",
    fields: {},
  },
  card: {
    method: "GET", path: "/gallery/card", reply: "card", completion: "result",
    fields: {
      file: {"kind":"string","required":true},
    },
  },
  open: {
    method: "POST", path: "/viewer/open", reply: "open", completion: "validated",
    fields: {
      file: {"kind":"string","required":true},
      fn: {"kind":"string","required":false},
    },
  },
  app: {
    method: "GET", path: "/app.json", reply: "app", completion: "snapshot",
    fields: {},
  },
  state: {
    method: "GET", path: "/viewer/state", reply: "state", completion: "snapshot",
    fields: {},
  },
  reveal: {
    method: "POST", path: "/viewer/reveal", reply: "reveal", completion: "result",
    fields: {},
  },
  focus: {
    method: "POST", path: "/viewer/focus", reply: "accepted", completion: "accepted",
    fields: {
      index: { ...common.index, required: true },
    },
  },
  exit: {
    method: "POST", path: "/viewer/exit", reply: "accepted", completion: "accepted",
    fields: {},
  },
  tab: {
    method: "POST", path: "/viewer/tab", reply: "accepted", completion: "accepted",
    fields: {
      key: {"kind":"string","required":true},
    },
  },
  close: {
    method: "POST", path: "/viewer/close", reply: "accepted", completion: "accepted",
    fields: {
      key: {"kind":"string","required":true},
    },
  },
  cancel: {
    method: "POST", path: "/viewer/cancel", reply: "accepted", completion: "accepted",
    fields: {},
  },
  point: {
    method: "POST", path: "/viewer/point", reply: "point", completion: "result",
    fields: {
      fileName: {"kind":"string","required":true},
      line: {"kind":"number","required":true,"min":-2147483648,"max":2147483647},
      node: {"kind":"string","required":false,"nullable":true},
      chain: {"kind":"string[]","required":false},
      userChain: {"kind":"string[]","required":false},
      bounds: {"kind":"number[]","required":false},
      previewId: {"kind":"string","required":false},
      origin: {"kind":"string","required":false},
    },
  },
  choose: {
    method: "POST", path: "/viewer/choose", reply: "point", completion: "result",
    fields: {
      path: {"kind":"string","required":true},
    },
  },
  catchup: {
    method: "POST", path: "/viewer/catchup", reply: "catchup", completion: "result",
    fields: {},
  },
  touch: {
    method: "POST", path: "/viewer/touch", reply: "accepted", completion: "accepted",
    fields: {
      x: { ...common.x, required: true },
      y: { ...common.y, required: true },
      action: { ...common.action, required: false, wire: "type" },
    },
  },
  wheel: {
    method: "POST", path: "/viewer/wheel", reply: "accepted", completion: "accepted",
    fields: {
      x: { ...common.x, required: true },
      y: { ...common.y, required: true },
      dx: {"kind":"number","required":true},
      dy: {"kind":"number","required":true},
    },
  },
  resize: {
    method: "POST", path: "/viewer/resize", reply: "accepted", completion: "accepted", variants: [{"required":"size","optional":[]},{"required":"device","optional":["folded","orientation"]}],
    fields: {
      size: { ...common.size, required: false },
      device: { ...common.device, required: false },
      folded: { ...common.folded, required: false },
      orientation: { ...common.orientation, required: false },
    },
  },
  system_ui: {
    method: "POST", path: "/viewer/systemUi", reply: "accepted", completion: "accepted",
    fields: {
      systemUi: { ...common.systemUi, required: true },
    },
  },
  events: {
    method: "GET", path: "/events", reply: "events", completion: "subscription",
    fields: {},
  },
  stream: {
    method: "GET", path: "/stream", reply: "frames", completion: "subscription",
    fields: {
      v: {"kind":"string","required":false},
    },
  },
  viewport: {
    method: "POST", path: "/stream/viewport", reply: "accepted", completion: "accepted",
    fields: {
      width: {"kind":"number","required":false,"nullable":true,"min":-2147483648,"max":2147483647},
      viewer: {"kind":"string","required":false},
    },
  },
  icon: {
    method: "GET", path: "/app-icon.png", reply: "png", completion: "result",
    fields: {},
  },
  shot: {
    method: "GET", path: "/gallery/shot/{id}.png", reply: "png", completion: "result",
    fields: {
      id: { kind: 'string', required: true },
    },
  },
} as const;
export const signedPath = "/viewer/request";

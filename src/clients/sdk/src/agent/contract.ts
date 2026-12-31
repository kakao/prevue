// 생성물이다. npm run generate -w @prevue/sdk 로 만든다.
import { common } from '../common.ts';

export const commands = {
  show: {
    route: {"method":"POST","path":"/show"}, outcome: true, draws: true, rules: [],
    fields: {
      target: {"kind":"target","required":true},
      index: {"kind":"count","required":false,"min":0,"max":2147483647},
      params: {"kind":"pairs","required":false},
      timeout: {"kind":"count","required":false,"min":1,"max":110,"default":50},
      detail: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  wait: {
    route: {"method":"POST","path":"/wait"}, outcome: true, draws: true, rules: [],
    fields: {
      files: {"kind":"files","required":false},
      timeout: {"kind":"count","required":false,"min":1,"max":110,"default":50},
      detail: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  close: {
    route: {"method":"POST","path":"/close"}, outcome: false, draws: false, rules: [],
    fields: {
      target: {"kind":"target","required":true},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  previews: {
    route: {"method":"POST","path":"/previews"}, outcome: false, draws: false, rules: [{"rule":"atLeastOne","of":[["file"],["of"]]}],
    fields: {
      file: {"kind":"path","required":false},
      of: {"kind":"word","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  board: {
    route: {"method":"GET","path":"/board"}, outcome: false, draws: true, rules: [],
    fields: {
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  card: {
    route: {"method":"POST","path":"/card"}, outcome: true, draws: true, rules: [],
    fields: {
      index: {"kind":"count","required":true,"min":0,"max":2147483647},
      force: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  reload: {
    route: {"method":"POST","path":"/reload"}, outcome: true, draws: true, rules: [],
    fields: {
      files: {"kind":"files","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  render: {
    route: {"method":"POST","path":"/render"}, outcome: true, draws: true, rules: [],
    fields: {
      fresh: {"kind":"switch","required":false},
      at: {"kind":"count","required":false,"min":0},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  selection: {
    route: {"method":"GET","path":"/selection"}, outcome: false, draws: false, rules: [],
    fields: {
      ref: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  focus: {
    route: {"method":"POST","path":"/focus"}, outcome: false, draws: true, rules: [{"rule":"notBoth","of":[["on"],["off"]]}],
    fields: {
      index: { ...common.index, required: true },
      on: {"kind":"switch","required":false,"opposite":"off"},
      off: {"kind":"switch","required":false,"opposite":"on"},
      size: { ...common.size, required: false },
      device: { ...common.device, required: false },
      folded: { ...common.folded, required: false },
      orientation: { ...common.orientation, required: false },
      systemUi: { ...common.systemUi, required: false },
      edgeToEdge: {"kind":"choice","choices":["auto","on"],"required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  touch: {
    route: {"method":"POST","path":"/touch"}, outcome: false, draws: true, rules: [{"rule":"exactlyOne","of":[["at"],["x","y"]]},{"rule":"onlyWith","of":[["thumb"],["x","y"]]}],
    fields: {
      at: {"kind":"word","required":false},
      x: { ...common.x, required: false },
      y: { ...common.y, required: false },
      thumb: {"kind":"switch","required":false},
      action: { ...common.action, required: false },
      noSettle: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  scroll: {
    route: {"method":"POST","path":"/scroll"}, outcome: false, draws: true, rules: [],
    fields: {
      amount: {"kind":"number","required":false,"min":-10,"max":10},
      horizontal: {"kind":"switch","required":false},
      at: {"kind":"word","required":false},
      until: {"kind":"text","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  type: {
    route: {"method":"POST","path":"/type"}, outcome: false, draws: true, rules: [],
    fields: {
      text: {"kind":"text","required":true},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  open: {
    route: null, outcome: false, draws: false, rules: [],
    fields: {
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  doctor: {
    route: null, outcome: false, draws: false, rules: [],
    fields: {
      file: {"kind":"path","required":true},
      lang: {"kind":"language","required":false},
    },
  },
  start: {
    route: null, outcome: false, draws: true, rules: [],
    fields: {
      classpath: {"kind":"path","required":true},
      resourcesFrom: {"kind":"path","required":false},
      show: {"kind":"target","required":false},
      watch: {"kind":"files","required":false},
      noWatch: {"kind":"switch","required":false},
      idle: {"kind":"minutes","required":false},
      noOpen: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
    },
  },
  setup: {
    route: null, outcome: true, draws: false, rules: [],
    fields: {
      offline: {"kind":"switch","required":false},
      background: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
    },
  },
  warmup: {
    route: null, outcome: true, draws: false, rules: [],
    fields: {
      file: {"kind":"path","required":false},
      target: {"kind":"target","required":false},
      variant: {"kind":"word","required":false},
      resourcesFrom: {"kind":"word","required":false},
      module: {"kind":"word","required":false},
      out: {"kind":"output","required":false},
      show: {"kind":"switch","required":false},
      noOpen: {"kind":"switch","required":false},
      background: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  status: {
    route: {"method":"GET","path":"/status"}, outcome: false, draws: false, rules: [],
    fields: {
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  log: {
    route: null, outcome: false, draws: false, rules: [],
    fields: {
      lines: {"kind":"count","required":false,"min":1,"max":2000},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
  paths: {
    route: null, outcome: false, draws: false, rules: [],
    fields: {
      lang: {"kind":"language","required":false},
    },
  },
  stop: {
    route: null, outcome: false, draws: false, rules: [{"rule":"notBoth","of":[["mine"],["all"]]}],
    fields: {
      mine: {"kind":"switch","required":false},
      all: {"kind":"switch","required":false},
      lang: {"kind":"language","required":false},
      project: {"kind":"path","required":false},
    },
  },
} as const;
export const outcomes = ["BoardDone","Single","CompileFailed","TimedOut","Done","Failed","Pending","Skipped","NeedsEscalation","NeedsChoice","NeedsApproval","Blocked","NoServer","Started","Preparing"] as const;
export const localKeys = ["lang","project"] as const;

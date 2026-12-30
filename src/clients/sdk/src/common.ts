// 생성물이다. npm run generate -w @prevue/sdk 로 만든다.
export const common = {
  x: {"kind":"number","min":-2147483648,"max":2147483647},
  y: {"kind":"number","min":-2147483648,"max":2147483647},
  action: {"kind":"choice","choices":["tap","press","drag","release","long"]},
  index: {"kind":"count","min":0,"max":2147483647},
  size: {"kind":"word"},
  device: {"kind":"word"},
  folded: {"kind":"switch"},
  orientation: {"kind":"choice","choices":["portrait","landscape-left","landscape-right"]},
  systemUi: {"kind":"choice","choices":["annotated","on","off"]},
} as const;

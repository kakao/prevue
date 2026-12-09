#!/usr/bin/env node
// 릴리즈 노트 맨 위 그림 assets/release-<버전>.png(1280×820 을 2배로)를 찍는다 — 창 캡처와 index.html 합성을 한 번에.
//
//   node tools/release-hero/shoot.mjs <버전> <제목 1줄> <제목 2줄> --kotlinconf <kotlinconf-app>
//   node tools/release-hero/shoot.mjs <버전> <제목 1줄> <제목 2줄> --shot <창 그림.png>
//
// --kotlinconf 는 readme-shots.mjs 의 board 장면을 틀의 창 폭(--bw 1040 --bh 720)으로, 브라우저 테두리 없이(--bare) 찍는다.
// 체크아웃과 덤프 준비는 readme-shots.mjs 머리말이다. 그 장면이 덮어쓰는 assets/board-kotlinconf.png 는 끝나면(실패해도) 찍기 전 바이트로 되돌린다.
// --shot 은 다른 장면을 쓸 때다 — 창 폭 1040 을 2배로 찍은 PNG 여야 흐려지지 않는다. 창은 아래가 잘린다 — 헤더와 첫 줄 카드가 보이면 된다.
//
// 틀의 쿼리: kick(칩 앞말, Release) · ver(칩 버전 — <버전> 끝의 .0 을 뗀다) · l1 · l2(제목 두 줄, l2 에 형광펜) · shot(창 그림 주소).
// 하나라도 빠지면 그 자리가 빨간 kick? 같은 표시로 찍힌다. 글꼴은 Google Fonts 에서 읽으니 네트워크가 있어야 한다.
// 데몬은 그대로 둔다. macOS Chrome(CHROME 으로 바꾼다).

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BOARD = join(ROOT, "assets/board-kotlinconf.png");

const opt = {}, pos = [];
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) a[i].startsWith("--") ? (opt[a[i].slice(2)] = a[++i]) : pos.push(a[i]);
const [version, l1, l2] = pos;
if (!version || !l1 || !l2 || !opt.kotlinconf === !opt.shot) {
  console.error("usage: node tools/release-hero/shoot.mjs <버전> <제목 1줄> <제목 2줄> (--kotlinconf <kotlinconf-app> | --shot <창 그림.png>) [--frame none]");
  process.exit(2);
}

function run(cmd, args, stdio) {
  const r = spawnSync(cmd, args, { stdio });
  if (r.status !== 0) throw new Error(`${cmd} 가 ${r.status ?? r.signal} 로 끝났다`);
}

const out = join(ROOT, "assets", `release-${version}.png`);
const tmp = mkdtempSync(join(tmpdir(), "release-hero-"));
try {
  let shot = opt.shot && resolve(opt.shot);
  if (opt.kotlinconf) {
    const kept = readFileSync(BOARD);
    process.on("SIGINT", () => {});
    try {
      run(process.execPath, [join(ROOT, "tools/readme-shots.mjs"), "--kotlinconf", resolve(opt.kotlinconf), "--bw", "1040", "--bh", "720", "--bare", "1", "board"], "inherit");
      shot = join(tmp, "shot.png");
      copyFileSync(BOARD, shot);
    } finally {
      writeFileSync(BOARD, kept);
    }
  }
  if (!existsSync(shot)) throw new Error(`${shot}: 창 그림이 없다`);
  const q = new URLSearchParams({ kick: "Release", ver: version.replace(/\.0$/, ""), l1, l2, shot: pathToFileURL(shot).href, ...(opt.frame && { frame: opt.frame }) });
  rmSync(out, { force: true });
  run(CHROME, ["--headless=new", "--hide-scrollbars", "--window-size=1280,820", "--force-device-scale-factor=2",
    "--virtual-time-budget=8000", "--allow-file-access-from-files", `--user-data-dir=${join(tmp, "chrome")}`,
    `--screenshot=${out}`, `${pathToFileURL(join(ROOT, "tools/release-hero/index.html")).href}?${q}`], "ignore");
  if (!existsSync(out)) throw new Error(`${out}: Chrome 이 그림을 쓰지 않았다`);
  const png = readFileSync(out);
  console.log(`assets/release-${version}.png  ${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

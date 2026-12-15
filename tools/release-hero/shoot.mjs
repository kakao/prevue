#!/usr/bin/env node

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

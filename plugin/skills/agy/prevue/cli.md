<!-- 생성물이다. skills-src/prevue/cli.md 를 고치고 tools/gen-agents.sh 로 만든다 -->
# Prevue in the shell

Read this only when no Prevue tool is listed in this session. Everything in `SKILL.md` (and `prepare.md` · `interact.md` when it sends you there) still applies — only how you call Prevue changes: each tool is a `prevue` command run in the shell.

The executable is `$PREVUE/bin/prevue`. `$PREVUE` = the directory this plugin is installed in — three levels above this file (`../../..`). Use that absolute path, not a `prevue` found elsewhere on this machine.

## Calls become commands

- **A tool is the command of the same name; its arguments are the command's arguments.** These come first, bare and in this order: `target` · `file` · `files` · `index`, `scroll`'s `amount`, `type`'s `text`, `touch`'s `x` `y` `action`, `log`'s `lines`. The rest become flags — `resourcesFrom` is `--resources-from`, `lang` is `--lang`, a `true` switch is the flag alone. For example `show` with `target` `/abs/Screen.kt` and `lang` `ko` is `prevue show /abs/Screen.kt --lang ko`.
- **Don't turn `nextCall` into a command yourself — run the response's `next` as is** (and `then` after it). Where `nextCall` has `choose`, `next` has a `<…>` slot: put the chosen `options` value there. Keep going until a response carries the cards — after a background `setup` · `warmup` (`Started`), that is `prevue show <file>`, which waits for the preparation.
- **`help` is `prevue --help`** (the command list and exit codes) **and `prevue <command> --help`** (that command's arguments and response). It answers right away without the preview server, so when you don't know something, run it first.
- **`exitCode` is the command's exit code** — judge by it the same way.
- **Don't pass a port, and leave out `project`.** `prevue` finds the repository and preview server from the file path in its arguments. If a command that takes no file (`status` · `board` · `touch`) refuses because it can't tell which repository you mean, run a command that takes a file (`prevue show <file>`) once, or run it from inside that repository.
- **Images aren't inline here.** If you need to see one, read the card's `image` PNG — only the relevant cards.
- If `next` is `xcode-select --install` (there is no `nextCall`), an install window opens and **the person finishes the install in that window** — say "tell me when the install is done" and wait. If the command fails, don't work around it; ask them to run it in a terminal themselves
- **If a response has `mcpAllow`, carry on — and at the end of your reply, pass its `say` on once** (in the user's language, per "Talking to the user"). It tells the person how to get the Prevue tools back.

## agy sandbox

**Run every `prevue` command outside the sandbox from the start** (bypass the sandbox). The agy sandbox blocks `~/.prevue`, `~/.gradle` and localhost, so no `prevue` command works inside it. If a response has `needsEscalation: true`, run the same command again outside the sandbox. Don't dig through logs or scripts.

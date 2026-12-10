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
<!-- only:agy -->
- **If a response has `mcpAllow`, carry on — and at the end of your reply, pass its `say` on once** (in the user's language, per "Talking to the user"). It tells the person how to get the Prevue tools back.

## agy sandbox

**Run every `prevue` command outside the sandbox from the start** (bypass the sandbox). The agy sandbox blocks `~/.prevue`, `~/.gradle` and localhost, so no `prevue` command works inside it. If a response has `needsEscalation: true`, run the same command again outside the sandbox. Don't dig through logs or scripts.
<!-- /only -->
<!-- only:codex -->

## Codex sandbox

- If the response has `startNeedsEscalation: true`, run the `start` in `next` outside the sandbox from the start. `start` normally runs inside the sandbox. `opened: false` means opening the browser was blocked — don't ask for escalation; give the `viewer` address as a link
- **Run `setup` · `warmup` outside the sandbox (with escalation) from the start.** Gradle writes to `~/.gradle`, so inside the sandbox it always fails. If any command returns `needsEscalation: true`, run the same command again outside the sandbox. Don't dig through logs or scripts

### `sandbox` in `missing`

The `ask` states the values to add · that it applies globally · that a restart is needed, and asks for consent. If `sandbox.restartNeeded`, only a `tell` comes, no `ask` — pass it on and stop. On consent, **read `sandbox.config` first** and merge only the values needed — don't rewrite the whole file.

- In `writable_roots`, put the expanded absolute path written in the `ask` (don't write `~` as is)
- If there is neither a `[sandbox_workspace_write]` table nor top-level dotted `sandbox_workspace_write.…` keys, append the whole table at the end of the file. If the file doesn't exist, create it with only this table
- If there is one, set `network_access` to `true` in it, and **append** the path to the `writable_roots` array only if it isn't there. Don't touch existing elements · other keys · comments

It is a file outside the workspace, so write it with escalation. Give the request reason as "Add the Prevue sandbox settings the user agreed to — merge three lines only". **If denied, don't work around it** — give the values to add and the file path and ask them to add it themselves. Then pass on the `tell` (if you asked them to add it themselves, begin it with "After adding the settings above" in the user's language — the one addition to a `tell`) and **stop** — run no more prevue commands in this session.
<!-- /only -->

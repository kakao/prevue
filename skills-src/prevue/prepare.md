# Preparing the preview

Read this when `show` or `doctor` answers `exitCode` 3, or a response carries an `ask` or a `tell`. Everything in `SKILL.md` still applies.

If `authenticationFailed` is true, stop as described in `SKILL.md`. Do not treat it as missing preparation.

The response has the same shape as `doctor` for that file. `missing` lists everything missing, `nextCall` (and `thenCall`) are the calls to make, and **the response also carries what to say to the person** — `ask` (the question to put) · `options` (the choices) · `tell` (the message to pass on, then stop).

```json
{"ok":false,"module":":feature:foryou:impl","variant":"demoDebug","variantChosenBy":"fresh","toolchain":true,
 "classpath":null,"resourcesFrom":":app","server":false,"missing":["dump","server"],
 "nextCall":{"tool":"warmup","arguments":{"file":"/abs/ForYouScreen.kt","resourcesFrom":":app","background":true}},
 "ask":"This is the first time opening this module, so the project's build settings need to be read once. It may take a few minutes, and no project files are changed. Shall I go ahead?"}
```

<!-- only:claude agy -->
- **If there is an `ask`, put that question to the user (in their language, per "Talking to the user" in `SKILL.md`). That question is your whole message, starting from its first clause** — the one exception is a response with `lastRun` (below): its `error` and `log` come first, then the question. Each clause of the `ask` stays as its own claim — nothing replaced, nothing added before or after it; end your turn with that question. The choices are the `options` if there are any, otherwise **"Proceed (required)"**, and either way add **"Stop — the preview can't be used"** — both labels in the user's language. Don't mark any as Recommended — it is a required condition, not a preference
<!-- /only -->
<!-- only:codex -->
- **If there is an `ask`, put that question to the user (in their language, per "Talking to the user" in `SKILL.md`). The question is a paragraph of its own, starting from the `ask`'s first clause.** Each clause of the `ask` stays as its own claim — nothing replaced, nothing dropped, nothing inserted, and no text before it except a `lastRun`'s `error` and `log` (below). The choices are the `options` if there are any, otherwise **"Proceed (required)"**, and either way add **"Stop — the preview can't be used"** — both labels in the user's language. Don't mark any as Recommended — it is a required condition, not a preference. If you also say where the request comes from, write that as one short paragraph after the question and its choices; the `ask`'s own reason stays in the question as is. Then end your turn
<!-- /only -->
- **When recovering from a compile failure in a dependency**, diagnose and prepare the file named by `stale.compile.remedyCall`. It may have no preview. For this case only, override the `show` steps below. After starting its `warmup`, check `doctor` for the dependency and wait between checks while `missing` includes `preparing`. Respect any further approval, choice or failure. Once only the server is missing or the file is ready, call `show` with the original preview target and verify its new image and `stale`.
- **If approved**, call `nextCall` (the chosen `options` value in the argument named by `choose`). If there is a `thenCall`, call it next, and keep going until the response carries the cards — that response is the image. If an intermediate response carries another `ask` (something is left to choose after Gradle), ask it by the same rule
- **`setup` · `warmup` start in the background and answer `Started` right away** — go on with its `nextCall` (`show`), or after `setup`, with the earlier response's `thenCall`. `show` waits for the preparation, then draws. If `show` answers `Preparing`, the preparation is still running: call `show` again. Tell the person it is getting ready, not that it failed
- **If declined, stop.** Don't go around it (another tool · the shell · bypassing permissions); only say "ask again when you need it"
- **If the user told you in this conversation to read the build settings or prepare the preview, that is the consent** — call `nextCall` without asking. But if `missing` has `toolchain`, ask. "Show it" · "let me see" is not an instruction to prepare
- If the person asks to know more, answer then from the section of that command's `help` for when the person asks more (headed `If the person asks more`). Don't bring it up first
- If a response has `lastRun`, the last background preparation failed or left a choice: quote its `error` verbatim except for redacting secrets, include the `log` path, then put the response's `ask` by the rules above
- **If there is a `tell`, pass it on and stop.** Don't call `start`
- **If `missing` is only `["dump"]`, `nextCall` is `warmup` and there is no `ask`, call it without asking** — only the resources changed and the build settings are already read. Say in one clause that you are reloading the resources, then go on as when approved
- If `missing` is **only `["server"]`**, call `nextCall` as is — `show` starts the preview server itself. Check `opened` before reporting that the browser opened. If the module needs another preview server, use `open` for that repository when the viewer did not open
- If there is only an `error` and no `missing`, the repository or module wasn't found. Tell the person as it is

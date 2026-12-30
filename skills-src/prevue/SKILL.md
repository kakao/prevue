---
name: prevue
description: Renders Jetpack Compose @Preview in the browser, lets you edit it and check the result yourself, and reads what a person points at on screen as a file and line. Use it when changing Compose UI or matching it to a mockup or screenshot, when asked "how does it look", and when the user points at something on screen with words like "this" or "here". Also use it when asked whether the preview is ready ("is the preview ready?") or told to prepare the preview (read the build settings).
---

# Prevue

Renders `@Preview` headlessly, without Android Studio, and shows it in the browser.
The point is for **the person and the agent to fix the UI while looking at the same preview**.
Save → a new image in about a second with no build, so you can run **the loop of looking and fixing yourself** several times before showing it to the person.

## Call Prevue through its tools

<!-- only:claude -->
Prevue comes with the MCP server `prevue`; its tools are `mcp__plugin_prevue_prevue__<name>` — `show`, `wait`, `doctor` and the rest.
<!-- /only -->
<!-- only:codex -->
Prevue comes with the MCP server `prevue`; its tools are `tools.mcp__prevue__<command>` — `show`, `wait`, `doctor` and the rest. When `mcp__prevue` is in your tools list, call them directly with the arguments this skill names; don't look them up in `ALL_TOOLS` first.
<!-- /only -->
<!-- only:agy -->
Prevue comes with the MCP server `prevue_prevue`; its tools include `show`, `wait`, `doctor` and the rest. Call them with your MCP tool call: server `prevue_prevue`, tool `show` and so on. You don't see them as separate tools — call the server directly even if individual tools aren't listed.
<!-- /only -->

**Use only these MCP tools for Prevue.** Never run Prevue through the shell, scripts, or direct HTTP. Never request or reveal tokens.
<!-- only:claude codex -->
A tool listed by name for deferred loading counts as available. Load it and call it. **If no Prevue tools are available**, tell the person to check that the Prevue plugin is installed and enabled, reconnect its MCP server, and try again. Stop there.
<!-- /only -->
<!-- only:agy -->
**If the call says the server or tool is missing**, tell the person to check that the Prevue plugin is installed and enabled, reconnect its MCP server, and try again. Stop there.
<!-- /only -->

- **Pass absolute paths.** A call with no file path in it (`status` · `board` · `touch` · `selection` …, and a `show` or `close` of an FQN) takes `project` — the absolute path of the repository folder. Don't pass a module name; Prevue finds the module from the path.
- **If `authenticationFailed` is true, stop.** MCP is connected, but the local preview server could not be verified. Ask the person to check the Prevue installation and version. Do not restart it, reconnect MCP, request credentials or try another port.
- **If `networkBlocked` or `needsEscalation` is true, report the restriction and stop.** Relay any `tell` in the person's language.
- **When a response has `nextCall`, call that tool with its arguments as they are.** Don't assemble arguments yourself. If it has `choose`, that argument is left for the person: ask with the response's `ask` and `options` (`prepare.md`), put the pick into that argument, then call. A `thenCall` comes after `nextCall` is done.
- **Judge by the response, not by whether the call errored.** `exitCode` and `outcome` are in it — compile failures, timeouts and "not ready" are normal answers.
- **When you don't know an argument or a response field, call `help`** (`topic` is the command; `failures` explains failure values). Don't guess, and don't dig through scripts or logs.
- **If permission is denied or pending, stop.** Explain that permission is needed and they can allow Prevue before trying again. Don't retry or work around the decision.
<!-- only:agy -->
  The person adds `mcp(prevue_prevue/*)` to the Allow list in Antigravity's Permissions settings.
<!-- /only -->
- **If a call comes back as an error result instead of a response, read its `error`.** If it is about the arguments (a missing `project`, a path that isn't absolute, an unknown argument), fix them and call again. If the connection is lost, ask the person to check the plugin and reconnect its MCP server, then stop. For other failures, explain the error without exposing secrets and stop.

## Talking to the user

**Speak the user's language** — the language the user writes to you in, whatever language this skill or Prevue's responses use.
The language of this skill, of the responses, or of code and UI strings quoted in the request doesn't change it — a request that quotes a string in another language still gets its reply in the request's own language.

A response's `ask` (a question to put) and `tell` (a message to pass on) are written for the person. Pass them on **in the user's language**:
if the sentence is already in that language, use it word for word; if not, translate it faithfully — **every clause, nothing dropped, nothing added**, same meaning.
**Don't translate `options` values** — they go as-is into the argument named by `choose`.
The sentences this skill quotes for you to say (the questions and replies in this skill's files) are what to say, not the words — say them in the user's language too.

A response's `error` · `why` are sentences for you, the agent (the one exception is a failed preparation's `error` — `prepare.md`). Never use the words **"dump" · "classpath" · "toolchain"** with the user, nor their equivalents in the user's language —
<!-- only:claude agy -->
say "preview server", "read the build settings", "download components" instead. Don't mention exit codes, tool or skill names, response fields such as `missing`, or download sizes either.
Tell the user only **what is ready and what is left**. Never mention this skill, its rules, or Prevue's procedure as a reason — just say what you'll do and ask what you need.
<!-- /only -->
<!-- only:codex -->
say "preview server", "read the build settings", "download components" instead. Don't mention exit codes, tool or skill names, response fields such as `missing`, or download sizes either.
Tell the user only **what is ready and what is left**. Never mention this skill, its rules, or Prevue's procedure as a reason — just say what you'll do and ask what you need.
The one exception is a note on where an approval request comes from, after the question (`prepare.md`). The `ask` already says why it is needed.
<!-- /only -->

## When you don't know what to show

If only the skill was invoked with no target — no file, composable, or screen name in the request, and no Compose file you were editing in this conversation —
don't search the repository or guess from `status`. **Ask right away**, in the user's language:

> Which screen should I show? Tell me the path of a Kotlin file with `@Preview`, or a composable name.

If you get a `@Preview` function's name, `show` it by that name (with `project`), whether or not a preview server is running — if the response has `candidates`, show the person those and let them choose; if `exitCode` is 3, follow `prepare.md` as for a file; if `exitCode` is 1 without `candidates`, treat it as a composable name and go on as below.
If you get only a composable name, **find its previews with `previews` (`of` = the name, `project` = the repository)** and `show` one by its `fqn` (with `project`) —
pick the `previews` entry that fits the request, or the first. If its `message` says several composables share the name, show the person the definition paths and let them choose.
If `exitCode` is 1 or 3 (nothing found, no preview server yet), find the file by that name and `show` it — call it once more first if the response has `ready:false`. If there are several candidate files, show their paths and let the person choose.

## Showing it

Call `show` with `target` = the absolute path of the file and **`lang` = the user's language** (`ko`, `en`, … — the language you speak with the user), so the viewer opens in it. `open` takes `lang` too.

**Judge success by `exitCode`, not `outcome`.** 0 means every image was drawn and is current. 1 means: with `rendered:false`, say the names of the cards whose `rendered` is false, with their `failure` · `message`; with `fresh:false`, some images are old: call `wait` before you judge them. With `rendered:true` and `fresh:null`, read `stale`: a save isn't in the images (see "After editing").
If asked to show a preview, say how many rendered. Keep the images out of the description.
**When `show` succeeds and omits `opened`, do not call `open`.** This is normal even when the response includes `viewer`. An extra `open` can create a duplicate browser tab.
Use the MCP `open` tool only if `show` reports `opened:false`, the person says the browser did not open or the tab was closed, or the tab says it is not authenticated. Pass `project` and `lang`. The `viewer` address alone displays instructions. Never give it as a way to open the preview.
If `open` returns `opened:false`, tell the person the viewer could not open. Do not claim it opened or launch a browser from the shell.
If the preview server has stopped, call `show` again before `open`.
Look at the images **only when you need to see them** — when fixing UI or matching a mockup, or when the user asks how it looks. Only the first two cards (after `wait`, one redrawn card) come inline in the response; for another, call `card` with its `index` — only the relevant cards.
**Don't ask for the module name, and don't look through the repository structure or build files first.** Prevue finds the repository and module from the file path.

**If `show` or `doctor` answers `exitCode` 3, or any response carries an `ask` or a `tell`, read `prepare.md` in the folder of this `SKILL.md` before you reply or call anything else** — it says what to ask, what to call, and when to stop.
**Don't call `setup` · `warmup` without approval** — the one exception is in `prepare.md`. If the person asks "is it ready?", call `doctor` for the file and answer from it.

## After editing, get the result with `wait`

The file watcher catches the save and redraws. **After saving, call `wait` with `files` = the saved files and judge by the images in that response** — don't call `show` again, or read `status` after a sleep.
`wait` waits for the board that is open. If this file's preview isn't open yet in this conversation, `show` it first — before editing if you can — and still call `wait` after saving: a `show` is not the result of a save. A file with no `@Preview` yet is the exception: write the preview first, then `show` the file — that response is the result.
If `exitCode` isn't 0, the images may not be from this save — read `outcome` · `rendered` · `fresh` · `failure` · `message` · `stale` (`help` with `wait`).
**An `interactive` with a `message` is also 1, even with every card `rendered:true`** — a card is interactive and others are still old images (`fresh:false`). `wait` already waited for them, so read `message`: if the time ran out, call `wait` again and judge by the response with `fresh:true`. If it says waiting won't draw them, they are drawn only when the card is turned off — unless you turned it on yourself, the person may be using it, so ask before calling `focus` with `off`.
**`stale.resources` and `stale.expect-actual` are also 1, even with every card `rendered:true`** — a save isn't in the images (`fresh:null`), and waiting again doesn't clear it. Follow that reason. It stays 1 for every file until it is cleared. For `stale.expect-actual` that takes a Gradle build by the person: tell them, don't run it yourself.
Inspect each reason in `stale`. A `remedyCall` gives the tool and arguments for that reason. Use it only when the remedy applies. Wait for a pending build to finish before trying a suggested reload. Recheck after each step. For `doctor`, follow `prepare.md` and its approval rules. If the target is uncertain, identify the file first.
For `CompileFailed`, check `stale.compile.remedyCall` for missing module settings. If present, keep the original preview target for the final `show`, even if the failed file is a dependency. Otherwise fix the code. For failures this tool can't fix, like `DI` · `ANDROID_VIEW`, tell the person and stop (`help` with `failures`).
**If you added or changed resources (values such as strings.xml under `res/`), check the response's `stale.resources`.** If it is there, the image is from before the save — don't move on; call `doctor` for the preview file and follow `prepare.md`. Move on only when the redrawn image has `fresh:true`.

When matching a mockup (Figma frame · screenshot · mock), compare the rendered image with it and fix again if they differ. Fetching the mockup is not Prevue's job.
**Prevue's rendering is deterministic — the same picture gives a byte-identical PNG, and different bytes mean a different picture.** Don't write it off as file metadata; find where it differs.
What to compare against and when to stop is up to the task and the user. When done, show it to the person along with what you matched and what is left.

## Trying the screen out

To see the screen pressed · scrolled · typed into, at another screen size or device, or how it sits under the status bar · navigation bar, **read `interact.md` in the folder of this `SKILL.md` first** — it says how to aim at a line of code instead of coordinates.

## Reading what the person points at

When the user uses **words that point at the screen** like "this", "the padding here", "this text", don't guess — call `selection` first (`help` with `selection` gives the fields).
**If it is empty (`exitCode` 1), end the turn with the question — edit nothing**, even when the file seems to have only one candidate. Ask them *to click that part in the preview* and wait for the click. Don't add why you are asking (this rule).

## Don'ts

- **Don't call Gradle.** Once Gradle is in the save loop, the one-second budget is gone on the spot
- **Don't edit build files.** This tool rests on planting nothing in the target repository
- **Don't restart the preview server by hand** (`stop` · `start`). For stale build settings, call `doctor` for the preview file and follow `prepare.md`. Moving to another module is not a restart (`show` handles it)
- Don't say "fixed" based on an image whose `fresh` isn't true

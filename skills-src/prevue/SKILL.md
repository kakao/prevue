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
Prevue comes with the MCP server `prevue`; its tools are named after the CLI commands — `show`, `wait`, `doctor` and the rest.
<!-- /only -->
<!-- only:agy -->
Prevue comes with the MCP server `prevue_prevue`; its tools are named after the CLI commands — `show`, `wait`, `doctor` and the rest. Call them with your MCP tool call: server `prevue_prevue`, tool `show` and so on. You don't see them as separate tools — they are there unless a call answers that the server doesn't exist.
<!-- /only -->
<!-- only:claude codex -->
**If these tools are listed in this session, they are how you use Prevue — every step, for the whole session.** A tool listed by name only (to be loaded when used) counts as listed: load it and call it.
**If no Prevue tool is listed at all, read `cli.md` in the folder of this `SKILL.md` before doing anything else** — it says how to run the same steps in the shell. The rest of this skill still applies.
<!-- /only -->
<!-- only:agy -->
**These tools are how you use Prevue — every step, for the whole session.**
**Only if a call answers that the server `prevue_prevue` doesn't exist, read `cli.md` in the folder of this `SKILL.md`** — it says how to run the same steps in the shell. The rest of this skill still applies.
<!-- /only -->

- **Pass absolute paths.** A call with no file path in it (`status` · `board` · `touch` · `selection` …, and a `show` or `close` of an FQN) takes `project` — the absolute path of the repository folder. Don't pass a module name; Prevue finds the module from the path.
- **When a response has `nextCall`, call that tool with its arguments as they are.** Don't assemble arguments yourself. If it has `choose`, that argument is left for the person: ask with the response's `ask` and `options` (below), put the pick into that argument, then call. A `thenCall` comes after `nextCall` is done.
- **Judge by the response, not by whether the call errored.** `exitCode` and `outcome` are in it — compile failures, timeouts and "not ready" are normal answers.
- **When you don't know an argument or a response field, call `help`** (`topic` is the command; `failures` explains failure values). Don't guess, and don't dig through scripts or logs.
- **If a call is denied or waits for permission, ask the person to allow the Prevue tools, and stop.** Don't work around it with the shell or another tool.
<!-- only:agy -->
  The person adds `mcp(prevue_prevue/*)` to the Allow list in Antigravity's Permissions settings.
<!-- /only -->
- **If a call comes back as an error result instead of a response, read its `error`.** If it is about the arguments (a missing `project`, a path that isn't absolute, an unknown argument), fix them and call again. Otherwise — it couldn't run, or ran out of time — show the person the `error` and stop. Don't retry it as a shell command — once the tools are there, Prevue doesn't run in the shell in this session.

## Talking to the user

**Speak the user's language** — the language the user writes to you in, whatever language this skill or Prevue's responses use.
The language of this skill, of the responses, or of code and UI strings quoted in the request doesn't change it — a request that quotes a string in another language still gets its reply in the request's own language.

A response's `ask` (a question to put) and `tell` (a message to pass on) are written for the person. Pass them on **in the user's language**:
if the sentence is already in that language, use it word for word; if not, translate it faithfully — **every clause, nothing dropped, nothing added**, same meaning.
**Don't translate `options` values** — they go as-is into the argument named by `choose`.
The sentences this skill quotes for you to say (the questions and replies below) are what to say, not the words — say them in the user's language too.

A response's `error` · `why` are sentences for you, the agent (the one exception is a failed prepare call — below). Never use the words **"dump" · "classpath" · "daemon" · "toolchain"** with the user, nor their equivalents in the user's language —
<!-- only:claude agy -->
say "preview server", "read the build settings", "download components" instead. Don't mention exit codes, tool or skill names, response fields such as `missing`, or download sizes either.
Tell the user only **what is ready and what is left**. Never mention this skill, its rules, or Prevue's procedure as a reason — just say what you'll do and ask what you need.
<!-- /only -->
<!-- only:codex -->
say "preview server", "read the build settings", "download components" instead. Don't mention exit codes, tool or skill names, response fields such as `missing`, or download sizes either.
Tell the user only **what is ready and what is left**. Never mention this skill, its rules, or Prevue's procedure as a reason — just say what you'll do and ask what you need.
The one exception is a note on where an approval request comes from, after the question (below). The `ask` already says why it is needed.
<!-- /only -->

## When you don't know what to show

If only the skill was invoked with no target — no file, composable, or screen name in the request, and no Compose file you were editing in this conversation —
don't search the repository or guess from `status`. **Ask right away**, in the user's language:

> Which screen should I show? Tell me the path of a Kotlin file with `@Preview`, or a composable name.

If you get only a composable name, **find its previews with `previews` (`of` = the name, `project` = the repository)** and `show` one by its `fqn` (with `project`) —
pick the `previews` entry that fits the request, or the first. If its `message` says several composables share the name, show the person the definition paths and let them choose.
If `exitCode` is 1 or 3 (nothing found, no preview server yet), find the file by that name and `show` it — call it once more first if the response has `ready:false`. If there are several candidate files, show their paths and let the person choose.

## Showing it

Call `show` with `target` = the absolute path of the file and **`lang` = the user's language** (`ko`, `en`, … — the language you speak with the user), so the viewer opens in it. `open` takes `lang` too.

**Judge success by `exitCode`.** 0 means everything rendered. 1 means: say the names of the cards whose `ok` is false, with their `failure` · `message`.
If you were asked to show it, say how many rendered and give **the viewer address (`viewer`) as a link** — don't describe the images. Never end with "check it in your browser" without the address.
If the person says they can't see it or shows a connection error, the preview server has gone down. `show` the file again.
Look at the images **only when you need to see them** — when fixing UI or matching a mockup, or when the user asks how it looks. Only the first two cards (after `wait`, one redrawn card) come inline in the response; for another, call `card` with its `index` — only the relevant cards.
**Don't ask for the module name, and don't look through the repository structure or build files first.** Prevue finds the repository and module from the file path.

### exitCode 3 — not ready yet

The response has the same shape as `doctor` for that file. `missing` lists everything missing, `nextCall` (and `thenCall`) are the calls to make, and **the response also carries what to say to the person** — `ask` (the question to put) · `options` (the choices) · `tell` (the message to pass on, then stop).

```json
{"ok":false,"module":":feature:foryou:impl","variant":"demoDebug","variantChosenBy":"fresh","toolchain":true,
 "classpath":null,"resourcesFrom":":app","daemon":false,"missing":["dump","daemon"],
 "nextCall":{"tool":"warmup","arguments":{"file":"/abs/ForYouScreen.kt","resourcesFrom":":app","background":true}},
 "ask":"This is the first time opening this module, so the project's build settings need to be read once. It may take a few minutes, and no project files are changed. Shall I go ahead?"}
```

<!-- only:claude agy -->
- **If there is an `ask`, put that question to the user (in their language, per "Talking to the user"). That question is your whole message, starting from its first clause** — the one exception is a response with `lastRun` (below): its `error` and `log` come first, then the question. Each clause of the `ask` stays as its own claim — nothing replaced, nothing added before or after it; end your turn with that question. The choices are the `options` if there are any, otherwise **"Proceed (required)"**, and either way add **"Stop — the preview can't be used"** — both labels in the user's language. Don't mark any as Recommended — it is a required condition, not a preference
<!-- /only -->
<!-- only:codex -->
- **If there is an `ask`, put that question to the user (in their language, per "Talking to the user"). The question is a paragraph of its own, starting from the `ask`'s first clause.** Each clause of the `ask` stays as its own claim — nothing replaced, nothing dropped, nothing inserted, and no text before it except a `lastRun`'s `error` and `log` (below). The choices are the `options` if there are any, otherwise **"Proceed (required)"**, and either way add **"Stop — the preview can't be used"** — both labels in the user's language. Don't mark any as Recommended — it is a required condition, not a preference. If you also say where the request comes from, write that as one short paragraph after the question and its choices; the `ask`'s own reason stays in the question as is. Then end your turn
<!-- /only -->
- **If approved**, call `nextCall` (the chosen `options` value in the argument named by `choose`). If there is a `thenCall`, call it next, and keep going until the response carries the cards — that response is the image. If an intermediate response carries another `ask` (something is left to choose after Gradle), ask it by the same rule
- **`setup` · `warmup` start in the background and answer `Started` right away** — go on with its `nextCall` (`show`), or after `setup`, with the earlier response's `thenCall`. `show` waits for the preparation, then draws. If `show` answers `Preparing`, the preparation is still running: call `show` again. Tell the person it is getting ready, not that it failed
- **If declined, stop.** Don't go around it (another tool · the shell · bypassing permissions); only say "ask again when you need it"
- **If the user told you in this conversation to read the build settings or prepare the preview, that is the consent** — call `nextCall` without asking. But if `missing` has `toolchain`, ask. "Show it" · "let me see" is not an instruction to prepare
- If the person asks to know more, answer then from the section of that command's `help` for when the person asks more (headed `If the person asks more`). Don't bring it up first
- If a response has `lastRun`, the last background preparation failed or left a choice: show its `error` **as is, not paraphrased** with its `log` path (diagnostic material), then put the response's `ask` by the rules above
- **If there is a `tell`, pass it on and stop.** Don't call `start`
- If `missing` is **only `["daemon"]`**, call `nextCall` as is — `show` starts the preview server itself. The browser opens, so don't say "go to this address". If the module isn't in the running preview server's app, another one starts — tell the person the new viewer address
- If there is only an `error` and no `missing`, the repository or module wasn't found. Tell the person as it is

**Don't call `setup` · `warmup` without approval.** If the person asks "is it ready?", call `doctor` for the file and answer from it.

## After editing, get the result with `wait`

The file watcher catches the save and redraws. **After saving, call `wait` with `files` = the saved files and judge by the images in that response** — don't call `show` again, or read `status` after a sleep.
`wait` waits for the board that is open. If this file's preview isn't open yet in this conversation, `show` it first — before editing if you can — and still call `wait` after saving: a `show` is not the result of a save.
If `exitCode` isn't 0, the images may not be from this save — read `outcome` · `failure` · `message` (`help` with `wait`).
For `CompileFailed`, fix the code. For failures this tool can't fix, like `DI` · `ANDROID_VIEW`, tell the person and stop (`help` with `failures`).
**If you added or changed resources (values such as strings.xml under `res/`), check the response's `stale.resources`.** If it is there, the image is from before the save — don't move on; call `doctor` for the preview file and follow the "exitCode 3" rules above (`nextCall` if approved, `ask` if not). Move on only when the redrawn image has no `stale`.

When matching a mockup (Figma frame · screenshot · mock), compare the rendered image with it and fix again if they differ. Fetching the mockup is not Prevue's job.
**Prevue's rendering is deterministic — the same picture gives a byte-identical PNG, and different bytes mean a different picture.** Don't write it off as file metadata; find where it differs.
What to compare against and when to stop is up to the task and the user. When done, show it to the person along with what you matched and what is left.

## Trying the screen out

If you need to see the screen when pressed · scrolled · typed into, turn that card on with `focus` (`index`, `on`), and **aim at a line of code instead of coordinates** —
`touch` with `at` = `<file>:<line>` · `type` with `text` (first `touch` that field) · `scroll`. The response is the settled image — `settled:false` means the image at the moment it didn't settle within 3 seconds.
`need:"choose"` means there are several nodes on that line (list items) — pick from `matches` and call again with `#N`. A list item's `#N` is the Nth in the whole list — headers and other `item { }` entries count too, so below one header `item { }` the 25th item of `items(...)` is `#26`; take N from `matches`. When done, turn it off with `off`.
**For layouts that depend on screen size** (narrow width · unfolded foldable), don't edit the source; give the card that is on a `size` (`360x800`) or a `device` (`fold8`, with `folded` · `orientation`) through `focus` — `help` with `focus` lists them. The current size is `status`'s `size` — a size the person picked in the viewer shows up there too. To check how the screen sits under the status bar · navigation bar (insets · safe area), give a size `systemUi` `on` (`off` · `annotated` too) — the choice and the source's value are `status`'s `systemUi`. A `device` always shows its system UI with that device's measured insets (`systemUi.bars`, `systemUi` is rejected there), and the image carries that device's status bar, navigation handle and camera — so you can see in it whether content runs under them, and compare the tree's bounds with `systemUi.bars.insets` for exact numbers.
**Use `until` to find, scroll big to survey.** If you are looking for something, `scroll` with `until` = `"<text>"` (text in semantics text · contentDescription) or `<file>:<line>#N` (for a list, the same index as `touch`) — it stops where it is fully visible (default cap 10 screens), and you put the response's `found.at` straight into `touch`'s `at`. No need to look at the image. If not found, `exitCode` is 1 with `found:null`; if `container.canScrollForward` is true, call it once more. Text drawn without semantics (a wheel picker's `drawText` etc.) can't be found by text, so find it by line. To survey what is there, scroll big with `amount` 3 and read the response — items passed on the way are in `passed` — `amount` 1 is one screen, -1 is up, `horizontal` goes sideways, `at` = `<file>:<line>` picks the list · scroll area (required when lists sit side by side). `moved:false` means the end. The response's `appeared` · `disappeared` tell you what came in and went out (text · role · `at`), and `container` gives the list's `total` · `first` · `last` — read them before looking at the image again. **Don't repeat `touch` press · drag to scroll a list** — each call is a separate gesture and it jumps around on the person's screen.

## Reading what the person points at

When the user uses **words that point at the screen** like "this", "the padding here", "this text", don't guess — call `selection` first (`help` with `selection` gives the fields).
**If it is empty (`exitCode` 1), end the turn with the question — edit nothing**, even when the file seems to have only one candidate. Ask them *to click that part in the preview* and wait for the click. Don't add why you are asking (this rule).

## Don'ts

- **Don't call Gradle.** Once Gradle is in the save loop, the one-second budget is gone on the spot
- **Don't edit build files.** This tool rests on planting nothing in the target repository
- **Don't restart the preview server by hand** (`stop` · `start`). The exception is when `stale.remedy` says so — if it says `warmup`, call `doctor` for the file and ask with its `ask`. Moving to another module is not a restart (`show` handles it)
- Don't say "fixed" based on an image that has `stale` on it

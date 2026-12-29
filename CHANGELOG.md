# Changelog

Only changes users can see go here.

> **A release is merging `develop` into `main`.** Work PRs don't edit this file — each release's notes are written when it is cut, in the version commit. Don't edit `plugin.json` by hand.
> To release, a version commit on `develop` bumps `plugin/VERSION` and `tools/sync-version.sh` carries it to the `plugin.json` files, the heading in this file, and the license and notice copies under `plugin/`. The version badges in both READMEs read the latest GitHub Release, so they need no edit. Then one `develop` → `main` PR runs the `CI` workflow.
> The marketplace reads the plugin from `main`, so merging is shipping, and `version` in `plugin.json` is the switch ([docs](https://code.claude.com/docs/en/plugins-reference): *"users only receive updates when you bump it"*). The release workflow runs on that merge and creates the tag and the GitHub Release.

## [Unreleased]

## [0.28.0] — 2026-12-29

Prevue now works only through its MCP tools, and the preview server only answers its own viewer and tools. `render` with `at` reaches more of your timers and `selection` says where a composable comes from, with a few viewer fixes on top.

### MCP only, and a locked-down server

- **The `prevue` command is gone; Prevue now works only through its MCP tools** — restart your agent after updating, and if a server from 0.26 or earlier is running, stop it before you update.
- **The preview server only answers its own viewer and MCP tools** — other web pages can no longer stop it or run files through it, and the viewer now opens only through your agent, not from its address, an iframe or a forwarded port.
- **Files outside your project no longer open as previews** — previews run the code in the file, so to open a folder you trust, have your agent restart the server with `watch` set to it.

### Inspecting previews

- **`render` with `at` also advances `delay()` and `withTimeout`**, but not work on `Dispatchers.IO` or `Default`.
- **`selection` says where a composable is defined** — Compose, your project (with its module when known) or a library.

### Fixes

- Also: a card opened with ⌥+click on a moving preview stays open, a press right after switching devices reaches the app, a closed iPhone Duo has its real corners, and the viewer no longer stays blank when the board finishes as the server starts.

## [0.27.0] — 2026-12-18

The plugin now ships the built server, so updating no longer compiles Prevue on your Mac, and the preview process is called the server everywhere — run `prevue stop --all` before updating. New resources show up on save without a restart, and edits and resizing redraw faster. Agents open a preview by its short name in fewer calls, and the CLI rejects bad input and no longer answers with an old result as if it were current.

### Before you update

- **Run `prevue stop --all` before updating** — the preview process is now called the server everywhere (`~/.prevue/servers/`, CLI responses, help and skills), and the new CLI can't see or stop a server started by 0.26 or earlier, which otherwise keeps running until its idle timeout (60 min by default); the old `~/.prevue/daemons/` folder can be deleted afterwards.
- **CLI responses say `server` where they said `daemon`** — `server`, `serverStale`, `servers`, `stoppedServers`, `otherServers`, the outcome `NoServer` (`no-server`) and `"server"` in `missing`; scripts that read the old names need updating.
- **Updating no longer compiles Prevue on your Mac** — the plugin ships the built server, so `setup` and the first `start` after an update skip the Kotlin build of about 10 s.

### Faster edits

- **New string, color and dimension resources show up on save without restarting the server** — about 1 s instead of 5.4 s from save to the new picture on our test screen, for strings, colors, dimensions, plurals, arrays, integers, booleans and fractions.
- **Edits show up faster** — from save to the picture in the browser, a body recompile takes 1.6 s instead of 1.9 s and recovering from a compile error 1.1 s instead of 1.5 s (median of 30 edits on our test screen).
- **Dragging to resize redraws faster** — 10.7–14.0 ms per drag tick instead of 16.4–29.6 ms on a list screen (median).
- **Prevue renders with layoutlib 17.1.0.**

### Agents and the CLI

- **Open a preview by a short name** — `show` and `close` (CLI and MCP) take `package.function`, `FileKt.function` or just the function name when one preview matches; when several match, nothing opens and the error lists their full names in `candidates`.
- **Opening a preview by name over MCP answers like opening a file**, with its picture and the viewer address.
- **Agents open and fix previews in fewer calls** — in our evals, opening a preview by name went from 8 calls and 16.7 s to 5 calls and 9.3 s (Claude Opus, 5 runs each), and agents write the `@Preview` first when a file has none instead of calling `show` on it.
- **`doctor` no longer asks before reloading resources** when only resources changed in a module whose build settings Prevue already read, so the agent runs `warmup` without stopping; a changed build setting, the first preparation or a failed reload still ask.
- **`prevue resolve` is gone — use `prevue doctor <file>`**, which gives the same verdict plus whether the server is alive; `prevue resolve` now prints the usage list and exits 2.
- **Commands reject unknown options, extra arguments and out-of-range numbers** with the reason and the usage, exit 2 — `--timeout 200` used to run as 110.
- **`prevue touch <x> <y> --thumb`** (MCP `thumb`) takes a point read from the 480 px inline picture, MCP responses say when their picture is scaled down, and touch responses report the `point` actually pressed.
- **`focus` responses carry the rendered `size`** (device and dp), like `status`.

### Fixes

- **`prevue wait` no longer answers with an old result as if it were current** — right after you fix a compile error, when another file you saved still fails to compile, and when resource values changed while the server was off.
- **`show` and `wait` exit 1 when the board isn't complete** (`complete:false`), as the help always said, and `status` and `board` exit 1 instead of 3 when the server answers with an error.
- **An MCP call for a project with no server answers "no server"** instead of reaching another project's server, so `stop` no longer stops someone else's server.
- Also: `prevue stop --all` stops only the background `setup` and `warmup` started from the same `PREVUE_HOME`, a failed first `show` on a file without previews hands over to the viewer and clears once you add a preview, entering interactive mode on a drawn card no longer flashes `Rendering…`, moving from the preparation screen to the viewer no longer flashes a blank page, and opening a file through a symlink reuses the original file's tab.

## [0.26.0] — 2026-12-10

![Prevue 0.26 — Resize it. Watch it adapt.](https://raw.githubusercontent.com/kakao/prevue/v0.26.0/assets/release-0.26.0.png)

**Resize it. Watch it adapt.** Drag an interactive preview's corner and the screen redraws at each size with the app's own motion, so you see where window size classes and pane layouts switch. Agents in Claude Code and Codex now call Prevue through MCP tools that return the pictures and the next call, in fewer turns and tokens than the `prevue` command. The viewer gets a lighter frame and many smaller fixes.

### Check adaptive Compose layouts

![Dragging the bottom-right handle widens a café screen from a phone layout to a grid and a kiosk layout, then narrows it back](https://raw.githubusercontent.com/kakao/prevue/v0.26.0/assets/resize.gif)

- **Drag the frame's corner to resize an interactive preview** — the frame and its numbers follow your hand while the picture stays pinned, and when you pause for 40 ms or let go the screen redraws at that size with the app's own motion, so window size classes and pane layouts switch as you watch; the size sliders work the same way, and arrow keys change the size on each press.
- **Resizing keeps the preview's state** between fixed dp sizes with system UI off — scroll position and open screens stay and the size changes in place, while devices, cards with system UI and `NavigableListDetailPaneScaffold` or `NavigableSupportingPaneScaffold` screens (which keep their panes until you navigate) reopen once at the new size.

### Agents use Prevue through MCP

- **The plugin now brings Prevue's tools (an MCP server), and agents in Claude Code and Codex call Prevue through them first** — every CLI command except `paths` and `resolve` is a tool under its own name, plus `help` for per-command help (22 tools), and without the tools the agent falls back to the `prevue` command as before.
- **Codex no longer needs sandbox settings** — the tools reach the preview server from outside the sandbox, so there is no global network access, writable root or restart to add; Codex asks only before the two tools that download (`setup` and `warmup`), so pick **Always allow** once.
- **Responses carry the pictures** — `show` attaches the first 2 renders and `wait` the first card whose picture changed, 480 px wide, so the agent sees the result without opening files; the response names the cards left out, and the agent fetches them with `card`.
- **Every response says what happened and what to call next** — `outcome` (such as `BoardDone`, `CompileFailed` or `TimedOut`), `exitCode` and a `nextCall` the agent can pass straight to the tool; a compile failure comes back as a normal answer, so the agent fixes the code and calls again instead of stopping.
- **`show` and `wait` answer in a compact form by default** — add `--detail` (or `detail: true` in MCP) to get the `thumb` and `tree` paths as before.
- **Agents get through an edit loop in fewer turns, tokens and seconds than with the `prevue` command** — about 29% fewer input tokens on a long edit loop for both Claude Code and Codex in our skill evals (median of 5 runs, input tokens include cached ones).

**Long edit loop** (edits with three `wait`s and one compile failure)

| Agent | Measure | `prevue` command | MCP | Change |
|---|---|---|---|---|
| Claude Code | Turns | 14 | 11 | −21% |
| Claude Code | Input tokens | 447k | 317k | −29% |
| Claude Code | Cost | $0.41 | $0.34 | −17% |
| Codex | Turns | 20 | 15 | −25% |
| Codex | Input tokens | 660k | 468k | −29% |
| Codex | Time | 88 s | 77 s | −13% |

**Short edit** (one edit, one `wait`)

| Agent | Measure | `prevue` command | MCP | Change |
|---|---|---|---|---|
| Claude Code | Turns | 7 | 6 | −14% |
| Claude Code | Cost | $0.236 | $0.204 | −14% |
| Codex | Turns | 10 | 7 | −30% |
| Codex | Input tokens | 284k | 198k | −30% |
| Codex | Time | 56 s | 44 s | −21% |

### UI, UX and fixes

- **A cleaner viewer and bug fixes** — the header bar gives way to a floating file rail, board cards become caption tiles that fill each row, the gallery and the preparation screen are reworked, wide windows get a floating control panel, and many smaller UI and UX fixes land.

## [0.25.0] — 2026-12-03

**A new look and a new typeface.** The viewer is redesigned and now uses Pretendard, and this release fixes a batch of bugs and makes the preview server steadier.

- **Pretendard typeface** — bundled with the plugin, so the viewer's text looks the same on macOS, Windows and Linux, even offline; code stays in the system monospace font.
- **A cleaner, more consistent viewer** — a neutral gray chrome so your previews' colors read true, with menus, buttons, icons, tooltips, text fields, notifications and the file rail reshaped into one quieter look.
- **Steadier rendering and fixes** — turning a device, clicking an interactive preview after it resizes, pointing after a file moves and narrow windows now behave, saving values XML no longer fails with "Couldn't read the XML", and the preview server no longer crashes when another checkout or a plugin update rebuilds the shared toolchain.

## [0.24.1] — 2026-11-27

Previews draw again on Compose `ui-tooling` 1.13 (BOM 2026.11.01), and Prevue now states the oldest Compose it supports, `ui-tooling` 1.10. `prevue health` is renamed to `prevue doctor`, and `prevue show` answers with a failed daemon start as it is.

### Compose versions

- **Projects on Compose `ui-tooling` 1.13 (BOM 2026.11.01) draw their previews and point at file:line again** — they no longer all fail with "ComposeViewAdapter.getViewInfos$ui_tooling is missing" ([#343](https://github.com/kakao/prevue/issues/343)). Reported by @sergei-lapin.
- **Prevue now states its oldest supported Compose: `ui-tooling` 1.10 (BOM 2025.12.00)** — the README lists it under Requirements, and on an older one the "doesn't pair with Prevue's renderer" failure now says which versions Prevue supports and whether to move Compose up or update Prevue.

### Commands

- **`prevue health` is now `prevue doctor`** — same response and exit codes; `prevue health` is no longer a command (exit 2), so scripts that call it need the new name.

### Fixes

- **When `prevue show` starts the daemon itself and the start fails, `show` now answers with that failure as is** — it no longer reads some failures as a missing daemon and points you at `prevue start` again.

### Thanks

@sergei-lapin ([#343](https://github.com/kakao/prevue/issues/343))

## [0.24.0] — 2026-11-26

![Prevue 0.24 — Every preview, at a glance. The All Previews grid of a Pearl project, with a sheet raised from the ShowcasePreviews card showing its NavTour, HomeTour and Sip previews and a View on board button](https://raw.githubusercontent.com/kakao/prevue/v0.24.0/assets/release-0.24.0.png)

**Every preview, at a glance.** All Previews lays out every preview file in your project as a card grid: hover a card to see the next previews behind it, click it to raise a sheet with its first three, and View on board opens its board. This release also stops `prevue setup` and the first `start` after an update from failing on a Kotlin compile daemon that another build started on JDK 17, and keeps a preview with a View-based spinner from taking the daemon down.

### All Previews

![All Previews in a Pearl project: the pointer passes over the cards in the grid and the previews behind each one fan out, clicking ShowcasePreviews raises a sheet with its first three previews, View on board opens its board, and Esc returns to the grid](https://raw.githubusercontent.com/kakao/prevue/v0.24.0/assets/gallery.gif)

- **All Previews shows every preview file as a card grid** — the start screen with no open tabs, **All Previews** at the top of the rail, or `esc` on a board takes you there, files are ordered by most recently changed, each card shows the file name, package, module and how many previews it has, and the number beside **All Previews** appears once the project's previews are indexed.
- **Cards draw only once they scroll into view**, from what is already built (no Gradle) — a file that isn't built yet shows "Couldn't draw" until the file changes or the next build.
- **Click a card and a sheet rises from where it sits** with its first three previews and their names — **View on board** (or `enter`) opens its tab and board, and `esc` or a click outside puts it back.
- **Hovering a card shows the next two previews behind it**, tilted slightly apart the same way for a tall screen and a wide component (which sits centered in the card) — each card draws a file's first three previews together, skipping any that can't be drawn (up to six tried).
- **Drawn previews are kept** (the first three of each file, up to 128 MB, `PREVUE_GALLERY_MAX_MB` to change) and come back instantly, even after the daemon restarts — a preview drawn before its file changed shows faded with **Outdated** until the board draws it again.
- **While a card waits, a light sweeps across its whole picture area, and the picture settles into place as it fades in** — a file that can't be drawn shows "Couldn't draw" across that area, and the sweep stays still when your system asks to reduce motion.

### Pointing card

- **The pointing card's source chip tells where a composable comes from** — the Jetpack Compose mark with `Compose` (Compose and other AndroidX libraries), a book with `Library` for libraries outside AndroidX, or the module that defines your own composable (including one defined inside a function or class); when the source can't be told, there's no chip.

### Fixes

- **`prevue setup` and the first `start` after an update no longer fail with "UnsupportedClassVersionError"** while a Kotlin compile daemon that another build started on JDK 17 is still running ([#315](https://github.com/kakao/prevue/issues/315)). Reported by @GMLim.
- **A preview with a View-based spinner (an indeterminate `ProgressBar` inside `AndroidView`) no longer takes the daemon down** with "0 isn't a real frame time!" — opening it on a board or drawing it as a gallery card now draws it like any other preview.
- **`prevue start` no longer ends with "[Errno 2] … server.json" when the preparation screen is slow to come up** ([#316](https://github.com/kakao/prevue/issues/316)) — it waits up to 10 seconds, and if the screen server still doesn't answer it stops with a message to try `prevue show` again, pointing at its error output in `~/.prevue/daemons/preparation-server-<port>.log`. Reported by @GMLim.
- **The first `start` no longer answers "The daemon didn't start" while the daemon is still booting**, and when a daemon takes longer than that it says "still starting" instead; a failure no longer blames the class-cache (AOT) lines the JVM prints on exit.
- **`prevue setup --offline` no longer tells you to download again when the build failed for another reason**, such as a compile error — it now points at the Gradle output, and asks for `prevue setup` only when something wasn't downloaded yet.
- **The first `prevue start` after an update no longer tells you to run `prevue setup` when building the executable failed for another reason**, such as a compile error — it now exits 1 pointing at the Gradle output, and asks for `prevue setup` only when something wasn't downloaded yet.
- **Leftover AOT training files no longer pile up in `~/.prevue/aot`** — the `.aot.tmp.config` files an interrupted class-cache training leaves behind are removed on the next daemon start once they are a day old, and right away when that training's stale lock is cleaned up.
- **Pointing at an element on a preview's first render now marks and picks it where it is in the picture**, not higher up. Thanks to @easternkite for the fix ([#290](https://github.com/kakao/prevue/pull/290)).
- Also: the size and device you already picked in the dock menu respond to hover too, the ▶ button on board cards opens at once instead of sliding wider when your system asks to reduce motion, and `render --fresh` on an interactive card updates that card on the board too.

### Thanks

@easternkite ([#290](https://github.com/kakao/prevue/pull/290)) · @GMLim ([#315](https://github.com/kakao/prevue/issues/315), [#316](https://github.com/kakao/prevue/issues/316))

## [0.23.0] — 2026-11-19

**Eight more devices, and the system UI is in the PNG.** Galaxy Z Flip8, Galaxy S26 Ultra, Pixel 10 Pro XL, iPhone 18 Pro, iPhone SE, Galaxy A07 5G, iPhone 17e and Galaxy Tab S11 Ultra join the device menu, and the status bar, navigation handle and camera an agent reads in the PNG now match what you see. The viewer keeps up with slow frames and narrow windows.

### Devices

- **Eight devices join the device menu** — Galaxy Z Flip8 (`flip8`), S26 Ultra (`s26ultra`), A07 5G (`a07`), Tab S11 Ultra (`s11ultra`), Pixel 10 Pro XL (`pixel10xl`), iPhone 18 Pro (`ip18pro`), iPhone 17e (`ip17e`) and iPhone SE 3rd generation (`ipse3`), with insets from [windowinsets.info](https://windowinsets.info/) and [safearea.info](https://safearea.info/).
- **Galaxy Z Flip8 folds like a clamshell**, and its cover screen shows its real camera holes; the cover is measured in portrait only, so `--folded --landscape` is an error.
- **Foldables fold as two solid slabs**, with each half's thickness, a spine at the hinge and shading that follows the fold.
- **The device menu is grouped by product line** — Galaxy, Pixel and iPhone.
- **The "9:41" in status bars looks like the device** — the iOS Simulator's semibold clock on iPhones, Roboto Medium on Android.
- **Pixel 9 Pro Fold renders at its real 390 dpi**, and any `spec:` device between the renderer's density steps draws at exactly its dpi.

### Insets and system UI

- **A device's status bar, navigation handle and camera are in the PNG** (`focus --device`), so an agent sees what the viewer shows.
- **Show inset areas labels each badge with its kind** (`STATUS`, `NAV`, `CAPTION`, `CUTOUT`, `OVERLAY`) and bolds the one that sets SAFE AREA.
- **`@Preview(showSystemUi = true)` hands the bar heights to insets read in composition** (`WindowInsets.statusBars.asPaddingValues()`, `getTop()`), in the PNG and the live view.
- **Apps targeting SDK below 35 no longer apply system bar insets twice** — use `focus --edge-to-edge on` for apps that enable edge-to-edge in their Activity.

### Previews and the viewer

- **More `@PreviewParameter` providers and multipreview annotations draw one card per value** — providers nested in a class or written as an `object` or `companion object`, and multipreview annotations declared inside another class.
- **Dragging an interactive preview keeps up with your hand when frames are slow.**
- **In windows 640 px wide or narrower, the file rail opens over the board**, so a group keeps two or more cards per row.
- **Switching devices and size-bar cells is quicker** — pictures already drawn are kept until you save, and the blur clears in a fifth of a second.

### Agents

- **The daemon stays up for an hour without use instead of 10 minutes** — set it with `prevue start --idle <minutes>` (`--idle 10` for the old behavior, `0` to never stop), which replaces the `PREVUE_IDLE_MIN` environment variable. Suggested by @easternkite.
- **`prevue paths` lists the old copies of Prevue's components** (about 118 MB each under `~/.prevue/toolchain/lib-*`) and marks the ones safe to delete.
- **`prevue scroll` answers right on a busy machine** — `passed` lists every item, whole-item scrolls answer `moved: true`, and one failed wheel scroll no longer stops the next.
- **`#N` in `scroll --until` and `touch --at` counts list items even when every item root has padding**, and counts headers too, so take N from `matches`.

### Fixes

- **KMP library modules in repositories with `org.gradle.configureondemand=true`** no longer fail on save with "unresolved reference" ([#210](https://github.com/kakao/prevue/issues/210)) — warm up once more. Reported by @DXMHXR.
- **`prevue setup` needs Java 21 or later and says so** instead of "Cannot build from the downloaded components — they need to be downloaded again" — install 21+ or point `PREVUE_JDK` at one.
- **A warmup that fails because of the JDK** (such as "Inconsistent JVM-target compatibility detected") picks another installed Java next time.
- **`prevue start` asks for `prevue setup` when `~/.prevue/toolchain` is gone** instead of the daemon dying with "JavaFX runtime components are missing".
- **Render failures lead with the real exception** (such as `java.lang.NoSuchMethodError`) instead of "View layout failed" or the blank-success warning "Compose 노드 없음 — 렌더는 성공했지만 Preview가 그린 노드가 없다".
- **A preview that needs an Activity says "This Preview needs an Activity"** instead of "Unexpected Context type when trying to resolve the context's Activity.".
- Also: a `ui-tooling` missing a node's file, line or bounds getter fails with a renderer-pairing message, Android status bars keep clear of large rounded corners, iPhone frames use the corner radius from safearea.info, iPhone Duo folded in landscape hides its status indicator, Pixel and iPhone menu names drop the repeated product name, multipreview annotations imported with `*` or ending in `L` expand, a picture whose shape differs from its frame keeps its proportions, the placeholder grows into the frame, a failed size-bar cell is retried once, quick size picks land on the last one, a rotating tablet stays inside a narrow panel, the live ring keeps its width while rotating, the header progress bar clears on disconnect, and ⌘-Tab while holding the mouse lifts the finger in the app.

### Thanks

- @DXMHXR for reporting KMP library modules failing on save with `configureondemand` ([#210](https://github.com/kakao/prevue/issues/210))
- @easternkite for the idea of letting you set how long the daemon stays up without use

## [0.22.1] — 2026-11-13

The README now leads with what Prevue does for you — five features, with pictures retaken in the 0.22 UI. Android device frames also get each device's measured screen corners.

- **The README is reorganized around five features** — your agent checking its own work, hot swap, pointing, interactive mode and light worktrees — under the new headline "Close Android Studio. Your Previews still show."
- Android device frames now use the measured screen corner radius of each device and posture (Pixel 9, Pixel 9 Pro Fold, Galaxy S26, Galaxy Z Fold8).

## [0.22.0] — 2026-11-12

![Prevue 0.22 — See what it's made of. See where it fits. A card beside an unfolded iPhone Duo names AddBar at DrinkDetailScreen.kt:291 with its size and modifiers, while the inset bands on the right and bottom show where the screen isn't safe](https://raw.githubusercontent.com/kakao/prevue/v0.22.0/assets/release-0.22.0.png)

**See what it's made of. See where it fits.** Point at an element and a card shows its composable, size and modifiers. Pick a device and your Composable gets its real insets, and Show inset areas draws the unsafe bands over the picture. The single view also gets one dock under the picture.

### See what it's made of

![Clicking beside the price on a drink card in a board of Pearl previews opens a card next to the picture with DrinkCard.kt:106, its size in dp, its modifiers and a tree of the elements around it; rows in the tree point at the whole drink card and the next one, and the Preview button jumps to MenuCardsPreview](https://raw.githubusercontent.com/kakao/prevue/v0.22.0/assets/release-0.22.0-pointing.webp)

- **Click an element → a card beside the picture** shows its composable, `file:line`, size and modifiers, with a tree to move around and a jump to its `@Preview`.
- **`prevue previews --of <composable>`** finds a composable's previews by name.

### See where it fits

![Changing devices from the dock with Show inset areas left on: S26, iPhone 17, iPhone Duo folded to its cover and unfolded, then S26 again, each redrawing inside its own SAFE AREA](https://raw.githubusercontent.com/kakao/prevue/913a690402a561dcacaef436316cf4fdf0be276f/assets/devices.gif)

- **Real device insets reach your Composable**, from [windowinsets.info](https://windowinsets.info/) and [safearea.info](https://safearea.info/).
- **Show inset areas** draws each inset band and the safe area.
- **Each device draws its own system UI** — Android, iOS and iPhone Duo status bars, in the browser only.
- **`showSystemUi = true` draws the bars**; off a device, turn them on or off from the dock or `focus --system-ui`.
- **Portrait, Landscape left and Landscape right on every device** (`focus --orientation`, Android naming).
- **Folding keeps the device the way you hold it.**

### Single view and board

- **One dock under the picture** replaces the side panel.
- **`prevue show <FQN>` opens on its file's board**, so Back and Esc work.
- **Board cards stay current** while you interact with one.
- **Flatter board** — 1 px borders, names above pictures, `@PreviewParameter` cards named by value.

### Starting and updating

- **The first start after updating downloads about 11 MB once** — run `prevue setup` when `health` asks.
- **Opening a file draws code changed while the daemon was off**, and a restarted daemon reuses the last one's compiles when nothing changed.

### Fixes

- **KMP library modules** with `implementation` dependencies no longer fail on save with "Unresolved reference" ([#129](https://github.com/kakao/prevue/issues/129)) — warm up once more. Thanks to @citytexi for the report and the fix ([#130](https://github.com/kakao/prevue/pull/130)).
- Also: `next` and `then` use the `prevue` that answered, and Original size keeps its aspect ratio.

### Thanks

@citytexi ([#129](https://github.com/kakao/prevue/issues/129), [#130](https://github.com/kakao/prevue/pull/130))

## [0.21.0] — 2026-11-02

![Prevue 0.21 — Kotlin Multiplatform, in your browser](https://raw.githubusercontent.com/kakao/prevue/v0.21.0/assets/release-0.21.0.png)

Name a file in commonMain and its previews come up in the browser and redraw on save, the same way Android ones do — Kotlin Multiplatform and Compose Multiplatform modules work end to end. Prevue also gets going on a Mac without Android Studio, finding an installed JDK by itself and saying what is missing (Java or the Android SDK) before anything is approved, and saving stays under a second even when you pause between edits.

### Kotlin Multiplatform

Prevue now draws commonMain previews of Kotlin Multiplatform and Compose Multiplatform modules. Like Android Studio, it draws them from the module's Android compilation, and iOS · web targets alongside are fine. It takes AGP 9's `com.android.kotlin.multiplatform.library` (variant `androidMain`) and the older `kotlin.multiplatform` + `com.android.library` pair. If you warmed up an app module with an earlier version, warm it up once more to pick all of this up.

![A board of KotlinConf's PartyAnimation previews; the pointer opens the Dark one in interactive mode, where lights, Kodees and confetti move, then goes back to the board](https://raw.githubusercontent.com/kakao/prevue/v0.21.0/assets/release-0.21.0-kmp.webp)
<sub>`PartyAnimationPreview` from the commonMain of the [KotlinConf app](https://github.com/JetBrains/kotlinconf-app/blob/907ce238e1ffe2472991eeb2d2bfa386bdb4ea8f/app/ui-components/src/commonMain/kotlin/org/jetbrains/kotlinconf/ui/components/PartyAnimation.kt) (Apache 2.0), opened in Prevue's interactive mode.</sub>

- **Warmup.** Previews come up from the dump of the Android app that includes the module. Warming up with a file of a KMP module takes that app's dump, even on a fresh clone where nothing is built yet (when several apps include it, it asks which one), and a module with no Android target says why.
- **Saving.** Prevue watches commonMain · androidMain and the intermediate source sets Android takes part in, so saving redraws without Gradle. That includes KMP modules of an included build under the repository (`includeBuild("components")`, as in Thunderbird's `components/ui/bolt`).
- **`expect` · `actual`.** Saving or opening a file with `expect` · `actual` declarations says it needs a Gradle build. It used to try compiling and fail with "'expect' and 'actual' declarations can be used only in multiplatform projects" plus advice to warm up the module. Now the picture stays as it was, marked stale with "needs a Gradle build", and redraws on its own when the build outputs change. Opening such a file changed since the last Gradle build, or bringing back an empty tab by saving one, draws from the Gradle build with the same mark instead of failing.
- **Compose Multiplatform resources (`Res`).** Fonts, images and strings from `composeResources` used to fail with "Missing resource … .cvr" or fall back to the default font. Prevue now takes the app's merged assets from the dump and draws them as the app does. A KMP module's `src/androidMain/res` and manifest are also watched for resource changes.
- **The older JetBrains `@Preview`** (`org.jetbrains.compose.ui.tooling.preview.Preview`) reads like the androidx one. Multipreview annotations built from it now expand, constants in its arguments (`widthDp = WIDE`) are read from the compiled class, and an aliased import still counts. Its `@PreviewParameter` providers already worked.
- **Viewer.** A KMP module's file names its source set in the subtitle (`feature:pearl · commonMain · debug`). In the open-files rail, a shared source set's file icon carries the Kotlin Multiplatform mark and a KMP module's androidMain an Android robot, in the official one-color logo (black, white in dark mode); Android-only files keep the plain file icon, and the icons are 18px. A shared source set's tab tooltip adds "Shared code · rendered with the Android build", and the first time you open such a file in a checkout, a note at the bottom says "commonMain renders with the app's Android build too. expect calls run the Android actual." until you close it (it steps aside while you look at other files). `prevue status` gains `kmp`, and `sourceSet` for the shown file and for each tab of a KMP module.
- **README.** The subtitle names Jetpack Compose and Compose Multiplatform, and a Compose Multiplatform badge joins the badge row, now regrouped into plain build, version and license badges and brand-colored ones for Claude Code, Codex, Jetpack Compose, Compose Multiplatform and JDK. Get started says to name a file in commonMain the same way, the board section says commonMain Previews are drawn from the module's Android compilation, and Supported lists which KMP modules work and which stop.

### Setup without Android Studio

- **Without Android Studio, Prevue finds an installed JDK by itself, and says so when there is none.** It used to run only on Android Studio's bundled Java or the JDK in `PREVUE_JDK`: a Mac with JDK 25 from Homebrew still stopped at "Java is missing", and with neither, `health` reported only the server as missing and `start` then failed with "FileNotFoundError: [Errno 2] No such file or directory". Now, with no `PREVUE_JDK`, it looks at Android Studio (`/Applications` and `~/Applications`), then `JAVA_HOME`, `Library/Java/JavaVirtualMachines`, Homebrew's `openjdk*` and SDKMAN, reading each JDK's version itself, and takes 25 first, then 21–24, then 26 or later. When none is 21 or later, `health` lists `jdk` under `missing` first, before any download or Gradle run is approved, saying where it looked (`jdkSearched`) and to run `brew install openjdk@25` (no sudo), and `start` stops with the same message before it opens the preparation screen or touches a running server; call again after installing and it is found with nothing to set. A Java older than 21 counts as missing too, so a `PREVUE_JDK` pointing at JDK 17 no longer passes `health` only for the server to fail after setup and warmup; the response names the version it found in `jdkVersion`. Previews were byte-identical on Android Studio's JBR 25, Temurin 21 and Temurin 25; 25 or later starts about a second faster. Thanks to @Dwite for the fix ([#29](https://github.com/kakao/prevue/pull/29)).
- **Without an Android SDK, `health` says so before anything is approved.** The preview server draws against the SDK's `android.jar`, found through `ANDROID_HOME`, then `ANDROID_SDK_ROOT`, then `~/Library/Android/sdk`. With none there, setup and warmup went ahead and the server then failed to start, leaving only "android.jar를 찾지 못했다" in its log. Now `health` lists `sdk` under `missing` right after `jdk`, with the folder it checked and how to install the SDK, and `start` stops with the same message before it opens the preparation screen. An SDK folder with no platform downloaded counts as missing, and an empty `ANDROID_HOME` is skipped the same way by both.

### Performance

- **Saving stays under a second when you pause between edits.** The preview server used to start the Kotlin compiler's environment over on every save, so with saves half a minute apart, compiling one file could climb from about 0.3 s to 0.6–1 s after a few saves and a save took longer than a second (KotlinConf's `PageTitle.kt`, a commonMain file). Now it keeps that environment between saves, as the Kotlin daemon does. On an Apple M4 Max, six to ten saves 30 seconds apart took a median of 0.64–0.79 s across four runs, against 0.63–1.19 s across five runs without it; a jar that Gradle rewrites in the meantime is still read fresh.

### Fixes

- **Projects whose module directories don't follow their Gradle paths work end to end.** When `settings.gradle` (or a settings plugin) moves a module with `projectDir` — `:widgets` living in `core/design/widgets` — saving a file failed to compile with "Unresolved reference" because it borrowed the app's classpath, and `wait` · `focus` · `scroll` · `touch` answered "No daemon" ([#30](https://github.com/kakao/prevue/issues/30)). The dump now records each module's directory from settings, so warm up once more to pick it up. Thanks to @sergei-lapin for the report and the fix ([#31](https://github.com/kakao/prevue/pull/31)).
- **A component no longer stretches when you pick a device in interactive mode.** A preview that sizes itself to its content, such as a card or a row, used to be drawn only as tall as its content. The viewer then stretched that picture to fill the device screen, so text looked tall and squeezed. It now draws at the device's screen size like a custom size does, with the component at the top left and the rest of the screen empty. The posture pictures drawn ahead and the CLI's PNG change the same way. The renderer takes whole dp only, so on devices whose screen does not divide evenly into dp (Pixel 9, Pixel 9 Pro Fold, Galaxy Z Fold8 and Fold8 Ultra) the picture can be one pixel off the panel size, for example 1079×2423 on a Pixel 9.
- **When the renderer or a project's `ui-tooling` doesn't pair with Prevue, the preview fails and names what's missing.** If a project's `androidx.compose.ui:ui-tooling` lacked the tree accessor Prevue reads, the picture still came out but pointing at it found nothing, with only the warning "Compose 노드 없음 — 렌더는 성공했지만 Preview가 그린 노드가 없다", which blamed the preview. Now that render fails with "Couldn't read the Compose tree from ComposeViewAdapter — this project's androidx.compose.ui:ui-tooling doesn't pair with Prevue's renderer (ComposeViewAdapter.getViewInfos$ui_tooling is missing)". On the renderer side, the internals Prevue uses to load, preload and swap your classes are now opened when the server starts, and when any is missing it stops there listing all of them ("The renderer doesn't pair with this Prevue — couldn't open renderer internals: …"), instead of failing partway through a later render or save.
- **When the preview server fails on its first start, `start` gives the reason.** On the first start after installing or updating, the JVM writes its startup cache to the log after the server exits, so the error read "The daemon didn't start — Removed temporary AOT configuration file …". Now it quotes the server's own failure line.
- **In Codex, the approval question keeps its reason.** When Prevue needed approval to read the build settings or reread resources, Codex often swapped the question's first clause for a note that the Prevue skill requires approval, so "This is the first time opening this module" or "Resources have changed" never reached you. Now the question is passed on whole, and any note on where the request comes from follows it as a separate short paragraph.

### Thanks

@Dwite ([#29](https://github.com/kakao/prevue/pull/29)) · @sergei-lapin ([#30](https://github.com/kakao/prevue/issues/30), [#31](https://github.com/kakao/prevue/pull/31))

## [0.20.2] — 2026-10-29

- **`prevue setup` works with only Android Studio's Java installed.** It used to stop with "Cannot find a Java installation … matching: {languageVersion=17}" unless JDK 17 was also installed ([#22](https://github.com/kakao/prevue/issues/22)). JDK 21 or later is enough now, as the README says. Reported by @sooppark.
- **Saving redraws projects built for Java 21.** When a saved file called an `inline` function from a module built for JVM 21, the redraw failed with "cannot inline bytecode built with JVM target 21 into bytecode that is being built with JVM target 17" ([#21](https://github.com/kakao/prevue/issues/21)). Prevue now compiles each saved file for the same JVM target Gradle used for that module. Reported by @sooppark.

## [0.20.1] — 2026-10-29

- **Reporting a problem has a form now.** New issues offer a "Not working" form that asks where Prevue stopped, your environment, and the size of your project, and the README links to it. To tell us about a screen you can't see in a Preview, use the pinned discussion instead.

## [0.20.0] — 2026-10-29

- **The daemon starts faster with JDK 25 or later** (Android Studio's bundled runtime is 25). The first daemon after an install or update records a class cache when it stops; later starts load it, which cuts about a second off the first Preview. The cache is about 200MB in `~/.prevue/aot` and shows up in `prevue paths`. Set `PREVUE_AOT=0` to turn it off.
- **The first Preview after `start` shows sooner when its file changed since your last Gradle build.** The daemon compiles that file while the renderer is still starting, instead of waiting behind compiler warmup, and draws the first picture only from the new code. Other files that look newer than the build are compiled with the next change, unless the opened file needs them.
- **The daemon uses less memory when you switch between large devices.** Moving back and forth between Fold8, Fold8 Ultra and a 1600×1600dp custom size for a long time used to peak at about 3.6GB. It now stays under 3GB, because the daemon caps its heap at 2GB and hands unused memory back sooner. Set `PREVUE_HEAP` to raise the cap.
- **The README headline now says it's for Compose.** It used to read only "Your agent finally sees the UI it builds."

## [0.19.0] — 2026-10-28

- **The plugin install is smaller.** Claude Code and Codex now download only the plugin itself, not the repository's README media, design prototypes, tests, or test fixtures. **Update the marketplace before the plugin this time** — a marketplace entry from before this release can no longer find the plugin.
- **A running daemon no longer breaks when the plugin's files are rebuilt or replaced under it.** It runs from its own copy, so drawing keeps working instead of failing with `NoClassDefFoundError`.
- **`prevue stop` reports only daemons that actually stopped.** A daemon that can't handle the stop request is now shut down with a signal instead of being counted as stopped while it kept its port. If one still won't stop, `stop` answers `ok:false` and lists it under `failed`.

## [0.18.3] — 2026-10-28

- **The README intro video is redrawn.** Hot swap now changes a whole board of Previews twice, layout then theme, and the every-screen part follows the same drink screen into its two-pane layout from 673 wide and onto a folding iPhone Duo.

## [0.18.2] — 2026-10-27

- **The README now opens with a 20-second intro video** and reads more naturally in English and Korean. Install and update share one section.

## [0.18.1] — 2026-10-26

- **Fixed blurry interactive frames when the same Preview is open in more than one window.** The daemon shrank the moving picture to the width of whichever window reported last and sent it to every window, so one small window (or a leftover headless browser) made a large window's animation a stretched thumbnail (945px drawn at 139px). Now each window's width is kept separately, frames go out at the widest window still attached, and closed windows drop out. Still frames were always full size.

## [0.18.0] — 2026-10-26

First public release.

- **Jetpack Compose `@Preview`s in the browser, without Android Studio.** Prevue renders them with headless layoutlib, and saving a file redraws them in about a second without Gradle. Gradle runs once, to read the build setup, and never touches your build files.
- **Your agent sees what it builds.** The Claude Code and Codex plugins let the agent open a Preview, wait for the redraw, and look at the picture itself, so it can check its own work.
- **Point instead of explaining.** Click anything in a Preview and the agent reads it as a file and line.
- **Every Preview on one board**, with an interactive mode that runs clicks and animations, a workspace that resizes the screen or switches devices (phones, foldables, tablets, iPhones), and quick open (`/` · `⌘K`).
- **One worktree, one daemon.** Each checkout draws with its own code, so several agents can work side by side.
- The viewer speaks English and Korean (`?lang=ko`, `prevue --lang ko`). The CLI and agent skills are English, and the agent relays them in your language.
- Licensed under Apache-2.0.

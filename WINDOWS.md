# Prevue on Windows (experimental)

Render Android Compose previews from PowerShell, or ask Codex to render them
through MCP. On Windows, build Prevue from source; the marketplace package
still uses a Unix shell launcher. If you already have a Windows build, go to
[Render a preview](#render-a-preview).

## Before you start

- **Python 3.10 or later**, available as `python` in PowerShell.
- **A complete JDK 21 or later** for the preview server. Set `JAVA_HOME` to
  its installation directory, or set `PREVUE_JDK` if you want to keep
  `JAVA_HOME` pointing to your project's build JDK.
- **Android SDK** with at least one platform installed. If your SDK is not
  at `AppData\Local\Android\Sdk` under your user profile, set `ANDROID_HOME`
  to its directory.
- **An Android project** with `gradlew.bat`, Compose `ui-tooling` 1.10 or
  later, and a Kotlin file containing an `@Preview`.
- **A filesystem with Windows access controls**, such as NTFS, for Prevue's
  local server files.

## Build from source

When replacing an earlier Windows build, stop each running project from the
**old** Prevue directory first: for example,
`.\bin\prevue.cmd stop --project 'C:\src\my-app'`. The new build may not find
servers started by the old one. After rebuilding, run `warmup` again for
projects you previously prepared. You do not need to delete the old files.

To build, install the Node version in
[`src/clients/viewer/.node-version`](src/clients/viewer/.node-version) and
make sure Git for Windows provides `sh` on `PATH`. The packaging step uses
`sh`; you do not need WSL. Set `JAVA_HOME` to a JDK 21 or later for this
build even if you use `PREVUE_JDK` to select the preview server's JDK.

Run these commands from the **Prevue source checkout**, not from your
Android project. If a command fails, stop there and resolve the error
before continuing.

```powershell
$dist = Join-Path (Get-Location) 'build/windows-reference'
npm.cmd ci --prefix src/clients/viewer
Push-Location src/server
.\gradlew.bat bakePlugin "-PbakeTo=$dist" -Pkotlin.compiler.execution.strategy=in-process
Pop-Location
node src/clients/viewer/build.mjs --out "$dist/viewer"
python tools/bake-client.py $dist --release
Set-Location $dist
```

The last command puts you in the built Prevue directory. Run the rest of
the commands in this guide from that directory.

## Render a preview

Set `$project` to your Android project's absolute path and replace the
example source path with one from that project.

```powershell
$project = 'C:\src\my-app'
$preview = Join-Path $project 'app\src\main\java\example\HomeScreen.kt'
.\bin\prevue.cmd doctor $preview
```

`doctor` tells you what is missing. If it reports a missing JDK or SDK,
fix that first and run `doctor` again. For a missing toolchain or missing
or stale project data, run the corresponding command:

| If `doctor` reports | Run | What it does |
| --- | --- | --- |
| `toolchain` | `.\bin\prevue.cmd setup` | Downloads the renderer and compiler. |
| `dump` | `.\bin\prevue.cmd warmup $preview` | Runs the project's Gradle wrapper to read its build settings. Only run it for a project you trust. |

If both are missing, run `setup` first. If `warmup` asks you to choose an
app module or build variant, follow the choice shown in its response.
If `doctor` lists only `server`, no preparation is needed. Run:

```powershell
.\bin\prevue.cmd show $preview
```

`show` starts the server if needed and renders the file's previews. Save
the Kotlin file to redraw. In the viewer, press `/` to search for another
preview file. `Esc` clears the query, or closes the search if the field
is empty. If the viewer did not open or
you closed its tab, run `.\bin\prevue.cmd open --project $project`. Use
`open` rather than pasting the raw `viewer` URL; the URL alone does not
authenticate the browser.

To stop the project server, run `.\bin\prevue.cmd stop --project $project`.
If the server does not respond to shutdown, Prevue reports the failure
rather than forcibly killing an unverified Windows process.

## Use Prevue from Codex

If you prefer to use Codex, register the built copy of Prevue as an MCP
server. You do not need to render a preview from PowerShell first.

```powershell
$entry = (Resolve-Path .\cli\clients\mcp\prevue_mcp.py).Path
codex mcp add prevue --env PYTHONUTF8=1 -- (Get-Command python.exe).Source -X utf8 $entry
codex mcp get prevue
```

Start a new Codex session and ask it to show the previews for your file,
using the file's absolute path. The registration refers to the built
directory by its absolute path. If you move that directory, remove the
registration with `codex mcp remove prevue` and register it again from
the new location.

- **`NeedsApproval`**: Codex needs your approval for a step such as
  downloading the toolchain (`setup`) or running your Gradle build (`warmup`).
- **`Blocked` with `networkBlocked: true`**: Codex cannot reach a running
  server at `127.0.0.1`. Registering MCP does not change sandbox permissions.
  Do not restart the server to fix this; try the PowerShell CLI outside
  the Codex session to isolate the issue.
- **`Blocked` with `authenticationFailed: true`**: Prevue could not verify
  the server. Check the Prevue installation and version before retrying.
  Do not start a replacement server in response to this error.

## If Gradle rejects the project path

Android Gradle Plugin can reject Windows project paths with non-ASCII
characters. If Gradle reports that error, use an Android checkout at a
path such as `C:\src\my-app`. This restriction is on the Android project;
the Prevue source checkout can contain spaces and Korean characters.

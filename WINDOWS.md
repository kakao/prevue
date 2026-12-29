# Prevue on Windows (experimental)

Ask Codex to render Android Compose previews through MCP. On Windows, build
Prevue from source; the marketplace package still uses a Unix shell launcher.
If you already have a Windows build, open PowerShell in the built directory
and [register Prevue with Codex](#use-prevue-from-codex).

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
python tools/bake-client.py $dist
Set-Location $dist
```

The last command puts you in the built Prevue directory. Run the rest of
the commands in this guide from that directory.

## Use Prevue from Codex

Register the built MCP server with Codex:

```powershell
$entry = (Resolve-Path .\runtime\clients\mcp\prevue_mcp.py).Path
codex mcp add prevue --env PYTHONUTF8=1 -- (Get-Command python.exe).Source -X utf8 $entry
codex mcp get prevue
```

Start a new Codex session and ask it to show the previews for your file,
using the file's absolute path. The registration refers to the built
directory by its absolute path. If you move that directory, remove the
registration with `codex mcp remove prevue` and register it again from
the new location.

For example, ask: “Show the Compose previews in
`C:\src\my-app\app\src\main\java\example\HomeScreen.kt`.” Save the Kotlin
file to redraw. Ask Codex to reopen the viewer if you close its tab, or to
stop the preview server when you finish.

- **`NeedsApproval`**: Codex needs your approval for a step such as
  downloading the toolchain (`setup`) or running your Gradle build (`warmup`).
  Only approve a Gradle build for a project you trust.
- **`Blocked` with `networkBlocked: true`**: Codex cannot reach a running
  server at `127.0.0.1`. Registering MCP does not change sandbox permissions.
  Check that the session allows local connections before retrying.
  Do not restart the server to fix this.
- **`Blocked` with `authenticationFailed: true`**: Prevue could not verify
  the server. Check the Prevue installation and version before retrying.
  Do not start a replacement server in response to this error.

## If Gradle rejects the project path

Android Gradle Plugin can reject Windows project paths with non-ASCII
characters. If Gradle reports that error, use an Android checkout at a
path such as `C:\src\my-app`. This restriction is on the Android project;
the Prevue source checkout can contain spaces and Korean characters.

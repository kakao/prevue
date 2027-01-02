<h1 align="center">
  <img src="assets/icon.png" width="40" height="40" alt="" align="absmiddle">&nbsp;Prevue
</h1>

<p align="center"><b>Android Studio 없이 보는 Compose Preview.</b></p>

<p align="center">저장하면 1초, 브라우저에서 다시 그려집니다.<br>에이전트도 같은 화면을 봅니다.</p>

<p align="center"><a href="README.md">English</a> | <b>한국어</b></p>

<div align="center">

[![build check](https://img.shields.io/badge/build-check-555?labelColor=0E1B2A)](https://github.com/kakao/prevue/actions/workflows/ci.yml)
[![version](https://img.shields.io/github/v/release/kakao/prevue?label=version&color=555&labelColor=0E1B2A)](CHANGELOG.md)
[![license](https://img.shields.io/badge/license-Apache--2.0-555?labelColor=0E1B2A)](LICENSE)
[![Claude Code](https://img.shields.io/badge/Claude%20Code%20plugin-D97757?logo=claude&logoColor=white)](#시작하기)
[![Codex](https://img.shields.io/badge/Codex%20plugin-000000?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTIyLjI4MTkgOS44MjExYTUuOTg0NyA1Ljk4NDcgMCAwIDAtLjUxNTctNC45MTA4IDYuMDQ2MiA2LjA0NjIgMCAwIDAtNi41MDk4LTIuOUE2LjA2NTEgNi4wNjUxIDAgMCAwIDQuOTgwNyA0LjE4MThhNS45ODQ3IDUuOTg0NyAwIDAgMC0zLjk5NzcgMi45IDYuMDQ2MiA2LjA0NjIgMCAwIDAgLjc0MjcgNy4wOTY2IDUuOTggNS45OCAwIDAgMCAuNTExIDQuOTEwNyA2LjA1MSA2LjA1MSAwIDAgMCA2LjUxNDYgMi45MDAxQTUuOTg0NyA1Ljk4NDcgMCAwIDAgMTMuMjU5OSAyNGE2LjA1NTcgNi4wNTU3IDAgMCAwIDUuNzcxOC00LjIwNTggNS45ODk0IDUuOTg5NCAwIDAgMCAzLjk5NzctMi45MDAxIDYuMDU1NyA2LjA1NTcgMCAwIDAtLjc0NzUtNy4wNzI5em0tOS4wMjIgMTIuNjA4MWE0LjQ3NTUgNC40NzU1IDAgMCAxLTIuODc2NC0xLjA0MDhsLjE0MTktLjA4MDQgNC43NzgzLTIuNzU4MmEuNzk0OC43OTQ4IDAgMCAwIC4zOTI3LS42ODEzdi02LjczNjlsMi4wMiAxLjE2ODZhLjA3MS4wNzEgMCAwIDEgLjAzOC4wNTJ2NS41ODI2YTQuNTA0IDQuNTA0IDAgMCAxLTQuNDk0NSA0LjQ5NDR6bS05LjY2MDctNC4xMjU0YTQuNDcwOCA0LjQ3MDggMCAwIDEtLjUzNDYtMy4wMTM3bC4xNDIuMDg1MiA0Ljc4MyAyLjc1ODJhLjc3MTIuNzcxMiAwIDAgMCAuNzgwNiAwbDUuODQyOC0zLjM2ODV2Mi4zMzI0YS4wODA0LjA4MDQgMCAwIDEtLjAzMzIuMDYxNUw5Ljc0IDE5Ljk1MDJhNC40OTkyIDQuNDk5MiAwIDAgMS02LjE0MDgtMS42NDY0ek0yLjM0MDggNy44OTU2YTQuNDg1IDQuNDg1IDAgMCAxIDIuMzY1NS0xLjk3MjhWMTEuNmEuNzY2NC43NjY0IDAgMCAwIC4zODc5LjY3NjVsNS44MTQ0IDMuMzU0My0yLjAyMDEgMS4xNjg1YS4wNzU3LjA3NTcgMCAwIDEtLjA3MSAwbC00LjgzMDMtMi43ODY1QTQuNTA0IDQuNTA0IDAgMCAxIDIuMzQwOCA3Ljg3MnptMTYuNTk2MyAzLjg1NThMMTMuMTAzOCA4LjM2NCAxNS4xMTkyIDcuMmEuMDc1Ny4wNzU3IDAgMCAxIC4wNzEgMGw0LjgzMDMgMi43OTEzYTQuNDk0NCA0LjQ5NDQgMCAwIDEtLjY3NjUgOC4xMDQydi01LjY3NzJhLjc5Ljc5IDAgMCAwLS40MDctLjY2N3ptMi4wMTA3LTMuMDIzMWwtLjE0Mi0uMDg1Mi00Ljc3MzUtMi43ODE4YS43NzU5Ljc3NTkgMCAwIDAtLjc4NTQgMEw5LjQwOSA5LjIyOTdWNi44OTc0YS4wNjYyLjA2NjIgMCAwIDEgLjAyODQtLjA2MTVsNC44MzAzLTIuNzg2NmE0LjQ5OTIgNC40OTkyIDAgMCAxIDYuNjgwMiA0LjY2ek04LjMwNjUgMTIuODYzbC0yLjAyLTEuMTYzOGEuMDgwNC4wODA0IDAgMCAxLS4wMzgtLjA1NjdWNi4wNzQyYTQuNDk5MiA0LjQ5OTIgMCAwIDEgNy4zNzU3LTMuNDUzN2wtLjE0Mi4wODA1TDguNzA0IDUuNDU5YS43OTQ4Ljc5NDggMCAwIDAtLjM5MjcuNjgxM3ptMS4wOTc2LTIuMzY1NGwyLjYwMi0xLjQ5OTggMi42MDY5IDEuNDk5OHYyLjk5OTRsLTIuNTk3NCAxLjQ5OTctMi42MDY3LTEuNDk5N1oiLz48L3N2Zz4%3D)](#시작하기)
![Jetpack Compose](https://img.shields.io/badge/Jetpack%20Compose-4285F4?logo=jetpackcompose&logoColor=white)
![Compose Multiplatform](https://img.shields.io/badge/Compose%20Multiplatform-7F52FF?logo=kotlin&logoColor=white)
![JDK](https://img.shields.io/badge/JDK%2021%2B-000000?logo=openjdk&logoColor=white)
[![Android Weekly](https://androidweekly.net/issues/issue-755/badge)](https://androidweekly.net/issues/issue-755)

</div>

<p align="center"><a href="#시작하기"><b>시작하기 →</b></a></p>

<p align="center">
  <img src="assets/intro.webp" width="1000"
       alt="Pearl 예제 앱으로 보는 가리키기 · 핫스왑 · 인터랙티브 · 모든 화면">
</p>
<p align="center"><sub>가리키기, 핫스왑, 인터랙티브, 모든 화면 — 모두 이 저장소의 예제 앱 Pearl(<a href="fixtures/pearl"><code>fixtures/pearl</code></a>)을 실제로 그린 화면입니다.</sub></p>

에이전트는 Compose 화면을 고칠 수는 있어도 볼 수는 없습니다. 그래서 고칠 때마다 사람이 Android Studio 빌드를 기다려 확인하고, 틀린 곳을 스크린샷으로 설명해 줘야 합니다.
Prevue는 저장할 때마다 1초 안팎으로 Preview를 다시 그려 에이전트에게 보여 줍니다. 에이전트가 혼자 고치고 확인하니, 사람은 다 된 화면만 보면 됩니다.

<p align="center">
  <img src="assets/agent-loop.ko.png" width="1000"
       alt="Prevue 이전과 이후의 UI 수정 루프 비교">
</p>

## 확인도 에이전트가 합니다

시안(Figma 프레임 · 스크린샷 · 목업)만 주면 됩니다. 에이전트가 고치고, 다시 그려진 Preview를 시안과 비교하고, 맞을 때까지 이 과정을 되풀이합니다. 사람은 다 된 화면을 브라우저에서 확인만 하세요.

```
이 스크린샷처럼 ForYouScreen 헤더 맞춰줘
```

<p align="center">
  <img src="assets/match.gif" width="640"
       alt="에이전트가 혼자 시안에 맞춰 Preview를 고치는 장면">
</p>

탭이나 드래그로 바뀌는 화면도 확인합니다. 에이전트가 Preview에 직접 터치를 보내고 바뀐 화면을 받아 봅니다.

## 핫스왑

저장하면 Gradle 없이 1초쯤 뒤에 Preview가 새로 뜹니다. 여백 · 색 · 문구 같은 값만 바꿨다면 0.2초쯤 걸립니다([벤치마크](#벤치마크)).
한 파일의 `@Preview`는 함수별로 묶여 보드 한 장에 펼쳐지고, 저장할 때마다 전부 다시 그려집니다. 에이전트와 사람이 같은 보드를 보니, 에이전트가 "다 됐어요"라고 할 때면 사람도 이미 결과를 보고 있습니다.

<p align="center">
  <img src="assets/hero.png" width="50%" alt="nowinandroid ForYouScreen.kt의 Preview 보드"><img src="assets/board-kotlinconf.png" width="50%" alt="KotlinConf 앱 commonMain의 TalkCard.kt 보드">
</p>
<p align="center"><sub>왼쪽: <a href="https://github.com/android/nowinandroid">Now in Android</a>(Apache-2.0) · 오른쪽: <a href="https://github.com/JetBrains/kotlinconf-app">KotlinConf 앱</a>, Compose Multiplatform(Apache-2.0)</sub></p>

Kotlin Multiplatform · Compose Multiplatform 모듈도 그대로 됩니다. commonMain Preview도 Android Studio처럼 그 모듈의 Android 쪽으로 컴파일해 그리므로, iOS나 웹 타깃이 같이 있어도 괜찮습니다. Compose Multiplatform 리소스(`Res`)도 앱과 똑같이 나옵니다.

화면 파일과 컴포넌트 파일을 오가며 고치더라도 한 번 연 파일은 왼쪽 목록에 남아 있습니다. `/`나 `⌘K`를 누르면 파일 이름 · 머리글자(`fys` → `ForYouScreen.kt`) · Preview 함수 이름으로 찾아 열 수 있습니다. 단축키 전체는 뷰어에서 `?`를 누르면 나옵니다.

## 모든 Preview를 한눈에

Preview 파일이 많아지면 이름이 기억나지 않아 찾기 어렵습니다. **모든 Preview** 화면은 프로젝트의 Preview 파일을 전부 카드로 늘어놓아, 이름을 몰라도 눈으로 훑어 고를 수 있게 합니다. 최근에 바뀐 파일이 맨 앞에 옵니다.
카드에는 그 파일의 Preview 그림과 파일 이름 · 패키지 · 모듈이 나옵니다. 카드를 누르면 앞의 몇 장을 펼쳐 보고, 그 파일의 보드로 넘어갈 수 있습니다.

<p align="center">
  <img src="assets/gallery.gif" width="1000"
       alt="모든 Preview에서 카드를 눌러 시트를 열고 보드로 들어가는 장면">
</p>

## 가리키기

고칠 곳을 말로 설명하기는 번거롭습니다. Preview에서 그 자리를 클릭하고 에이전트에게 할 일만 말하세요. 스크린샷도, "위에서 두 번째 카드" 같은 설명도 필요 없습니다.

```
이거 여백 좀 줄여줘
```

에이전트는 "이거"가 어느 파일 몇 번째 줄인지 압니다. 클립보드에도 `@경로#L줄`이 복사되니 터미널에 바로 붙여 넣어도 됩니다.

가리키면 그림 옆에 카드가 열립니다. 카드에는 이름 · 파일:줄 · 크기 · Modifier와 함께 주변 요소가 작은 트리로 나옵니다. 트리의 줄을 눌러 부모나 형제 요소를 가리키거나, 그 컴포저블을 호출하는 Preview로 건너갈 수 있습니다.

<p align="center">
  <img src="assets/pointing.gif" width="1000"
       alt="Preview를 클릭해 컴포저블의 파일 · 줄 · 크기를 보는 장면">
</p>

## 인터랙티브 모드

보드의 카드에서 `▶`를 누르면 Preview가 크게 열립니다. Android Studio의 Interactive Mode처럼 클릭하고 드래그하며 모션과 애니메이션을 확인할 수 있습니다.
소스를 고치지 않아도 화면 크기와 기기(Galaxy · Pixel · iPhone 18종)를 바꿀 수 있습니다. 화면을 가로로 돌리거나 폴더블을 접었다 펴 볼 수도 있습니다.

- **우측 하단 핸들을 끌어 크기를 바꿉니다** — 끌다 멈추거나 놓으면 그 크기로 다시 그려, 창 크기 클래스와 칸 배치가 바뀌는 것을 바로 봅니다.
- **실제 기기의 인셋이 컴포저블에 그대로 들어갑니다** — 값은 [windowinsets.info](https://windowinsets.info/) · [safearea.info](https://safearea.info/)에서 가져왔습니다.
- **인셋 영역 보기**를 켜면 인셋 띠와 안전 영역이 그림 위에 색으로 표시됩니다.
- **기기별 시스템 UI까지 그립니다** — Android · iOS · iPhone Duo의 상태 표시줄과 카메라가 브라우저 화면뿐 아니라 에이전트가 읽는 PNG에도 들어갑니다.

<p align="center">
  <img src="assets/resize.gif" width="100%" alt="우측 하단 핸들을 끌어 카페 화면을 휴대폰 배치에서 그리드 · 키오스크 배치로 넓혔다가 다시 좁히는 장면"><br>
  <img src="assets/devices.gif" width="49.2%" alt="인셋 영역을 켠 채 기기를 바꾸는 장면"><img src="assets/interactive-detail.gif" width="25.4%" alt="카드에서 상세 화면으로 넘어가는 애니메이션"><img src="assets/interactive-cup.gif" width="25.4%" alt="옵션을 누를 때마다 컵이 바뀌는 인터랙티브 Preview">
</p>

## 에이전트가 셋이어도 가볍게

Android Studio는 Preview 한 장을 보는 데도 Gradle · Kotlin 데몬까지 띄워 메모리를 8GB쯤 씁니다. 저희도 36GB Mac에서 에이전트 셋에게 워크트리를 하나씩 맡겼다가, Android Studio 세 개 때문에 스왑이 일어나 모든 작업이 느려졌습니다.

Prevue는 워크트리마다 가벼운 서버를 하나씩 띄웁니다.

- **메모리를 83% 적게 씁니다** — 서버 하나를 Android Studio와 비교한 값입니다([벤치마크](#벤치마크)).
- **창마다 따로 그립니다** — 두 에이전트가 동시에 저장해도 섞이지 않고, 한쪽만 저장하면 다른 창은 그대로입니다.

<p align="center">
  <img src="assets/worktrees.gif" width="1000"
       alt="워크트리 두 개가 각자 다시 그려지는 장면">
</p>

## 시작하기

Windows에서는 아래 macOS 설치 절차 대신 [Windows 실험 지원 안내](WINDOWS.md)를 따르세요.

### 요구 사항

- **macOS**와 [Node.js 24 이상](https://nodejs.org/). 플러그인에 필요한 JavaScript 패키지가 포함되어 있어 Python이나 패키지를 따로 설치할 필요가 없습니다.
- **Java** — Android Studio Ladybug(2024.2) 이상이 있으면 따로 준비할 것이 없습니다. 프로젝트가 JDK 17이어도 괜찮습니다.
  - 그보다 오래된 Android Studio에 들어 있는 Java 17로는 프리뷰 서버를 띄울 수 없습니다.
  - Android Studio가 없으면 JDK 21 이상을 설치하세요. `brew install openjdk@25`는 sudo 없이 설치되고, Prevue가 그 위치(또는 `Library/Java/JavaVirtualMachines` · SDKMAN)에서 알아서 찾습니다. JDK 25 이상이면 콜드 스타트가 1초쯤 빨라집니다.
  - 다른 JDK를 쓰고 싶을 때만 `PREVUE_JDK`에 경로를 넣어 주세요.
- **Android SDK** — 플랫폼을 하나 이상 설치해 두세요. SDK가 `~/Library/Android/sdk`에 있지 않으면 `ANDROID_HOME`에 그 경로를 넣어 주세요.
- **Jetpack Compose** — `androidx.compose.ui:ui-tooling` 1.10 이상(Compose BOM 2025.12.00 이상)이 필요합니다. 그보다 옛 판이면 프리뷰가 ui-tooling이 렌더러와 짝이 맞지 않는다는 실패로 나옵니다. 릴리즈마다 그때의 최신 stable과 alpha Compose로 그려 보고 내보냅니다.

### 설치

```sh
# Claude Code
claude plugin marketplace add https://github.com/kakao/prevue.git
claude plugin install prevue@prevue

# Codex
codex plugin marketplace add https://github.com/kakao/prevue.git
codex plugin add prevue@prevue
```

설치한 뒤에는 에이전트에게 파일 이름만 말하면 됩니다. 스킬을 직접 부르면 더 확실합니다(Claude Code는 `/prevue`, Codex는 `$prevue:prevue`).

```
ForYouScreen.kt Preview 실행해줘
```

Kotlin Multiplatform · Compose Multiplatform 프로젝트라면 commonMain의 파일 이름을 똑같이 말하면 됩니다.

> [!WARNING]
> 미리보기는 지정한 Kotlin 파일을 컴파일해 실행합니다. 출처를 알 수 없는 파일은 미리보기로 열지 마세요.

따로 설정할 것은 없습니다. 처음 실행할 때 필요한 준비는 에이전트가 진행하고, 단계마다 확인을 받습니다. 준비가 끝나면 브라우저가 열리고 그 파일의 `@Preview`가 모두 뜹니다.
Prevue는 프로젝트의 빌드 파일 · 플러그인 · 태스크를 바꾸지 않고, 프로젝트 안에 파일도 만들지 않습니다. Gradle은 모듈마다 처음 한 번만 돌고, 그 뒤로는 공용 모듈을 고쳐도 바로 다시 그립니다.

### 에이전트가 실행합니다

플러그인이 Prevue 도구(MCP 서버)를 함께 싣고, 에이전트는 이 도구로만 Prevue를 실행합니다. 직접 입력할 명령은 없습니다. `show`는 처음 두 장, `wait`는 바뀐 카드를 응답에 붙입니다. 컴파일 실패도 정상 응답으로 돌아와, 에이전트가 멈추지 않고 코드를 고쳐 다시 부릅니다.

에이전트가 Prevue를 찾지 못한다고 하면 **연결을 확인하세요.**

| | 연결됐는지 보기 | 연결되지 않았다면 |
|---|---|---|
| Claude Code | `claude mcp list`에 `plugin:prevue:prevue`가 연결됨으로 나옵니다 | `/mcp`에서 다시 연결하거나 Claude Code를 다시 시작합니다 |
| Codex | `codex mcp list`에 `prevue`가 enabled로 나옵니다 | Codex를 다시 시작합니다 |

그래도 연결되지 않으면 `node --version`을 확인하세요. Prevue는 에이전트의 `PATH`와 Homebrew에서 차례로 Node.js 24 이상을 찾습니다. 찾지 못하면 지원 버전을 `PATH`에 추가하고 에이전트를 다시 시작하세요.

**권한 요청을 거절하면** 에이전트는 거기서 멈추고 다른 방법으로 실행하지 않습니다. 준비되면 다시 부탁하고 허용해 주세요. Codex에서는 `setup`과 `warmup`에서 **Always allow**를 한 번 고르면 됩니다.

**알려진 제약**

- 뷰어는 에이전트를 통해서만 열립니다. 주소만 열면 프리뷰 대신 안내가 나옵니다. SSH 포트 포워딩으로 원격 브라우저에서 새 뷰어를 열 수도 없습니다.
- 스크립트나 터미널에서 Prevue를 따로 실행할 수 없습니다.

### 업데이트

아래 두 줄을 순서대로 실행하세요. 마켓플레이스를 먼저 갱신하지 않으면 새 버전이 있어도 "이미 최신"이라고 나옵니다.

```sh
# Claude Code — 재시작하거나 /reload-plugins를 실행해야 적용됩니다
claude plugin marketplace update prevue
claude plugin update prevue@prevue

# Codex — update 명령이 없어 add를 다시 실행합니다
codex plugin marketplace upgrade
codex plugin add prevue@prevue
```

**0.27 이하에서 업데이트한다면**

- **`prevue` 명령이 없어졌습니다.** 이 명령을 부르던 스크립트는 동작하지 않습니다. 대신 [에이전트에게 부탁하기](#에이전트에게-부탁하기)처럼 에이전트에게 말하세요.
- **업데이트한 뒤 에이전트를 다시 시작하세요.** 열려 있던 세션은 옛 버전을 계속 씁니다.
- **0.27에서 띄운 프리뷰 서버가 남아 있을 수 있습니다.** 새 버전을 막지는 않지만 1시간 동안 쓰지 않아 스스로 꺼질 때까지 메모리를 씁니다. 바로 끄려면 에이전트에게 Prevue 서버를 모두 꺼 달라고 하세요. 0.26 이하라면 업데이트하기 전에 꺼 주세요. 새 버전은 그 서버를 찾지 못합니다.

바뀐 내용은 [CHANGELOG.md](CHANGELOG.md)에서 볼 수 있습니다.
막히면 에이전트에게 Prevue 서버 로그를 읽어 달라고 하세요. 그래도 안 되면 [이슈로 알려 주세요](https://github.com/kakao/prevue/issues/new?template=not-working.yml).

## 지원 범위

| 되는 것 | 안 되는 것 |
|---|---|
| Android 모듈(app · library) | 순수 JVM 모듈 |
| Android 타깃이 있는 KMP · Compose Multiplatform 모듈¹ | Android 타깃이 없는 KMP 모듈, Gradle이 아닌 빌드(Amper 등) |
| commonMain 파일 — 저장하면 Gradle 없이 다시 그림 | `expect` · `actual`이 든 파일 — Gradle 빌드 전까지 이전 그림 |
| debug 계열 변형² | release 변형 |
| 최상위 `@Preview` 함수(Multipreview · `@PreviewParameter` 포함) | 클래스 안의 멤버 Preview |
| 실기기 없이 그려지는 컴포저블 | DI 컨테이너나 `AndroidView`가 필요한 Preview³ |

<sub>¹ AGP 9의 `com.android.kotlin.multiplatform.library`, 또는 `kotlin.multiplatform` + `com.android.library` · ² Android Studio의 Build Variants 기본 규칙대로 고르고, 다른 변형은 에이전트에게 말하면 됩니다 · ³ 실패 종류가 `DI` · `ANDROID_VIEW`로 표시됩니다</sub>

## 벤치마크

위 그림은 같은 작업을 Android Studio와 Prevue로 했을 때의 비교이고, 아래 그림은 바꾼 내용의 종류별로 새 그림이 뜨기까지 걸린 시간입니다.

<p align="center">
  <img src="assets/benchmark-vs.ko.png" width="1000"
       alt="Android Studio 대 Prevue 벤치마크">
</p>

<p align="center">
  <img src="assets/benchmark-redraw.ko.png" width="1000"
       alt="Prevue가 다시 그리는 속도">
</p>

- **측정 사양** — Apple Silicon 14코어 · RAM 36GB. Android Studio 2026.1.3은 2026-09-22에, Prevue(develop `feb5c6e`)는 2026-10-23에 측정했습니다
- **First Preview** — Android Studio는 프로젝트를 연 때부터, Prevue는 서버를 띄운 때부터 잽니다
- **Memory** — Android Studio는 IDE와 Gradle 데몬의 합계입니다. Prevue는 모듈을 오가며 오래 써도 최대 1.6GB였고, 1시간 쓰지 않으면 스스로 종료됩니다(시간은 에이전트에게 말해 바꿀 수 있습니다)
- **Disk** — JDK 25 이상에서는 `~/.prevue/aot`에 클래스 캐시 200MB 안팎이 더 듭니다
- **리터럴 · 리소스 값 저장**은 컴파일을 건너뛰어 더 빠릅니다

## 에이전트에게 부탁하기

도구 이름은 몰라도 됩니다. 하고 싶은 일을 편하게 말하세요.

| 이렇게 말하면 | 하는 일 |
|---|---|
| "Prevue 뷰어 다시 열어줘" | 닫은 뷰어를 브라우저에 다시 엽니다 |
| "Prevue 서버 꺼줘" | 그 저장소의 서버를 끕니다. "모두 꺼줘"라고 하면 떠 있는 서버를 전부 끕니다 |
| "Prevue 서버 로그 읽어줘" | 왜 막혔는지 찾습니다 |
| "Prevue가 용량을 얼마나 써?" | 내려받은 구성 요소, 빌드 설정, 그림의 위치와 크기를 알려 줍니다. 지울 곳을 고를 때 씁니다 |

## Contributors

<a href="https://github.com/kakao/prevue/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=kakao/prevue" />
</a>

## License

This software is licensed under the Apache 2 license, quoted below.

Copyright 2026 Kakao Corp. http://www.kakaocorp.com

Licensed under the Apache License, Version 2.0 (the "License"); you may not use this project except in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0.

Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

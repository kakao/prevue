# 네이티브 그리기 모듈 빌드

HTML 내보내기가 브라우저에서 쓰는 그리기 모듈(`native.wasm`)을 공개 AOSP 소스에서 만듭니다.
layoutlib의 네이티브 라이브러리를 Emscripten으로 컴파일합니다.

## 빌드

저장소 루트에서 `node src/export/native/build.mts --out <폴더>`를 실행합니다.
출력 폴더를 생략하면 `src/export/native/dist/`에 씁니다.

- Linux x64 또는 macOS arm64에서 저장소의 `.node-version`에 맞는 Node.js, Git, curl, tar(xz), patch, JDK 21 이상을 사용합니다.
- Emscripten이 내부에서 Python 3을 사용합니다. 컴파일러용 Node.js는 빌드 스크립트가 따로 받습니다.
- 소스 커밋과 도구·layoutlib JAR의 해시를 고정합니다. 내려받은 파일과 중간 결과는 `src/export/native/.work/`에 둡니다. `PREVUE_NATIVE_WORK`로 이 경로를 바꿀 수 있습니다.

이 폴더나 서버의 layoutlib 버전, 네이티브 빌드 워크플로가 바뀌면 CI의 **Export native module**이 모듈을 다시 만듭니다.
결과물 네 파일이 `dist/`와 다르면 머지를 막습니다. 교체할 때는 그 실행의 `export-native` 첨부 파일을 `dist/`에 풉니다.

## 빌드 조건

- `aconfig/`의 플래그는 layoutlib 바이너리에서 읽습니다. 서버와 다르면 픽셀이 달라집니다.
- `-DNDEBUG`가 없으면 Skia가 디버그 판으로 빌드되어 layoutlib이 지나가는 자리에서 멈춥니다.
- `-Werror=return-type`이 없으면 Wasm 분기가 없는 함수가 값을 반환하지 않고 끝날 수 있습니다.
- 모든 모듈이 같은 `SK_USER_CONFIG_HEADER`를 봐야 바이트 순서가 일치합니다.
- 첫 링크 결과를 실행해 등록된 클래스와 호출 규약을 알아낸 뒤 바인딩을 다시 만들고 링크합니다.

## layoutlib 버전을 올릴 때

1. 서버의 `libs.versions.toml`에 맞춰 `sources.tsv`의 AOSP 커밋과 `build.mts`의 JAR 해시를 바꿉니다.
2. 소스를 준비하고 macOS에서 아래 명령으로 헤더를 갱신합니다. 라이브러리는 layoutlib-runtime의 `data/mac-arm/lib64/libandroid_runtime.dylib`입니다. 17.1.0은 `platform/build/release` 커밋 `1dd4bb079b8d`의 `cp4a`를 사용합니다.
3. 패치가 올바른 위치에 적용됐는지 확인합니다. 문맥이 짧은 패치는 엉뚱한 자리에 들어가도 성공할 수 있습니다.
4. 다시 빌드한 모듈로 내보낸 화면이 서버와 픽셀까지 같은지 확인합니다.

```sh
node src/export/native/tools/headers/regenerate.mts \
  --library <libandroid_runtime.dylib> --build-release <platform/build/release> --release cp4a
```

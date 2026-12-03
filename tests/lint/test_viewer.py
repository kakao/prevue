"""뷰어 날값 린트가 심은 위반을 잡고 지켜진 모양은 놓아주는지 — tools/lint.sh 가 판정 전에 먼저 돌린다."""

import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "lint"))
import viewer  # noqa: E402


def css(text):
    return [rule for _, rule, _ in viewer.css_findings(text)]


def decl(body, selector=".a"):
    return css("%s { %s }" % (selector, body))


def js(text):
    return [rule for _, rule, _ in viewer.js_findings(text)]


class NodeDeps(unittest.TestCase):
    def problem(self, files, which=lambda _: "/bin/node"):
        with tempfile.TemporaryDirectory() as root:
            for path, text in files.items():
                full = os.path.join(root, path)
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, "w") as f:
                    f.write(text)
            return viewer.node_deps_problem(root, which=which)

    PACKAGE = {viewer.TYPESCRIPT: '{"main": "./lib/typescript.js"}', "viewer-src/node_modules/typescript/lib/typescript.js": ""}

    def test_typescript_가_없으면_npm_ci_를_안내한다(self):
        self.assertIn("npm ci --prefix viewer-src", self.problem({}))

    def test_받다_멈춰_진입_파일이_없으면_없는_것이다(self):
        self.assertIsNotNone(self.problem({viewer.TYPESCRIPT: '{"main": "./lib/typescript.js"}'}))
        self.assertIsNotNone(self.problem({viewer.TYPESCRIPT: '{"main": "./lib/'}))

    def test_node_가_없으면_그것을_말한다(self):
        self.assertIn("node 가 PATH 에 없다", self.problem(self.PACKAGE, which=lambda _: None))

    def test_둘_다_있으면_문제가_없다(self):
        self.assertIsNone(self.problem(self.PACKAGE))

    def test_이_저장소의_의존을_판정한다(self):
        self.assertIsNone(viewer.node_deps_problem())

    def test_JSX_검사는_node_를_띄우기_전에_그_판정으로_멈춘다(self):
        with self.assertRaises(RuntimeError) as caught:
            viewer.jsx_findings({"a.tsx": "const C = () => <div />;"}, deps_problem=lambda: "의존 없음")
        self.assertEqual(str(caught.exception), "의존 없음")


class ReactStyles(unittest.TestCase):
    def test_jsx_style의_날값을_모두_잡는다(self):
        cases = {
            'color: "red"': "viewer/raw-color",
            'fontSize: 13': "viewer/raw-type",
            'borderRadius: 5': "viewer/raw-corner",
            'boxShadow: "0 2px 4px var(--outline)"': "viewer/raw-shadow",
            'transition: "opacity 200ms ease"': "viewer/raw-motion",
            'padding: 9': "viewer/raw-space",
            'color: "var(--gray-light-5)"': "viewer/primitive",
            'color: "var(--art-bg)"': "viewer/art-token",
        }
        source = "\n".join("const C%d = () => <div style={{ %s }} />;" % (i, body) for i, body in enumerate(cases))
        found = viewer.jsx_findings({"seed.tsx": source})
        for line, rule in enumerate(cases.values(), 1):
            self.assertIn(("seed.tsx", line, rule), [(p, n, r) for p, n, r, _ in found])

    def test_style_변수와_펼침과_조건도_검사한다(self):
        text = 'const raw = "red"; const base = {color: raw}; const style = {...base, padding: 9}; const C = () => <div style={true ? style : {fontSize: 13}} />;'
        found = [r for _, _, r, _ in viewer.jsx_findings({"seed.tsx": text})]
        for rule in ("viewer/raw-color", "viewer/raw-space", "viewer/raw-type"):
            self.assertIn(rule, found)

    def test_역할_토큰과_계산_치수는_둔다(self):
        source = 'const C = ({width}: {width: number}) => <div style={{color: "var(--on-surface)", font: "var(--type-body-medium)", padding: "var(--space-8)", borderRadius: "var(--corner-medium)", boxShadow: "var(--elevation-1)", transition: "opacity var(--duration-short4) var(--easing-standard)", width}} />;'
        self.assertEqual(viewer.jsx_findings({"good.tsx": source}), [])

    def test_원본만_훑고_번들과_개발_출력은_뺀다(self):
        with tempfile.TemporaryDirectory() as root:
            paths = ("viewer-src/a.css", "viewer-src/a.ts", "viewer-src/a.tsx", "viewer-src/static/a.js",
                     "viewer-src/node_modules/a.ts", "viewer-src/storybook-static/a.js", "plugin/viewer/js/viewer.js", "plugin/viewer/js/resize-scene.js", "plugin/viewer/tokens.css")
            for path in paths:
                full = os.path.join(root, path)
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, "w") as f:
                    f.write("")
            self.assertEqual(set(viewer.files(root)), set(paths[:4]))


class ViewerStructure(unittest.TestCase):
    def test_준비_스타일과_사전을_컴포넌트에서_직접_부르면_실패다(self):
        component = "viewer-src/src/preparation/PreparationScene.tsx"
        board = "viewer-src/src/components/PreviewBoard.tsx"
        found = viewer.jsx_findings({
            component: "import '../../static/preparation.css';",
            board: "export { phrase } from '../runtime/strings.js';\nconst dict = import('../runtime/strings');",
            "viewer-src/stories/preparation.tsx": "import '../static/preparation.css';",
            "viewer-src/src/main.tsx": "import { phrase } from './runtime/strings';",
        })
        self.assertCountEqual(found, [
            (component, 1, "viewer/preparation-css-import", "../../static/preparation.css"),
            (board, 1, "viewer/strings-import", "../runtime/strings.js"),
            (board, 2, "viewer/strings-import", "../runtime/strings"),
        ])

    def test_스트림과_보드_카드의_src를_JSX에_두면_실패다(self):
        shell = "viewer-src/src/components/WorkspaceShell.tsx"
        board = "viewer-src/src/components/PreviewBoard.tsx"
        found = viewer.jsx_findings({
            shell: '\n'.join([
                'const C = () => <img src="/stream" id={"shot"} />;',
                'const target = { id: "shot" };',
                'const D = () => <img {...target} {...{src: "/stream"}} />;',
                'const id = "shot"; const source = "src";',
                'const E = () => <img {...{ id, [source]: url }} />;',
                'const Good = ({src}) => <img id="shot" {...{[src]: url}} />;',
            ]),
            board: '\n'.join([
                'const Card = () => <div className="cstage"><img ref={img} src={url} /></div>;',
                'const image = { src: url };',
                'const Next = () => <img ref={img} {...{ ...image }} />;',
                'const Good = () => <img ref={img} />;',
            ]),
            "viewer-src/src/components/Gallery.tsx": 'const Card = () => <img {...{src: url}} />;',
        })
        self.assertCountEqual(found, [
            (shell, 1, "viewer/image-src", "#shot"),
            (shell, 3, "viewer/image-src", "#shot"),
            (shell, 5, "viewer/image-src", "#shot"),
            (board, 1, "viewer/image-src", "보드 카드 img"),
            (board, 3, "viewer/image-src", "보드 카드 img"),
        ])

    def test_준비_서버가_내주지_않는_추가_청크는_실패다(self):
        script = r"""
            import assert from 'node:assert/strict';
            import { checkChunkNames } from './viewer-src/chunk-names.mjs';
            const valid = ['js/viewer.js', 'js/preparation-start.js', 'js/preparation-scene.js',
              'js/react.js', 'js/strings.js', 'js/messages.js', 'js/motion.js'];
            checkChunkNames(valid, ['motion']);
            assert.throws(() => checkChunkNames([...valid, 'js/shared.js'], ['motion']), /js\/shared\.js/);
        """
        result = subprocess.run(["node", "--input-type=module", "-e", script], cwd=viewer.REPO, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)


class Color(unittest.TestCase):
    def test_날색(self):
        for bad in ("color: #fff", "background: #1f232880", "border: 1px solid red", "color: rgb(0 0 0 / .5)",
                    "background: linear-gradient(white, var(--surface))", "fill: hsl(0 0% 0%)",
                    "background: color-mix(in srgb, var(--pick) 50%, transparent)", "box-shadow: var(--x, 0 0 0 1px #000)"):
            self.assertIn("viewer/raw-color", decl(bad), bad)

    def test_토큰_투명_현재색은_둔다(self):
        for ok in ("color: var(--on-surface)", "background: transparent", "fill: currentColor", "border-color: inherit",
                   "mask: url(#fade)", "background: linear-gradient(var(--error-container) 0 0), var(--surface)",
                   "white-space: nowrap", "animation-name: wait"):
            self.assertEqual(decl(ok), [], ok)

    def test_그림_블록_안에서도_색은_본다(self):
        art = "/* 그림 시작 — 시험 */\n.a { color: #fff; background: var(--art-bg); }\n/* 그림 끝 */"
        self.assertEqual(css(art), ["viewer/raw-color"])


class Type(unittest.TestCase):
    def test_글자_날값(self):
        for bad in ("font: 600 14px/1.5 sans-serif", "font-size: 13px", "font-weight: 700", "font-weight: bold",
                    "line-height: 18px", "line-height: 1.45", "letter-spacing: .01em", "font-family: Menlo, monospace"):
            self.assertEqual(decl(bad), ["viewer/raw-type"], bad)

    def test_역할_한_줄과_굵기_토큰은_둔다(self):
        for ok in ("font: var(--type-body-medium)", "font: inherit", "font-weight: var(--weight-semibold)",
                   "font-family: var(--font-mono)", "line-height: 0", "letter-spacing: normal", "font-variant-numeric: tabular-nums"):
            self.assertEqual(decl(ok), [], ok)


class Corner(unittest.TestCase):
    def test_모서리_날값(self):
        for bad in ("border-radius: 6.3px", "border-top-left-radius: 2px", "border-radius: 50%", "border-radius: 0 0 4px 4px",
                    "border-radius: calc(var(--corner-small) * 3)"):
            self.assertEqual(decl(bad), ["viewer/raw-corner"], bad)

    def test_모서리_토큰은_둔다(self):
        for ok in ("border-radius: var(--corner-medium)", "border-radius: 0", "border-radius: inherit",
                   "border-radius: 0 0 var(--corner-large) var(--corner-large)", "border-radius: var(--board-radius, var(--corner-medium))"):
            self.assertEqual(decl(ok), [], ok)


class Shadow(unittest.TestCase):
    def test_그림자_날값(self):
        for bad in ("box-shadow: 0 2px 4px var(--outline)", "box-shadow: var(--elevation-1), 0 8px 24px -4px var(--scrim)",
                    "text-shadow: 0 1px 0 var(--surface)", "filter: drop-shadow(0 1px 2px var(--scrim))",
                    "box-shadow: 0 0 0 calc(1px + 2px) var(--outline)", "box-shadow: 0 0 0 calc(4px / 2) var(--outline)",
                    "box-shadow: 0 0 0 calc(1px / var(--k)) var(--outline)",
                    "box-shadow: 0 0 0 calc(2px / var(--spin-s, 1)) var(--live)", "box-shadow: 0 0 0 calc(2px / var(--z, 1) / var(--k)) var(--live)"):
            self.assertEqual(decl(bad), ["viewer/raw-shadow"], bad)

    def test_단계와_고리는_둔다(self):
        for ok in ("box-shadow: var(--elevation-2)", "box-shadow: 0 0 0 2px var(--live), var(--elevation-2)",
                   "box-shadow: inset 0 0 0 .5px var(--outline-variant)", "box-shadow: none", "filter: var(--elevation-2-filter)",
                   "filter: grayscale(.6)", "box-shadow: var(--board-shadow, none)",
                   "box-shadow: 0 0 0 calc(1px / var(--z, 1)) var(--outline-variant)",
                   "box-shadow: 0 0 0 calc(2px / var(--z, 1) / var(--spin-s, 1)) var(--live)"):
            self.assertEqual(decl(ok), [], ok)


class Motion(unittest.TestCase):
    def test_시간_이징_날값(self):
        for bad in ("transition: opacity 200ms", "animation: spin .9s linear infinite", "transition-duration: .3s",
                    "animation-delay: 40ms", "transition-timing-function: ease-in-out", "animation: wait var(--duration-short4) ease infinite",
                    "transition: transform var(--duration-short4) cubic-bezier(.2, 0, 0, 1)",
                    "animation-delay: calc(80ms + var(--i, 0) * 20ms)", "transition: opacity var(--fade, 520ms)",
                    "animation: sweep calc(var(--duration-long4) * 2) var(--easing-standard) infinite",
                    "transition: opacity calc(var(--duration-short1) * 7) var(--easing-standard)"):
            self.assertEqual(decl(bad), ["viewer/raw-motion"], bad)

    def test_토큰_0초_linear_배수는_둔다(self):
        for ok in ("transition: opacity var(--duration-short4) var(--easing-standard), visibility 0s linear var(--duration-short4)",
                   "transition-delay: 0s", "animation: spin var(--duration-extra-long3) linear infinite", "animation: none",
                   "animation-delay: calc(var(--motion-stagger) * (4 + var(--i, 0)))",
                   "animation: wait var(--duration-extra-long2) var(--easing-standard) infinite alternate"):
            self.assertEqual(decl(ok), [], ok)


class Space(unittest.TestCase):
    def test_간격_날값(self):
        for bad in ("padding: 12px", "margin: 0 -4px", "gap: 2px 16px", "margin-right: .4em", "padding: calc(var(--x) + 16px)",
                    "row-gap: 6px", "padding-inline: 1rem", "padding: calc(var(--space-8) * 2)", "gap: calc(var(--space-4) / 2)"):
            self.assertEqual(decl(bad), ["viewer/raw-space"], bad)

    def test_단계_0_auto_비율은_둔다(self):
        for ok in ("padding: var(--space-8)", "margin: 0 auto", "gap: 0", "margin: calc(var(--space-4) * -1)",
                   "padding-left: 50%", "gap: var(--space-4) var(--space-12)", "padding: calc(var(--space-8) + var(--space-4))"):
            self.assertEqual(decl(ok), [], ok)

    def test_배치_치수는_막지_않는다(self):
        for ok in ("width: 320px", "top: calc(100% + 8px)", "height: 28px", "inset: -60px 0 auto", "border: 1.5px solid var(--outline)",
                   "outline-offset: 3px", "min-width: 150px", "transform: translateY(-50%) scale(1.025)",
                   "scroll-margin: calc(var(--bar-h) + 56px) 0 16px"):
            self.assertEqual(decl(ok), [], ok)


class Tokens(unittest.TestCase):
    def test_원시값을_바로_쓰면_실패다(self):
        self.assertEqual(decl("color: var(--gray-light-9)"), ["viewer/primitive"])
        self.assertEqual(decl("background: var(--blue-dark-muted)"), ["viewer/primitive"])
        self.assertEqual(decl("font-size: var(--size-14)"), ["viewer/primitive"])

    def test_굵기_서체_간격_단계는_둔다(self):
        self.assertEqual(decl("font-weight: var(--weight-medium); font-family: var(--font-sans); gap: var(--space-8)"), [])

    def test_그림_토큰은_그림_블록_밖에서_실패다(self):
        self.assertEqual(decl("color: var(--art-ink)"), ["viewer/art-token"])
        self.assertEqual(decl("background: var(--device-body)"), ["viewer/art-token"])
        self.assertEqual(decl("color: var(--on-avatar)"), ["viewer/art-token"])


class ArtBlock(unittest.TestCase):
    def test_그림_블록은_색만_본다(self):
        art = ("/* 그림 시작 — 시험 */\n.p { border-radius: 21px; transition: opacity 900ms; font-size: calc(var(--w) * .069);"
               " margin: -7px; color: var(--art-ink); box-shadow: 0 12px 28px -18px var(--art-shape-shadow); }\n/* 그림 끝 */\n"
               ".q { border-radius: 21px; }")
        self.assertEqual(css(art), ["viewer/raw-corner"])

    def test_짝이_안_맞으면_실패다(self):
        self.assertEqual(css("/* 그림 시작 */ .p { color: var(--art-ink); }"), ["viewer/art-marker", "viewer/art-token"])
        self.assertEqual(css(".p { color: var(--surface); } /* 그림 끝 */"), ["viewer/art-marker"])
        self.assertIn("viewer/art-marker", css("/* 그림 시작 */ /* 그림 시작 */ .p { color: var(--art-ink); } /* 그림 끝 */"))

    def test_그림_토큰이_없는_블록은_실패다(self):
        self.assertEqual(css("/* 그림 시작 — 크롬을 숨겼다 */\n.bar { padding: 13px; }\n/* 그림 끝 */"), ["viewer/art-marker"])

    def test_그림이라는_말로_시작하는_보통_주석은_표시가_아니다(self):
        self.assertEqual(css("/* 그림이 올 자리 */\n.ph { padding: 16px; }"), ["viewer/raw-space"])


class LocalVariable(unittest.TestCase):
    def test_지역_변수는_쓰이는_자리의_규칙으로_본다(self):
        self.assertEqual(css(":root { --pad: 13px; }\n.a { padding: var(--pad); }"), ["viewer/raw-space"])
        self.assertEqual(css(":root { --r: 5px; }\n.a { border-radius: var(--r); }"), ["viewer/raw-corner"])
        self.assertEqual(css(":root { --c: #fff; }\n.a { color: var(--c); }"), ["viewer/raw-color"])
        self.assertEqual(css(".a { --fade: 300ms; transition: opacity var(--fade); }"), ["viewer/raw-motion"])

    def test_배치에만_쓰는_지역_변수는_둔다(self):
        self.assertEqual(css(":root { --bar-h: 44px; --tabs-h: 0px; }\n.a { height: calc(var(--bar-h) + var(--tabs-h)); }"), [])
        self.assertEqual(css(".a { --deco: var(--duration-short4); transition: filter var(--deco) var(--easing-standard); }"), [])
        self.assertEqual(css(":root { --w: calc(var(--bar-h) * 2); }\n.a { width: var(--w); }"), [])
        self.assertEqual(css(":root { --pad: calc(var(--space-4) * 3); }\n.a { padding: var(--pad); }"), ["viewer/raw-space"])

    def test_파일을_넘어_쓰임을_모은다(self):
        uses = viewer.usage(viewer.parse_css(".b { gap: var(--gap); }")[0])
        self.assertEqual([r for _, r, _ in viewer.css_findings(":root { --gap: 24px; }", uses)], ["viewer/raw-space"])


class Parse(unittest.TestCase):
    def test_주석_문자열_미디어_키프레임(self):
        text = ('/* .x { padding: 12px } */\n.a[data-x="a;b{c}"] { content: "16px; #fff"; }\n'
                "@media (max-width: 600px) { .b { padding: 0; } }\n@keyframes wait { 50% { opacity: .55; } }")
        self.assertEqual(css(text), [])

    def test_줄과_증거(self):
        found = viewer.css_findings(".a {\n  color: var(--on-surface);\n  padding: 0  12px !important;\n}")
        self.assertEqual(found, [(3, "viewer/raw-space", "12px")])

    def test_미디어_안의_선언도_본다(self):
        found = viewer.css_findings("@media (max-width: 600px) {\n.a { gap: 8px; }\n}")
        self.assertEqual(found, [(2, "viewer/raw-space", "8px")])


class Js(unittest.TestCase):
    def test_색_리터럴(self):
        self.assertEqual(js("el.style.background = '#fff';"), ["viewer/raw-color"])
        self.assertEqual(js("Object.assign(el.style, { borderColor: 'red' });"), ["viewer/raw-color"])
        self.assertEqual(js("const c = 'rgb(1, 2, 3)';"), ["viewer/raw-color"])
        self.assertEqual(js("const m = `<rect fill=\"#000\"/>`;"), ["viewer/raw-color"])
        self.assertEqual(js("el.style.cssText = 'color: white; padding: 0';"), ["viewer/raw-color"])
        self.assertEqual(js("el.style.setProperty('--arrival-color', 'tomato');"), ["viewer/raw-color"])
        self.assertEqual(js("const body = { tone: '#23262c' };"), ["viewer/raw-color"])

    def test_계산한_색_토큰_이름은_둔다(self):
        for ok in ("return `rgb(${r},${g},${b})`;", "const m = `color-mix(in srgb, var(--device-shade) ${a}%, transparent)`;",
                   "Object.assign(s, { borderColor: 'transparent', color: 'var(--on-surface)' });",
                   "const palettes = ['blue', 'warm', 'original'];", "host.dataset.palette = 'blue';",
                   "const g = `<svg fill=\"currentColor\"><path fill=\"url(#fade)\"/></svg>`;", "find('#fade');"):
            self.assertEqual(js(ok), [], ok)

    def test_모션_시간(self):
        self.assertEqual(js("el.animate(k, { duration: 300, easing: motionToken('--easing-standard') });"), ["viewer/raw-motion"])
        self.assertEqual(js("el.animate(k, { duration: i === 0 ? 320 : 220 });"), ["viewer/raw-motion"])
        self.assertEqual(js("el.animate(k, 300);"), ["viewer/raw-motion"])
        self.assertEqual(js("el.animate(k, 1e3);"), ["viewer/raw-motion"])
        self.assertEqual(js("el.animate(k, { duration: 1e3 });"), ["viewer/raw-motion"])
        self.assertEqual(js("el.animate(k, { duration: ms, easing: 'ease-out' });"), ["viewer/raw-motion"])
        self.assertEqual(js("el.style.transition = 'opacity 200ms';"), ["viewer/raw-motion"])
        self.assertEqual(js('el.style.transition = "box-shadow 550ms var(--easing-standard)";'), ["viewer/raw-motion"])
        self.assertEqual(js("host.style.setProperty('--fade', '300ms');"), ["viewer/raw-motion"])
        self.assertEqual(js("const e = 'cubic-bezier(.2, 0, 0, 1)';"), ["viewer/raw-motion"])

    def test_토큰_계산_타이머는_둔다(self):
        for ok in ("el.animate(k, { duration: motionMs('--duration-short4'), easing: motionToken('--easing-standard') });",
                   "el.animate(k, { duration: duration * .8, fill: 'forwards' });", "el.animate(k, { duration, easing: 'linear' });",
                   "setTimeout(drop, 800);", "el.style.setProperty('--x', `${Math.round(v)}ms`);",
                   "const d = `M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75`;",
                   "el.style.transition = `box-shadow var(--duration-long3) var(--easing-standard)`;",
                   "// el.style.transition = 'opacity 200ms'\nconst a = 1;", "const t = '2.5초 뒤';"):
            self.assertEqual(js(ok), [], ok)

    def test_정규식_리터럴과_템플릿_안의_문자열(self):
        self.assertEqual(js("const m = /^([\\d.]+)(ms|s)$/.exec(v); const q = '#fff';"), [])
        self.assertEqual(js("const x = `a ${cond ? 'b' : `c ${'#fff'}`} d`; el.style.color = '#000';"), ["viewer/raw-color"])
        self.assertEqual(js("const r = a / 2; const s = b / 3; el.style.color = 'red';"), ["viewer/raw-color"])


class Html(unittest.TestCase):
    def test_인라인_스타일과_색_속성(self):
        rules = [r for _, r, _ in viewer.html_findings('<body style="margin:0"><div style="padding: 12px"></div>'
                                                          '<svg><rect fill="#fff"/><stop style="stop-color: var(--device-gloss)"/></svg></body>')]
        self.assertEqual(rules, ["viewer/raw-space", "viewer/raw-color"])

    def test_인라인_스크립트는_js_규칙으로_본다(self):
        found = viewer.html_findings('<p>\n<script>\nif (a) document.body.classList.add("x");\nel.style.color = "#fff";\n</script>')
        self.assertEqual([(line, r) for line, r, _ in found], [(4, "viewer/raw-color")])


class Data(unittest.TestCase):
    def tree(self, files):
        root = tempfile.mkdtemp()
        for path, text in files.items():
            os.makedirs(os.path.dirname(os.path.join(root, path)), exist_ok=True)
            with open(os.path.join(root, path), "w", encoding="utf-8") as f:
                f.write(text)
        return root

    def setUp(self):
        self.data, viewer.DATA = viewer.DATA, ()

    def tearDown(self):
        viewer.DATA = self.data

    def test_데이터_예외는_그_자리만_놓아주고_가리키는_곳이_없으면_실패다(self):
        viewer.DATA = (("viewer-src/src/runtime/m.ts", 'stop-color="white"', "마스크 휘도"),)
        root = self.tree({"viewer-src/src/runtime/m.ts": 'const m = `<stop stop-color="white"/><stop stop-color="red"/>`;\n'})
        self.assertEqual([r for _, _, r, _ in viewer.check(root)], ["viewer/raw-color"])
        root = self.tree({"viewer-src/src/runtime/m.ts": "const a = 1;\n"})
        self.assertEqual([r for _, _, r, _ in viewer.check(root)], ["viewer/data-stale"])


class SceneImport(unittest.TestCase):
    tree = Data.tree

    def test_장면은_입구로만_부른다(self):
        root = self.tree({
            "viewer-src/src/workspace/a.ts": "import { x } from '../scene/dock';\nimport { createResizeScene } from '../runtime/resize-scene';\n",
            "viewer-src/src/workspace/b.tsx": "const m = await import('../scene/state');\nexport { y } from \"../scene/types\";\n",
            "viewer-src/stories/c.tsx": "import '../src/scene/engine';\n",
            "viewer-src/src/preparation/entry-scene.ts": "import { z } from './scene-x';\n",
            "viewer-src/src/runtime/resize-scene.ts": "import { createState } from '../scene/state';\n",
            "viewer-src/src/scene/dock.ts": "import { fit } from './engine';\n",
        })
        self.assertEqual(sorted((p, l) for p, l, r, _ in viewer.check(root) if r == "viewer/scene-import"),
                         [("viewer-src/src/workspace/a.ts", 1), ("viewer-src/src/workspace/b.tsx", 1), ("viewer-src/src/workspace/b.tsx", 2), ("viewer-src/stories/c.tsx", 1)])


if __name__ == "__main__":
    unittest.main()

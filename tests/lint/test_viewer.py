import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "lint"))
import viewer  # noqa: E402


def tree(files):
    root = tempfile.mkdtemp()
    for path, text in files.items():
        os.makedirs(os.path.dirname(os.path.join(root, path)), exist_ok=True)
        with open(os.path.join(root, path), "w", encoding="utf-8") as f:
            f.write(text)
    return root


class NodeDeps(unittest.TestCase):
    def problem(self, files, which=lambda _: "/bin/node"):
        with tempfile.TemporaryDirectory() as root:
            for path, text in files.items():
                full = os.path.join(root, path)
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, "w") as f:
                    f.write(text)
            return viewer.node_deps_problem(root, which=which)

    PACKAGE = {}
    for name in viewer.PACKAGES:
        PACKAGE["src/clients/viewer/node_modules/%s/package.json" % name] = '{"exports": {".": {"types": "./t.d.ts", "default": "./lib/index.mjs"}}}'
        PACKAGE["src/clients/viewer/node_modules/%s/lib/index.mjs" % name] = ""

    def test_패키지가_없으면_npm_ci_를_안내한다(self):
        self.assertIn("npm ci --prefix src/clients/viewer", self.problem({}))
        files = dict(self.PACKAGE)
        del files["src/clients/viewer/node_modules/stylelint/package.json"]
        self.assertIn("stylelint", self.problem(files))

    def test_받다_멈춰_진입_파일이_없으면_없는_것이다(self):
        files = dict(self.PACKAGE)
        del files["src/clients/viewer/node_modules/eslint/lib/index.mjs"]
        self.assertIn("eslint", self.problem(files))
        files = dict(self.PACKAGE, **{"src/clients/viewer/node_modules/eslint/package.json": '{"main": "./lib/'})
        self.assertIn("eslint", self.problem(files))

    def test_node_가_없으면_그것을_말한다(self):
        self.assertIn("node 가 PATH 에 없다", self.problem(self.PACKAGE, which=lambda _: None))

    def test_둘_다_있으면_문제가_없다(self):
        self.assertIsNone(self.problem(self.PACKAGE))

    def test_이_저장소의_의존을_판정한다(self):
        self.assertIsNone(viewer.node_deps_problem())

    def test_린트는_node_를_띄우기_전에_그_판정으로_멈춘다(self):
        with self.assertRaises(RuntimeError) as caught:
            viewer.check(tree({"src/clients/viewer/a.css": ""}), deps_problem=lambda: "의존 없음", node="/없는/node")
        self.assertEqual(str(caught.exception), "의존 없음")


class Check(unittest.TestCase):
    def test_위반은_경로_줄_규칙_처방으로_돌려준다(self):
        root = tree({"src/clients/viewer/static/a.css": ".a {\n  padding: 12px;\n}\n", "src/clients/viewer/src/app/b.ts": "export const b = 1;\n"})
        found = viewer.check(root)
        self.assertEqual([(p, n, r) for p, n, r, _ in found], [("src/clients/viewer/static/a.css", 2, "viewer/raw-space")])
        self.assertTrue(found[0][3].startswith("간격 날값 12px — --space-*"))

    def test_뷰어_경계와_훅도_날값과_함께_돌려준다(self):
        root = tree({
            "src/clients/viewer/src/features/open/index.ts": "",
            "src/clients/viewer/src/shared/lib/format.ts": "import '../../features/open';\ndocument.title",
            "src/clients/viewer/src/shared/ui/Panel.tsx": "new EventSource('/events')",
            "src/clients/viewer/static/a.css": ".a { padding: 10px }",
            "src/clients/viewer/stories/a.ts": "import {useEffect as run} from 'react'; run(fn)",
        })
        self.assertEqual([(os.path.basename(p), n, r) for p, n, r, _ in viewer.check(root)], [
            ("format.ts", 1, "fsd/forbidden-imports"),
            ("format.ts", 2, "architecture/pure-logic"),
            ("Panel.tsx", 1, "architecture/ui-network"),
            ("a.css", 1, "viewer/raw-space"),
            ("a.ts", 1, "architecture/no-effect"),
        ])

    def test_이전_예외는_줄일_수만_있다(self):
        old = {"src/a.ts": ["hook", "call"], "src/b.ts": []}
        self.assertEqual(viewer.added_exceptions(old, {"src/a.ts": ["call"]}), [])
        additions = viewer.added_exceptions(old, {"src/a.ts": ["call", "call"], "src/new.ts": []})
        self.assertEqual(additions, ["src/a.ts", "src/new.ts"])

    def test_린트가_돌지_못하면_검사를_못_한_것이다(self):
        with self.assertRaises(RuntimeError) as caught:
            viewer.check(tree({"src/clients/viewer/static/a.css": ".a { padding: 12px"}))
        self.assertIn("npm ci --prefix src/clients/viewer", str(caught.exception))
        with self.assertRaises(RuntimeError):
            viewer.check(tree({"other/a.css": ""}))


class ChunkNames(unittest.TestCase):


    def test_준비_서버가_내주지_않는_추가_청크는_실패다(self):
        script = r"""
            import assert from 'node:assert/strict';
            import { checkChunkNames, pageStyles } from './src/clients/viewer/chunk-names.mjs';
            const valid = ['js/viewer.js', 'js/preparation-start.js', 'js/preparation-scene.js',
              'js/react.js', 'js/strings.js', 'js/messages.js', 'js/motion.js'];
            checkChunkNames(valid, ['motion']);
            assert.throws(() => checkChunkNames([...valid, 'js/shared.js'], ['motion']), /js\/shared\.js/);
            const links = (...names) => names.map(name => `<link rel="stylesheet" href="${name}.css">`).join('');
            const prep = links('tokens', 'preparation', 'modules');
            assert.deepEqual(pageStyles('prepare.html', prep), ['tokens.css', 'preparation.css', 'modules.css']);
            assert.throws(() => pageStyles('prepare.html', prep + links('style')), /prepare.html/);
            assert.throws(() => pageStyles('index.html', links('tokens', 'style', 'resize', 'preparation')), /index.html/);
            checkChunkNames([...valid, 'modules.css', 'preparation.css'], ['motion']);
            assert.throws(() => checkChunkNames([...valid, 'shared.css'], ['motion']), /shared\.css/);
        """
        result = subprocess.run(["node", "--input-type=module", "-e", script], cwd=viewer.REPO, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)



if __name__ == "__main__":
    unittest.main()

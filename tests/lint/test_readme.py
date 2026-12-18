"""개발용 README 금지 — 허용 목록(루트 두 벌 · 픽스처) 밖 README 는 잡고 허용 목록은 놓아준다."""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "lint"))
import lint  # noqa: E402


def stray(*paths):
    return [f.path for f in lint.stray_readmes(paths)]


class StrayReadmes(unittest.TestCase):
    def test_허용_목록은_놓아준다(self):
        self.assertEqual(stray("README.md", "README.ko.md", "fixtures/pearl/README.md", "fixtures/pearl-kmp/README.md", "fixtures/kmp-legacy/README.md"), [])

    def test_허용_목록_밖_README_는_잡는다(self):
        planted = ["src/clients/viewer/README.md", "tools/release-hero/README.md", "prototypes/design-system/layout/README.md"]
        self.assertEqual(stray(*planted), sorted(planted))

    def test_이름_변형도_잡는다(self):
        planted = ["readme.md", "docs/README.en.md", "README.en.md", "tools/Readme_old.md"]
        self.assertEqual(stray(*planted), sorted(planted))

    def test_픽스처_한_층_아래만_허용한다(self):
        self.assertEqual(stray("fixtures/README.md", "fixtures/pearl/app/README.md"), ["fixtures/README.md", "fixtures/pearl/app/README.md"])

    def test_README_가_아닌_파일은_보지_않는다(self):
        self.assertEqual(stray("CHANGELOG.md", "notREADME.txt", "tools/readme-shots.mjs", "assets/README.png"), [])

    def test_실패_문구가_옮길_자리를_말한다(self):
        (finding,) = lint.stray_readmes(["src/clients/viewer/README.md"])
        self.assertEqual(finding.rule, "doc/readme")
        for place in ("dev-skills-src/coding.md", "스크립트 머리말", "결정 기록"):
            self.assertIn(place, finding.advice)


if __name__ == "__main__":
    unittest.main()

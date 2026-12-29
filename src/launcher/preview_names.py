import os
from pathlib import Path
import re

SKIP = {"build", "node_modules"}
TEST_SOURCES = re.compile(r"test([A-Z].*)?|.*Tests?")
PACKAGE = re.compile(r"^\s*package\s+([\w.]+)", re.M)
FACADE = re.compile(r'@file:JvmName\("([^"]+)"\)')
FUNCTION = re.compile(r"\bfun\s+(?:<[^>]*>\s*)?(\w+)\s*\(")
DECLARATION = re.compile(r"\b(?:fun|class|object|interface|val|var)\b")
ANNOTATION = re.compile(r"@(?:\w+\.)*(\w+)")
ANNOTATION_CLASS = re.compile(r"\bannotation\s+class\s+(\w+)")
STRING = re.compile(r'"(?:\\.|[^"\\\n])*"')


def kotlin_files(root):
    for folder, folders, names in os.walk(root):
        nested = folder != root and os.access(os.path.join(folder, "gradlew"), os.X_OK)
        tests = os.path.basename(os.path.dirname(folder)) == "src" and TEST_SOURCES.fullmatch(os.path.basename(folder))
        if nested or tests:
            folders.clear()
            continue
        folders[:] = sorted(name for name in folders if name not in SKIP and not name.startswith("."))
        yield from (os.path.join(folder, name) for name in sorted(names) if name.endswith(".kt"))


def annotations(bare, end):
    before = [found.end() for found in DECLARATION.finditer(bare, 0, end)]
    return set(ANNOTATION.findall(bare, before[-1] if before else 0, end))


def marks(pattern, text, name=None):
    bare = STRING.sub('""', text)
    return [(match[1], annotations(bare, match.start())) for match in pattern.finditer(bare) if name in (None, match[1])]


def multipreviews(declared):
    known = set()
    while True:
        more = {name for name, used in declared if name not in known and previews(used, known)}
        if not more:
            return known
        known |= more


def previews(used, known):
    return any("Preview" in name or name in known for name in used)


def facade(path, text):
    package, name = PACKAGE.search(text), FACADE.search(text)
    stem = Path(path).stem
    owner = name[1] if name else stem[:1].upper() + stem[1:] + "Kt"
    return package[1] + "." + owner if package else owner


def within(owner, scope):
    package = owner.rpartition(".")[0]
    return not scope or package == scope or package.endswith("." + scope) or ("." + owner).endswith("." + scope)


def find(root, target):
    scope, _, function = target.rpartition(".")
    declared, functions = [], []
    for path in kotlin_files(root):
        try:
            text = Path(path).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        if "annotation class" in text:
            declared += marks(ANNOTATION_CLASS, text)
        if function in text and within(owner := facade(path, text), scope) and ("Preview" in text or owner == scope):
            functions += [(owner, path, used) for _, used in marks(FUNCTION, text, function)]
    known, found = multipreviews(declared), {}
    for owner, path, used in functions:
        if previews(used, known):
            found.setdefault(owner + "." + function, path)
    return {target: found[target]} if target in found else found

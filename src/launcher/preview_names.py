import os
from pathlib import Path
import re

SKIP = {"build", "node_modules"}
TEST_SOURCES = re.compile(r"test([A-Z].*)?|.*Tests?")
PACKAGE = re.compile(r"^\s*package\s+([\w.]+)", re.M)
FACADE = re.compile(r'@file:JvmName\("([^"]+)"\)')
FUNCTION = re.compile(r"\bfun\s+(?:<[^>]*>\s*)?(\w+)\s*\(")
DECLARATION = re.compile(r"\b(?:fun|class|object|interface|val|var)\b")
PREVIEW = re.compile(r"@(?:[\w.]+\.)?\w*Preview\w*")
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


def previewed(text, function):
    bare = STRING.sub('""', text)
    for match in FUNCTION.finditer(bare):
        if match[1] == function:
            before = [found.end() for found in DECLARATION.finditer(bare, 0, match.start())]
            if PREVIEW.search(bare, before[-1] if before else 0, match.start()):
                return True
    return False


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
    found = {}
    for path in kotlin_files(root):
        try:
            text = Path(path).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        if function in text and "Preview" in text and previewed(text, function):
            owner = facade(path, text)
            if within(owner, scope):
                found.setdefault(owner + "." + function, path)
    return {target: found[target]} if target in found else found

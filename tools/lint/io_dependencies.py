import ast
import json
from pathlib import Path
from zipfile import ZipFile


def agent_imports(source, filename="<unknown>"):
    for node in ast.walk(ast.parse(source, filename=filename)):
        if isinstance(node, ast.Import):
            names = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            names = [".".join(filter(None, (node.module, alias.name))) for alias in node.names]
        else:
            continue
        if any(name.removeprefix("src.").partition(".")[0] == "mcp" for name in names):
            yield node.lineno


def python_violations():
    for path in Path("src/clients/agent").rglob("*.py"):
        if "node_modules" in path.parts:
            continue
        try:
            for line in agent_imports(path.read_text(encoding="utf-8"), str(path)):
                yield str(path), line, "layer/agent", "공용 클라이언트는 MCP를 불러올 수 없다"
        except SyntaxError as error:
            yield str(path), error.lineno or 1, "layer/agent", error.msg


EXPECTED = {
    ":core": set(),
    ":inbound:watcher": set(),
    ":json": set(),
    ":inbound:http": {":core", ":json"},
    ":outbound": {":core", ":json"},
    ":app": {":core", ":inbound:http", ":inbound:watcher", ":outbound", ":json"},
}
PUBLIC = ("prevue/application/service/", "prevue/domain/model/", "prevue/common/")


def graph_errors(graph):
    for module in sorted(set(graph) | set(EXPECTED)):
        if module not in graph or module not in EXPECTED:
            yield module, "서버 모듈과 의존 규칙이 일치하지 않는다"
            continue
        for scope in ("compileClasspath", "runtimeClasspath"):
            expected = EXPECTED[module]
            if module == ":inbound:http" and scope == "compileClasspath":
                expected = {":core:apiSurface", ":json"}
            actual = set(graph[module][scope])
            if actual != expected:
                yield module, "%s 기대 %s, 실제 %s" % (scope, sorted(expected), sorted(actual))


def surface_errors(entries):
    classes = [name for name in entries if name.endswith(".class")]
    if not classes:
        yield "Core 공개 JAR에 클래스가 없다"
    for name in classes:
        if not name.startswith(PUBLIC):
            yield "Core 공개 범위 밖의 클래스 " + name


def server_violations(path):
    report = json.loads(Path(path).read_text(encoding="utf-8"))
    for module, reason in graph_errors(report["graph"]):
        yield "src/server%s/build.gradle.kts" % module.replace(":", "/"), 1, "layer/gradle", reason
    with ZipFile(report["surface"]) as surface:
        for reason in surface_errors(surface.namelist()):
            yield "src/server/core/build.gradle.kts", 1, "layer/api-surface", reason

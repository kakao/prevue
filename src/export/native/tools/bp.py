import re

_TOK = re.compile(r'''
    (?P<ws>\s+|//[^\n]*|/\*.*?\*/)
  | (?P<str>"(?:\\.|[^"\\])*"|`[^`]*`)
  | (?P<num>-?\d+)
  | (?P<ident>[A-Za-z_][A-Za-z0-9_.]*)
  | (?P<op>\+=|[{}\[\]():,=+])
''', re.S | re.X)


def _lex(text):
    pos = 0
    out = []
    while pos < len(text):
        m = _TOK.match(text, pos)
        if not m:
            raise SyntaxError(f"lex error at {pos}: {text[pos:pos+40]!r}")
        pos = m.end()
        k = m.lastgroup
        if k == "ws":
            continue
        v = m.group(k)
        if k == "str":
            v = v[1:-1] if v[0] == "`" else bytes(v[1:-1], "utf-8").decode("unicode_escape")
        out.append((k, v))
    out.append(("eof", None))
    return out


class _P:
    def __init__(self, toks, env):
        self.t = toks
        self.i = 0
        self.env = env

    def peek(self, k=0):
        return self.t[self.i + k]

    def take(self, kind=None, val=None):
        tk = self.t[self.i]
        if (kind and tk[0] != kind) or (val is not None and tk[1] != val):
            raise SyntaxError(f"expected {kind} {val}, got {tk} near {self.t[max(0,self.i-5):self.i+3]}")
        self.i += 1
        return tk

    def file(self):
        mods = []
        while self.peek()[0] != "eof":
            name = self.take("ident")[1]
            nxt = self.peek()
            if nxt == ("op", "=") or nxt == ("op", "+="):
                self.i += 1
                v = self.expr()
                if nxt[1] == "+=" and name in self.env:
                    v = _add(self.env[name], v)
                self.env[name] = v
            else:
                if nxt == ("op", "("):
                    self.take("op", "(")
                    props = self.mapbody(")")
                else:
                    self.take("op", "{")
                    props = self.mapbody("}")
                mods.append((name, props))
        return mods

    def mapbody(self, close):
        d = {}
        while self.peek() != ("op", close):
            k = self.take()[1]
            sep = self.take("op")[1]
            if sep not in (":", "="):
                raise SyntaxError(f"bad map sep {sep}")
            d[k] = self.expr()
            if self.peek() == ("op", ","):
                self.i += 1
        self.take("op", close)
        return d

    def expr(self):
        v = self.atom()
        while self.peek() == ("op", "+"):
            self.i += 1
            v = _add(v, self.atom())
        return v

    def atom(self):
        k, v = self.take()
        if k == "str":
            return v
        if k == "num":
            return int(v)
        if k == "op" and v == "[":
            items = []
            while self.peek() != ("op", "]"):
                items.append(self.expr())
                if self.peek() == ("op", ","):
                    self.i += 1
            self.take("op", "]")
            return items
        if k == "op" and v == "{":
            return self.mapbody("}")
        if k == "ident":
            if v in ("true", "false"):
                return v == "true"
            if v == "select" and self.peek() == ("op", "("):
                return self.select()
            if v == "unset":
                return None
            return self.env.get(v)
        raise SyntaxError(f"unexpected {k} {v}")

    def select(self):
        self.take("op", "(")
        depth = 0
        while not (self.peek() == ("op", ",") and depth == 0):
            tk = self.take()
            if tk == ("op", "("):
                depth += 1
            elif tk == ("op", ")"):
                depth -= 1
        self.take("op", ",")
        self.take("op", "{")
        default = None
        while self.peek() != ("op", "}"):
            pat = self.pattern()
            self.take("op", ":")
            v = self.expr()
            if pat == "default":
                default = v
            if self.peek() == ("op", ","):
                self.i += 1
        self.take("op", "}")
        if self.peek() == ("op", ","):
            self.i += 1
        self.take("op", ")")
        return default

    def pattern(self):
        tk = self.take()
        if tk == ("op", "("):
            depth = 1
            while depth:
                t = self.take()
                depth += {("op", "("): 1, ("op", ")"): -1}.get(t, 0)
            return "tuple"
        if tk[0] == "ident" and self.peek() == ("op", "("):
            self.take("op", "(")
            while self.take() != ("op", ")"):
                pass
        return tk[1]


def _add(a, b):
    if a is None:
        return b
    if b is None:
        return a
    if isinstance(a, list) or isinstance(b, list):
        return list(a or []) + list(b or [])
    if isinstance(a, dict) and isinstance(b, dict):
        return merge(a, b)
    return a + b


def merge(base, over):
    """Soong 식 병합: 리스트는 이어붙이고, 맵은 재귀, 스칼라는 덮어쓴다."""
    out = dict(base)
    for k, v in over.items():
        if k in out and isinstance(out[k], list) and isinstance(v, list):
            out[k] = out[k] + v
        elif k in out and isinstance(out[k], dict) and isinstance(v, dict):
            out[k] = merge(out[k], v)
        else:
            out[k] = v
    return out


def parse(text):
    return _P(_lex(text), {}).file()

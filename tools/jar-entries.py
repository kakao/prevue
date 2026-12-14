import sys, zipfile
def entries(p):
    with zipfile.ZipFile(p) as z:
        return {i.filename: z.read(i) for i in z.infolist() if not i.is_dir()}
a, b = entries(sys.argv[1]), entries(sys.argv[2])
diff = sorted(n for n in a.keys() | b.keys() if a.get(n) != b.get(n))
for n in diff[:20]:
    print(n, "only-left" if n not in b else "only-right" if n not in a else "content")
sys.exit(1 if diff else 0)

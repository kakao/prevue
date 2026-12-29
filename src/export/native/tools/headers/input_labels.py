import re, sys
text = "".join(open(p).read() for p in sys.argv[1:-1])
names = re.findall(r"^#define\s+([A-Z][A-Z0-9_]*)\s+(\S+)", text, re.M)
groups = {"ev": ["EV_"], "input_prop": ["INPUT_PROP_"], "syn": ["SYN_"], "key": ["KEY_", "BTN_"], "rel": ["REL_"],
          "abs": ["ABS_"], "sw": ["SW_"], "msc": ["MSC_"], "led": ["LED_"], "rep": ["REP_"], "snd": ["SND_"],
          "ff": ["FF_"], "ff_status": ["FF_STATUS_"], "mt_tool": ["MT_TOOL_"]}
out = ["// 생성: tools/headers/input_labels.py"]
for g, prefixes in groups.items():
    rows = []
    for n, v in names:
        if not any(n.startswith(p) for p in prefixes):
            continue
        if g == "ff" and n.startswith("FF_STATUS_"):
            continue
        if n.endswith(("_MAX", "_CNT")) or v.startswith("(") and "MAX" in v:
            continue
        rows.append(f"        LABEL({n}),")
    out += [f"static struct label {g}_labels[] = {{"] + rows + ["        LABEL_END,", "};"]
open(sys.argv[-1], "w").write("\n".join(out) + "\n")

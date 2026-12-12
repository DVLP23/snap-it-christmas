"""Build step: turns each edition's challenges text file into a script the app loads."""
import json, pathlib
root = pathlib.Path(__file__).parent / "site" / "themes"
for d in root.iterdir():
    t = d / "challenges-en.txt"
    if t.exists():
        (d / "challenges.js").write_text("window.SNAP_CHALLENGES_EN = " + json.dumps(t.read_text(encoding="utf-8"), ensure_ascii=False) + ";\n", encoding="utf-8")
        print("built", d.name)

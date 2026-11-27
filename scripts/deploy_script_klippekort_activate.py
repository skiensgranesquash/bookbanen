#!/usr/bin/env python3
"""
Liten oppfolgingsfiks: hurtig "Aktiver"/"Deaktiver"-knapp pa raden i
Klippekort-fanen, sa admin slipper a apne hele redigeringsskjemaet bare for
a sla en periode av/pa.

Kjores fra roten av Squashbooking-prosjektet:
  cd ~/Projects/Squashbooking
  python3 scripts/deploy_script_klippekort_activate.py
"""
import base64
import json
import os
import subprocess
import sys

PAYLOAD_B64 = """
eyJlZGl0cyI6IHsiYXBwL2FkbWluL2tvZGVyL2tsaXBwZWtvcnQvS2xpcHBla29ydE1hbmFnZXIudHN4IjogW1siSzEgbnkgdG9nZ2xpbmdJZC1zdGF0ZSIs
ICIgIGNvbnN0IFtzYXZpbmdFZGl0LCBzZXRTYXZpbmdFZGl0XSA9IHVzZVN0YXRlKGZhbHNlKTtcbiAgY29uc3QgW2RlbGV0aW5nSWQsIHNldERlbGV0aW5n
SWRdID0gdXNlU3RhdGU8c3RyaW5nIHwgbnVsbD4obnVsbCk7IiwgIiAgY29uc3QgW3NhdmluZ0VkaXQsIHNldFNhdmluZ0VkaXRdID0gdXNlU3RhdGUoZmFs
c2UpO1xuICBjb25zdCBbZGVsZXRpbmdJZCwgc2V0RGVsZXRpbmdJZF0gPSB1c2VTdGF0ZTxzdHJpbmcgfCBudWxsPihudWxsKTtcbiAgY29uc3QgW3RvZ2ds
aW5nSWQsIHNldFRvZ2dsaW5nSWRdID0gdXNlU3RhdGU8c3RyaW5nIHwgbnVsbD4obnVsbCk7IiwgInNhdmluZ0VkaXQvZGVsZXRpbmdJZC1zdGF0ZS1saW5q
ZW5lIl0sIFsiSzIgaGFuZGxlVG9nZ2xlQWN0aXZlLWZ1bmtzam9uZW4iLCAiICBhc3luYyBmdW5jdGlvbiBoYW5kbGVEZWxldGUoYjogS2xpcHBla29ydEJh
dGNoKSB7IiwgIiAgLyoqXG4gICAqIEh1cnRpZyBhdi9ww6UtYnJ5dGVyIGRpcmVrdGUgcMOlIHJhZGVuIOKAkyBzYW1tZSBQQVRDSC1lbmRlcHVua3Qgc29t
XG4gICAqIFwiUmVkaWdlclwiLXNramVtYWV0IGJydWtlciAoc2UgYXBwL2FwaS9hZG1pbi9rbGlwcGVrb3J0LWJhdGNoZXMvW2lkXS9yb3V0ZS50cyksXG4g
ICAqIGJhcmUgbWVkIEVUVCBmZWx0ICh7IGFjdGl2ZSB9KSBpIHN0ZWRldCBmb3IgYWxsZSBmZWx0ZW5lLiBTcGFydCBhZG1pblxuICAgKiBmcmEgw6UgbcOl
dHRlIMOlcG5lIGhlbGUgcmVkaWdlcmluZ3Nza2plbWFldCBiYXJlIGZvciDDpSBzbMOlIGVuIHBlcmlvZGUgYXYvcMOlLlxuICAgKi9cbiAgYXN5bmMgZnVu
Y3Rpb24gaGFuZGxlVG9nZ2xlQWN0aXZlKGI6IEtsaXBwZWtvcnRCYXRjaCkge1xuICAgIHNldFRvZ2dsaW5nSWQoYi5pZCk7XG4gICAgdHJ5IHtcbiAgICAg
IGNvbnN0IHJlcyA9IGF3YWl0IGZldGNoKGAvYXBpL2FkbWluL2tsaXBwZWtvcnQtYmF0Y2hlcy8ke2IuaWR9YCwge1xuICAgICAgICBtZXRob2Q6IFwiUEFU
Q0hcIixcbiAgICAgICAgaGVhZGVyczogeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9LFxuICAgICAgICBib2R5OiBKU09OLnN0
cmluZ2lmeSh7IGFjdGl2ZTogIWIuYWN0aXZlIH0pLFxuICAgICAgfSk7XG4gICAgICBjb25zdCBkYXRhID0gKGF3YWl0IHJlcy5qc29uKCkuY2F0Y2goKCkg
PT4gKHt9KSkpIGFzIHsgZXJyb3I/OiBzdHJpbmcgfTtcbiAgICAgIGlmICghcmVzLm9rKSB7XG4gICAgICAgIHdpbmRvdy5hbGVydChkYXRhLmVycm9yID8/
IFwiS3VubmUgaWtrZSBlbmRyZSBzdGF0dXMuXCIpO1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBhd2FpdCBsb2FkQmF0Y2hlcygpO1xuICAg
IH0gZmluYWxseSB7XG4gICAgICBzZXRUb2dnbGluZ0lkKG51bGwpO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIGhhbmRsZURlbGV0ZShiOiBL
bGlwcGVrb3J0QmF0Y2gpIHsiLCAiaGFuZGxlRGVsZXRlLWZ1bmtzam9uZW5zIHN0YXJ0Il0sIFsiSzMgQWt0aXZlci9EZWFrdGl2ZXIta25hcHAgcMOlIHJh
ZGVuIiwgIiAgICAgICAgICAgICAgICAgICAgICAgIDxkaXYgc3R5bGU9e3sgZGlzcGxheTogXCJmbGV4XCIsIGdhcDogNiwgZmxleFdyYXA6IFwid3JhcFwi
IH19PlxuICAgICAgICAgICAgICAgICAgICAgICAgICA8YnV0dG9uIHR5cGU9XCJidXR0b25cIiBjbGFzc05hbWU9e3N0eWxlcy5zZWNvbmRhcnlCdXR0b259
IG9uQ2xpY2s9eygpID0+IHN0YXJ0RWRpdChiKX0+XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgUmVkaWdlclxuICAgICAgICAgICAgICAgICAgICAg
ICAgICA8L2J1dHRvbj5cbiAgICAgICAgICAgICAgICAgICAgICAgICAgPGJ1dHRvblxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIHR5cGU9XCJidXR0
b25cIlxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGNsYXNzTmFtZT17c3R5bGVzLmRhbmdlckJ1dHRvbn1cbiAgICAgICAgICAgICAgICAgICAgICAg
ICAgICBkaXNhYmxlZD17ZGVsZXRpbmdJZCA9PT0gYi5pZH1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBvbkNsaWNrPXsoKSA9PiBoYW5kbGVEZWxl
dGUoYil9XG4gICAgICAgICAgICAgICAgICAgICAgICAgID5cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICB7ZGVsZXRpbmdJZCA9PT0gYi5pZCA/IFwi
U2xldHRlciDigKZcIiA6IFwiU2xldHRcIn1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgPC9idXR0b24+XG4gICAgICAgICAgICAgICAgICAgICAgICA8
L2Rpdj4iLCAiICAgICAgICAgICAgICAgICAgICAgICAgPGRpdiBzdHlsZT17eyBkaXNwbGF5OiBcImZsZXhcIiwgZ2FwOiA2LCBmbGV4V3JhcDogXCJ3cmFw
XCIgfX0+XG4gICAgICAgICAgICAgICAgICAgICAgICAgIDxidXR0b25cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICB0eXBlPVwiYnV0dG9uXCJcbiAg
ICAgICAgICAgICAgICAgICAgICAgICAgICBjbGFzc05hbWU9e3N0eWxlcy5zZWNvbmRhcnlCdXR0b259XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAg
ZGlzYWJsZWQ9e3RvZ2dsaW5nSWQgPT09IGIuaWR9XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgb25DbGljaz17KCkgPT4gaGFuZGxlVG9nZ2xlQWN0
aXZlKGIpfVxuICAgICAgICAgICAgICAgICAgICAgICAgICA+XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAge3RvZ2dsaW5nSWQgPT09IGIuaWQgPyBc
IkVuZHJlciDigKZcIiA6IGIuYWN0aXZlID8gXCJEZWFrdGl2ZXJcIiA6IFwiQWt0aXZlclwifVxuICAgICAgICAgICAgICAgICAgICAgICAgICA8L2J1dHRv
bj5cbiAgICAgICAgICAgICAgICAgICAgICAgICAgPGJ1dHRvbiB0eXBlPVwiYnV0dG9uXCIgY2xhc3NOYW1lPXtzdHlsZXMuc2Vjb25kYXJ5QnV0dG9ufSBv
bkNsaWNrPXsoKSA9PiBzdGFydEVkaXQoYil9PlxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIFJlZGlnZXJcbiAgICAgICAgICAgICAgICAgICAgICAg
ICAgPC9idXR0b24+XG4gICAgICAgICAgICAgICAgICAgICAgICAgIDxidXR0b25cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICB0eXBlPVwiYnV0dG9u
XCJcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBjbGFzc05hbWU9e3N0eWxlcy5kYW5nZXJCdXR0b259XG4gICAgICAgICAgICAgICAgICAgICAgICAg
ICAgZGlzYWJsZWQ9e2RlbGV0aW5nSWQgPT09IGIuaWR9XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgb25DbGljaz17KCkgPT4gaGFuZGxlRGVsZXRl
KGIpfVxuICAgICAgICAgICAgICAgICAgICAgICAgICA+XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAge2RlbGV0aW5nSWQgPT09IGIuaWQgPyBcIlNs
ZXR0ZXIg4oCmXCIgOiBcIlNsZXR0XCJ9XG4gICAgICAgICAgICAgICAgICAgICAgICAgIDwvYnV0dG9uPlxuICAgICAgICAgICAgICAgICAgICAgICAgPC9k
aXY+IiwgInJhZC12aXNuaW5nZW5zIGtuYXBwZXJhZCAoUmVkaWdlci9TbGV0dCkiXV19LCAibmV3X2ZpbGVzIjoge319
"""

def main():
    payload = json.loads(base64.b64decode(PAYLOAD_B64.strip()).decode("utf-8"))
    edits = payload["edits"]

    root = os.getcwd()
    print(f"Prosjektrot: {root}")

    planned = {}
    any_fail = False
    for relpath, file_edits in edits.items():
        full_path = os.path.join(root, relpath)
        if not os.path.isfile(full_path):
            print(f"FEIL: finner ikke filen {relpath}")
            any_fail = True
            continue
        with open(full_path, "r", encoding="utf-8") as f:
            content = f.read()
        for label, old, new, marker in file_edits:
            count = content.count(old)
            if count != 1:
                print(f"FEIL [{relpath} :: {label}]: '{marker}' funnet {count} ganger (forventet 1) - filen har kanskje endret seg siden dette scriptet ble laget.")
                any_fail = True
                continue
            content = content.replace(old, new, 1)
        planned[relpath] = content

    if any_fail:
        print("\nAVBRUTT: validering feilet - INGEN filer er skrevet.")
        sys.exit(1)

    print(f"Validering OK: {sum(len(v) for v in edits.values())} edits klare.")

    for relpath, content in planned.items():
        full_path = os.path.join(root, relpath)
        with open(full_path, "w", encoding="utf-8") as f:
            f.write(content)
        print(f"Skrevet: {relpath}")

    print("\nKjorer 'npm run typecheck' ...")
    typecheck = subprocess.run(["npm", "run", "typecheck"], cwd=root)
    if typecheck.returncode != 0:
        print("\nFEIL: typecheck feilet. Filen er likevel skrevet (ikke rullet tilbake).")
        sys.exit(1)

    print("\nFERDIG: fil skrevet, typecheck OK.")


if __name__ == "__main__":
    main()

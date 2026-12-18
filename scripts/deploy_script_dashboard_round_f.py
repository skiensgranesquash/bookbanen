#!/usr/bin/env python3
"""
Runde F: status-merket flyttes til hjornet (over Avlys-knappen), og
Oppdater-knappen + beskrivelsesteksten over "Siste bookinger" fjernes.

FORUTSETTER at runde A-E er kjort forst.

Kjores fra roten av Squashbooking-prosjektet:
  cd ~/Projects/Squashbooking
  python3 scripts/deploy_script_dashboard_round_f.py
"""
import base64
import json
import os
import subprocess
import sys

PAYLOAD_B64 = """
eyJlZGl0cyI6IHsiYXBwL2FkbWluL0FkbWluRGFzaGJvYXJkLnRzeCI6IFtbIkQxIG92ZXJza3JpZnQgdXRlbiBPcHBkYXRlci1rbmFwcCArIGZqZXJuZXQg
YmVza3JpdmVsc2VzdGVrc3QiLCAiICAgICAgICAgICAgPGRpdiBjbGFzc05hbWU9e3N0eWxlcy5jYXJkfT5cbiAgICAgICAgICAgICAgPGRpdiBjbGFzc05h
bWU9e3N0eWxlcy5maWx0ZXJSb3d9PlxuICAgICAgICAgICAgICAgIDxoMiBzdHlsZT17eyBtYXJnaW46IDAsIGZvbnRTaXplOiBcIjEuMXJlbVwiIH19PlNp
c3RlIGJvb2tpbmdlcjwvaDI+XG4gICAgICAgICAgICAgICAgPGJ1dHRvblxuICAgICAgICAgICAgICAgICAgdHlwZT1cImJ1dHRvblwiXG4gICAgICAgICAg
ICAgICAgICBjbGFzc05hbWU9e3N0eWxlcy5zZWNvbmRhcnlCdXR0b259XG4gICAgICAgICAgICAgICAgICBvbkNsaWNrPXsoKSA9PiBsb2FkSGlzdG9yeUJv
b2tpbmdzKGhpc3RvcnlGcm9tRGF0ZSwgaGlzdG9yeVRvRGF0ZSl9XG4gICAgICAgICAgICAgICAgPlxuICAgICAgICAgICAgICAgICAgT3BwZGF0ZXJcbiAg
ICAgICAgICAgICAgICA8L2J1dHRvbj5cbiAgICAgICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgICAgIDxwIGNsYXNzTmFtZT17c3R5bGVzLmJvb2tpbmdN
ZXRhfSBzdHlsZT17eyBtYXJnaW5Ub3A6IDQgfX0+XG4gICAgICAgICAgICAgICAgQWxsZSBib29raW5nZm9yc8O4aywgbnllc3RlIMO4dmVyc3Qg4oCTIG9n
c8OlIGF2bHlzdGUsIHV0bMO4cHRlIG9nIGRlIGFkbWluIGhhciByZWdpc3RyZXJ0IG1hbnVlbHQuXG4gICAgICAgICAgICAgIDwvcD5cblxuICAgICAgICAg
ICAgICB7aGlzdG9yeUxvYWRpbmcgJiYgPHA+TGFzdGVyIOKApjwvcD59IiwgIiAgICAgICAgICAgIDxkaXYgY2xhc3NOYW1lPXtzdHlsZXMuY2FyZH0+XG4g
ICAgICAgICAgICAgIDxoMiBzdHlsZT17eyBtYXJnaW5Ub3A6IDAsIGZvbnRTaXplOiBcIjEuMXJlbVwiIH19PlNpc3RlIGJvb2tpbmdlcjwvaDI+XG5cbiAg
ICAgICAgICAgICAge2hpc3RvcnlMb2FkaW5nICYmIDxwPkxhc3RlciDigKY8L3A+fSIsICJmaWx0ZXJSb3crYmVza3JpdmVsc2VzdGVrc3QtYmxva2tlbiBv
dmVyIFNpc3RlIGJvb2tpbmdlciJdLCBbIkQyIHN0YXR1cy1tZXJrZXQgZmx5dHRldCB0aWwgaGpvcm5ldCBvdmVyIEF2bHlzLWtuYXBwZW4iLCAiICAgICAg
ICAgICAgICAgICAgcmV0dXJuIChcbiAgICAgICAgICAgICAgICAgICAgPGRpdiBrZXk9e2Jvb2tpbmcuaWR9IGNsYXNzTmFtZT17c3R5bGVzLmJvb2tpbmdS
b3d9PlxuICAgICAgICAgICAgICAgICAgICAgIHsoYm9va2luZy5zdGF0dXMgPT09IFwicGVuZGluZ1wiIHx8IGJvb2tpbmcuc3RhdHVzID09PSBcImNvbmZp
cm1lZFwiKSAmJiAoXG4gICAgICAgICAgICAgICAgICAgICAgICA8YnV0dG9uXG4gICAgICAgICAgICAgICAgICAgICAgICAgIHR5cGU9XCJidXR0b25cIlxu
ICAgICAgICAgICAgICAgICAgICAgICAgICBjbGFzc05hbWU9e2Ake3N0eWxlcy5kYW5nZXJCdXR0b259ICR7c3R5bGVzLmJvb2tpbmdSb3dDYW5jZWx9YH1c
biAgICAgICAgICAgICAgICAgICAgICAgICAgZGlzYWJsZWQ9e2NhbmNlbGxpbmdJZCA9PT0gYm9va2luZy5pZH1cbiAgICAgICAgICAgICAgICAgICAgICAg
ICAgb25DbGljaz17KCkgPT4gaGFuZGxlQ2FuY2VsKGJvb2tpbmcuaWQsIGxhYmVsKX1cbiAgICAgICAgICAgICAgICAgICAgICAgID5cbiAgICAgICAgICAg
ICAgICAgICAgICAgICAge2NhbmNlbGxpbmdJZCA9PT0gYm9va2luZy5pZCA/IFwiQXZseXNlciDigKZcIiA6IFwiQXZseXNcIn1cbiAgICAgICAgICAgICAg
ICAgICAgICAgIDwvYnV0dG9uPlxuICAgICAgICAgICAgICAgICAgICAgICl9XG5cbiAgICAgICAgICAgICAgICAgICAgICA8ZGl2IGNsYXNzTmFtZT17c3R5
bGVzLmJvb2tpbmdSb3dMaW5lMX0+XG4gICAgICAgICAgICAgICAgICAgICAgICA8c3Ryb25nPntib29raW5nLmN1c3RvbWVyTmFtZX08L3N0cm9uZz4g4oCT
IHt3aGVuUGxheWVkfVxuICAgICAgICAgICAgICAgICAgICAgIDwvZGl2PlxuXG4gICAgICAgICAgICAgICAgICAgICAgPGRpdiBjbGFzc05hbWU9e3N0eWxl
cy5ib29raW5nUm93TGluZTJ9PlxuICAgICAgICAgICAgICAgICAgICAgICAgPHNwYW4gY2xhc3NOYW1lPXtgJHtzdHlsZXMuYmFkZ2V9ICR7c3R5bGVzW2Jh
ZGdlLmNsYXNzTmFtZV19YH0+e2JhZGdlLmxhYmVsfTwvc3Bhbj5cbiAgICAgICAgICAgICAgICAgICAgICAgIHtib29raW5nLmtpbmQgPT09IFwicmVjdXJy
aW5nXCIgJiYgKFxuICAgICAgICAgICAgICAgICAgICAgICAgICA8c3BhbiBjbGFzc05hbWU9e2Ake3N0eWxlcy5iYWRnZX0gJHtzdHlsZXMuYmFkZ2VCbG9j
a31gfT5HamVudGFrZW5kZSAoe2Jvb2tpbmcuc2xvdHMubGVuZ3RofSk8L3NwYW4+XG4gICAgICAgICAgICAgICAgICAgICAgICApfVxuICAgICAgICAgICAg
ICAgICAgICAgICAgPHNwYW4+XG4gICAgICAgICAgICAgICAgICAgICAgICAgIHtwYXltZW50TGFiZWwoYm9va2luZyl9ICZtaWRkb3Q7IGJvb2tldCB7Zm9y
bWF0T3Nsbyhib29raW5nLmNyZWF0ZWRBdCwgXCJkLiBNTU0geXl5eSAna2wuJyBISDptbVwiKX1cbiAgICAgICAgICAgICAgICAgICAgICAgIDwvc3Bhbj5c
biAgICAgICAgICAgICAgICAgICAgICA8L2Rpdj5cbiAgICAgICAgICAgICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgICAgICAgICApOyIsICIgICAgICAg
ICAgICAgICAgICByZXR1cm4gKFxuICAgICAgICAgICAgICAgICAgICA8ZGl2IGtleT17Ym9va2luZy5pZH0gY2xhc3NOYW1lPXtzdHlsZXMuYm9va2luZ1Jv
d30+XG4gICAgICAgICAgICAgICAgICAgICAgPGRpdiBjbGFzc05hbWU9e3N0eWxlcy5ib29raW5nUm93Q29ybmVyfT5cbiAgICAgICAgICAgICAgICAgICAg
ICAgIDxzcGFuIGNsYXNzTmFtZT17YCR7c3R5bGVzLmJhZGdlfSAke3N0eWxlc1tiYWRnZS5jbGFzc05hbWVdfWB9IHN0eWxlPXt7IG1hcmdpbkxlZnQ6IDAg
fX0+XG4gICAgICAgICAgICAgICAgICAgICAgICAgIHtiYWRnZS5sYWJlbH1cbiAgICAgICAgICAgICAgICAgICAgICAgIDwvc3Bhbj5cbiAgICAgICAgICAg
ICAgICAgICAgICAgIHsoYm9va2luZy5zdGF0dXMgPT09IFwicGVuZGluZ1wiIHx8IGJvb2tpbmcuc3RhdHVzID09PSBcImNvbmZpcm1lZFwiKSAmJiAoXG4g
ICAgICAgICAgICAgICAgICAgICAgICAgIDxidXR0b25cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICB0eXBlPVwiYnV0dG9uXCJcbiAgICAgICAgICAg
ICAgICAgICAgICAgICAgICBjbGFzc05hbWU9e3N0eWxlcy5kYW5nZXJCdXR0b259XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgZGlzYWJsZWQ9e2Nh
bmNlbGxpbmdJZCA9PT0gYm9va2luZy5pZH1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBvbkNsaWNrPXsoKSA9PiBoYW5kbGVDYW5jZWwoYm9va2lu
Zy5pZCwgbGFiZWwpfVxuICAgICAgICAgICAgICAgICAgICAgICAgICA+XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAge2NhbmNlbGxpbmdJZCA9PT0g
Ym9va2luZy5pZCA/IFwiQXZseXNlciDigKZcIiA6IFwiQXZseXNcIn1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgPC9idXR0b24+XG4gICAgICAgICAg
ICAgICAgICAgICAgICApfVxuICAgICAgICAgICAgICAgICAgICAgIDwvZGl2PlxuXG4gICAgICAgICAgICAgICAgICAgICAgPGRpdiBjbGFzc05hbWU9e3N0
eWxlcy5ib29raW5nUm93TGluZTF9PlxuICAgICAgICAgICAgICAgICAgICAgICAgPHN0cm9uZz57Ym9va2luZy5jdXN0b21lck5hbWV9PC9zdHJvbmc+IOKA
kyB7d2hlblBsYXllZH1cbiAgICAgICAgICAgICAgICAgICAgICA8L2Rpdj5cblxuICAgICAgICAgICAgICAgICAgICAgIDxkaXYgY2xhc3NOYW1lPXtzdHls
ZXMuYm9va2luZ1Jvd0xpbmUyfT5cbiAgICAgICAgICAgICAgICAgICAgICAgIHtib29raW5nLmtpbmQgPT09IFwicmVjdXJyaW5nXCIgJiYgKFxuICAgICAg
ICAgICAgICAgICAgICAgICAgICA8c3BhbiBjbGFzc05hbWU9e2Ake3N0eWxlcy5iYWRnZX0gJHtzdHlsZXMuYmFkZ2VCbG9ja31gfT5HamVudGFrZW5kZSAo
e2Jvb2tpbmcuc2xvdHMubGVuZ3RofSk8L3NwYW4+XG4gICAgICAgICAgICAgICAgICAgICAgICApfVxuICAgICAgICAgICAgICAgICAgICAgICAgPHNwYW4+
XG4gICAgICAgICAgICAgICAgICAgICAgICAgIHtwYXltZW50TGFiZWwoYm9va2luZyl9ICZtaWRkb3Q7IGJvb2tldCB7Zm9ybWF0T3Nsbyhib29raW5nLmNy
ZWF0ZWRBdCwgXCJkLiBNTU0geXl5eSAna2wuJyBISDptbVwiKX1cbiAgICAgICAgICAgICAgICAgICAgICAgIDwvc3Bhbj5cbiAgICAgICAgICAgICAgICAg
ICAgICA8L2Rpdj5cbiAgICAgICAgICAgICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgICAgICAgICApOyIsICJib29raW5nUm93LXJhZGVucyByZXR1ci1i
bG9rayJdXSwgImFwcC9hZG1pbi9hZG1pbi5tb2R1bGUuY3NzIjogW1siQzEgbWVyIHBsYXNzIHRpbCBoam9ybmV0IChiYWRnZStrbmFwcCBzdGFibGV0KSAr
IG55IGJvb2tpbmdSb3dDb3JuZXIta2xhc3NlIGkgc3RlZGV0IGZvciBib29raW5nUm93Q2FuY2VsIiwgIi5ib29raW5nUm93IHtcbiAgcG9zaXRpb246IHJl
bGF0aXZlO1xuICBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1ib3JkZXIpO1xuICBib3JkZXItcmFkaXVzOiA4cHg7XG4gIHBhZGRpbmc6IDhweCA5MnB4IDhw
eCAxMHB4O1xufSIsICIuYm9va2luZ1JvdyB7XG4gIHBvc2l0aW9uOiByZWxhdGl2ZTtcbiAgYm9yZGVyOiAxcHggc29saWQgdmFyKC0tYm9yZGVyKTtcbiAg
Ym9yZGVyLXJhZGl1czogOHB4O1xuICBwYWRkaW5nOiA4cHggMTUwcHggOHB4IDEwcHg7XG59IiwgImJvb2tpbmdSb3ctcmVnZWxlbiAocGFkZGluZy1yaWdo
dCkiXSwgWyJDMiBib29raW5nUm93Q2FuY2VsIGVyc3RhdHRldCBtZWQgYm9va2luZ1Jvd0Nvcm5lciAoc3RhYmxlciBiYWRnZSBvdmVyIGtuYXBwKSIsICIu
Ym9va2luZ1Jvd0NhbmNlbCB7XG4gIHBvc2l0aW9uOiBhYnNvbHV0ZTtcbiAgdG9wOiA4cHg7XG4gIHJpZ2h0OiA4cHg7XG59IiwgIi5ib29raW5nUm93Q29y
bmVyIHtcbiAgcG9zaXRpb246IGFic29sdXRlO1xuICB0b3A6IDhweDtcbiAgcmlnaHQ6IDhweDtcbiAgZGlzcGxheTogZmxleDtcbiAgZmxleC1kaXJlY3Rp
b246IGNvbHVtbjtcbiAgYWxpZ24taXRlbXM6IGZsZXgtZW5kO1xuICBnYXA6IDRweDtcbn0iLCAiYm9va2luZ1Jvd0NhbmNlbC1yZWdlbGVuIl1dfSwgIm5l
d19maWxlcyI6IHt9fQ==
"""

def main():
    payload = json.loads(base64.b64decode(PAYLOAD_B64.strip()).decode("utf-8"))
    edits = payload["edits"]
    new_files = payload["new_files"]

    root = os.getcwd()
    print(f"Prosjektrot: {root}")

    planned_edits = {}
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
                print(f"FEIL [{relpath} :: {label}]: '{marker}' funnet {count} ganger (forventet 1) - filen har kanskje endret seg siden dette scriptet ble laget (har du kjort runde A-E forst?).")
                any_fail = True
                continue
            content = content.replace(old, new, 1)
        planned_edits[relpath] = content

    for relpath in new_files:
        full_path = os.path.join(root, relpath)
        if os.path.isfile(full_path):
            print(f"FEIL: filen {relpath} finnes allerede - avbryter for a ikke overskrive noe uventet.")
            any_fail = True

    if any_fail:
        print("\nAVBRUTT: validering feilet - INGEN filer er skrevet.")
        sys.exit(1)

    print(f"Validering OK: {sum(len(v) for v in edits.values())} edits + {len(new_files)} nye filer klare.")

    for relpath, content in planned_edits.items():
        full_path = os.path.join(root, relpath)
        with open(full_path, "w", encoding="utf-8") as f:
            f.write(content)
        print(f"Skrevet (endret): {relpath}")

    for relpath, content in new_files.items():
        full_path = os.path.join(root, relpath)
        os.makedirs(os.path.dirname(full_path), exist_ok=True)
        with open(full_path, "w", encoding="utf-8") as f:
            f.write(content)
        print(f"Skrevet (ny fil): {relpath}")

    print("\nKjorer 'npm run typecheck' ...")
    typecheck = subprocess.run(["npm", "run", "typecheck"], cwd=root)
    if typecheck.returncode != 0:
        print("\nFEIL: typecheck feilet. Filene er likevel skrevet (ikke rullet tilbake).")
        sys.exit(1)

    print("\nFERDIG: alle filer skrevet, typecheck OK.")


if __name__ == "__main__":
    main()

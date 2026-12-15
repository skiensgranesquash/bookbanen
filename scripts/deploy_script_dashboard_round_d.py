#!/usr/bin/env python3
"""
Runde D: gjor radene i "Siste bookinger" like hoye som radene i
"Mest aktive bookere" (kun CSS).

FORUTSETTER at runde A, B og C er kjort forst.

Kjores fra roten av Squashbooking-prosjektet:
  cd ~/Projects/Squashbooking
  python3 scripts/deploy_script_dashboard_round_d.py
"""
import base64
import json
import os
import subprocess
import sys

PAYLOAD_B64 = """
eyJlZGl0cyI6IHsiYXBwL2FkbWluL2FkbWluLm1vZHVsZS5jc3MiOiBbWyJEMSBib29raW5nUm93LWZhbWlsaWVuIG1hdGNoZXIgbmEgbGVhZGVyYm9hcmRS
b3cgc2luIGtvbXBha3RoZXQiLCAiLmJvb2tpbmdSb3cge1xuICBwb3NpdGlvbjogcmVsYXRpdmU7XG4gIGJvcmRlcjogMXB4IHNvbGlkIHZhcigtLWJvcmRl
cik7XG4gIGJvcmRlci1yYWRpdXM6IDEwcHg7XG4gIHBhZGRpbmc6IDEwcHggOTJweCAxMHB4IDE0cHg7XG59XG5cbi5ib29raW5nUm93TGluZTEge1xuICBm
b250LXNpemU6IDAuOTVyZW07XG59XG5cbi5ib29raW5nUm93TGluZTIge1xuICBtYXJnaW4tdG9wOiA0cHg7XG4gIGRpc3BsYXk6IGZsZXg7XG4gIGFsaWdu
LWl0ZW1zOiBjZW50ZXI7XG4gIGZsZXgtd3JhcDogd3JhcDtcbiAgZ2FwOiA2cHg7XG4gIGZvbnQtc2l6ZTogMC44NXJlbTtcbiAgY29sb3I6IHZhcigtLW11
dGVkKTtcbn1cblxuLmJvb2tpbmdSb3dDYW5jZWwge1xuICBwb3NpdGlvbjogYWJzb2x1dGU7XG4gIHRvcDogMTBweDtcbiAgcmlnaHQ6IDEwcHg7XG59Iiwg
Ii5ib29raW5nUm93IHtcbiAgcG9zaXRpb246IHJlbGF0aXZlO1xuICBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1ib3JkZXIpO1xuICBib3JkZXItcmFkaXVz
OiA4cHg7XG4gIHBhZGRpbmc6IDhweCA5MnB4IDhweCAxMHB4O1xufVxuXG4uYm9va2luZ1Jvd0xpbmUxIHtcbiAgZm9udC1zaXplOiAwLjlyZW07XG59XG5c
bi5ib29raW5nUm93TGluZTIge1xuICBkaXNwbGF5OiBmbGV4O1xuICBhbGlnbi1pdGVtczogY2VudGVyO1xuICBmbGV4LXdyYXA6IHdyYXA7XG4gIGdhcDog
NnB4O1xuICBmb250LXNpemU6IDAuNzhyZW07XG4gIGNvbG9yOiB2YXIoLS1tdXRlZCk7XG59XG5cbi5ib29raW5nUm93Q2FuY2VsIHtcbiAgcG9zaXRpb246
IGFic29sdXRlO1xuICB0b3A6IDhweDtcbiAgcmlnaHQ6IDhweDtcbn0iLCAiYm9va2luZ1Jvdy9ib29raW5nUm93TGluZTEvYm9va2luZ1Jvd0xpbmUyL2Jv
b2tpbmdSb3dDYW5jZWwtYmxva2tlbiJdXX0sICJuZXdfZmlsZXMiOiB7fX0=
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
                print(f"FEIL [{relpath} :: {label}]: '{marker}' funnet {count} ganger (forventet 1) - filen har kanskje endret seg siden dette scriptet ble laget (har du kjort runde A, B og C forst?).")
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

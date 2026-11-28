#!/usr/bin/env python3
"""
Retter TS5076-feilen ("??" og "||" uten parentes) i
app/api/admin/settings/mailjet/test/route.ts fra forrige leveranse.

Kjores fra roten av Squashbooking-prosjektet:
  cd ~/Projects/Squashbooking
  python3 scripts/deploy_script_mailjet_test_fix.py
"""
import base64
import json
import os
import subprocess
import sys

PAYLOAD_B64 = """
eyJlZGl0cyI6IHsiYXBwL2FwaS9hZG1pbi9zZXR0aW5ncy9tYWlsamV0L3Rlc3Qvcm91dGUudHMiOiBbWyJGMSBwYXJlbnRlcyBydW5kdCA/PyBvZyB8fCIs
ICIgICAgICAgIG1lc3NhZ2U6IGBNYWlsamV0IGF2dmlzdGUga2FsbGV0IChIVFRQICR7cmVzLnN0YXR1c30pOiAke2RhdGEuRXJyb3JNZXNzYWdlID8/IHRl
eHQuc2xpY2UoMCwgNTAwKSB8fCBcInVramVudCBmZWlsXCJ9YCwiLCAiICAgICAgICBtZXNzYWdlOiBgTWFpbGpldCBhdnZpc3RlIGthbGxldCAoSFRUUCAk
e3Jlcy5zdGF0dXN9KTogJHsoZGF0YS5FcnJvck1lc3NhZ2UgPz8gdGV4dC5zbGljZSgwLCA1MDApKSB8fCBcInVramVudCBmZWlsXCJ9YCwiLCAiRXJyb3JN
ZXNzYWdlLWxpbmplbiAoVFM1MDc2KSJdXX0sICJuZXdfZmlsZXMiOiB7fX0=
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

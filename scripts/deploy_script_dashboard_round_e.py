#!/usr/bin/env python3
"""
Runde E: forste linje i "Siste bookinger" (navn+dato) far et kortere
datoformat OG garanteres a aldri pakke om (ellipsis i stedet), slik at
radene blir ekte, faste to linjer.

FORUTSETTER at runde A, B, C og D er kjort forst.

Kjores fra roten av Squashbooking-prosjektet:
  cd ~/Projects/Squashbooking
  python3 scripts/deploy_script_dashboard_round_e.py
"""
import base64
import json
import os
import subprocess
import sys

PAYLOAD_B64 = """
eyJlZGl0cyI6IHsiYXBwL2FkbWluL0FkbWluRGFzaGJvYXJkLnRzeCI6IFtbIkQxIG55IGtvbXBha3QgZGF0b2Zvcm1hdHRlcmVyIHJldHQgZXR0ZXIgZm9y
bWF0U2xvdCIsICJmdW5jdGlvbiBmb3JtYXRTbG90KHNsb3Q6IFNsb3RJbmZvKTogc3RyaW5nIHtcbiAgcmV0dXJuIGZvcm1hdE9zbG8oc2xvdC5zdGFydFRp
bWUsIFwiRUVFRSBkLiBNTU0geXl5eSAna2wuJyBISDptbVwiKTtcbn0iLCAiZnVuY3Rpb24gZm9ybWF0U2xvdChzbG90OiBTbG90SW5mbyk6IHN0cmluZyB7
XG4gIHJldHVybiBmb3JtYXRPc2xvKHNsb3Quc3RhcnRUaW1lLCBcIkVFRUUgZC4gTU1NIHl5eXkgJ2tsLicgSEg6bW1cIik7XG59XG5cbi8qKlxuICogS29y
dGVyZSB2YXJpYW50IGF2IGZvcm1hdFNsb3QgLSB1dGVuIHVrZWRhZyBvZyDDpXJzdGFsbCAtIGJydWt0IEtVTiBww6VcbiAqIGbDuHJzdGUgbGluamUgaSBc
IlNpc3RlIGJvb2tpbmdlclwiIChzZSB3aGVuUGxheWVkIHVuZGVyKSwgZGVyIG5hdm4rZGF0byBtw6VcbiAqIGRlbGUgcGxhc3NlbiBww6Ugw6luIGxpbmpl
IG1lZCBrbmFwcGVuIGkgaGrDuHJuZXQuIGZvcm1hdFNsb3Qgc2VsdiBicnVrZXNcbiAqIGZvcnRzYXR0IHVlbmRyZXQgYW5kcmUgc3RlZGVyIChmLmVrcy4g
QXZseXMtYmVrcmVmdGVsc2VuKS5cbiAqL1xuZnVuY3Rpb24gZm9ybWF0U2xvdENvbXBhY3Qoc2xvdDogU2xvdEluZm8pOiBzdHJpbmcge1xuICByZXR1cm4g
Zm9ybWF0T3NsbyhzbG90LnN0YXJ0VGltZSwgXCJkLiBNTU0gJ2tsLicgSEg6bW1cIik7XG59IiwgImZvcm1hdFNsb3QtZnVua3Nqb25lbiJdLCBbIkQyIHdo
ZW5QbGF5ZWQgYnJ1a2VyIGRlbiBrb3J0ZSB2YXJpYW50ZW4iLCAiICAgICAgICAgICAgICAgICAgY29uc3Qgd2hlblBsYXllZCA9XG4gICAgICAgICAgICAg
ICAgICAgIGJvb2tpbmcuc2xvdHMubGVuZ3RoID4gMVxuICAgICAgICAgICAgICAgICAgICAgID8gYCR7Ym9va2luZy5zbG90cy5sZW5ndGh9IMO4a3Rlciwg
ZsO4cnN0ZSAke2Zvcm1hdFNsb3QoYm9va2luZy5zbG90c1swXSl9YFxuICAgICAgICAgICAgICAgICAgICAgIDogZm9ybWF0U2xvdChib29raW5nLnNsb3Rz
WzBdKTsiLCAiICAgICAgICAgICAgICAgICAgY29uc3Qgd2hlblBsYXllZCA9XG4gICAgICAgICAgICAgICAgICAgIGJvb2tpbmcuc2xvdHMubGVuZ3RoID4g
MVxuICAgICAgICAgICAgICAgICAgICAgID8gYCR7Ym9va2luZy5zbG90cy5sZW5ndGh9IMO4a3RlciwgZsO4cnN0ZSAke2Zvcm1hdFNsb3RDb21wYWN0KGJv
b2tpbmcuc2xvdHNbMF0pfWBcbiAgICAgICAgICAgICAgICAgICAgICA6IGZvcm1hdFNsb3RDb21wYWN0KGJvb2tpbmcuc2xvdHNbMF0pOyIsICJ3aGVuUGxh
eWVkLWJlcmVnbmluZ2VuIl1dLCAiYXBwL2FkbWluL2FkbWluLm1vZHVsZS5jc3MiOiBbWyJDMSBib29raW5nUm93TGluZTEga3V0dGVzIG1lZCBlbGxpcHNp
cyBpIHN0ZWRldCBmb3IgYSBwYWtrZSBvbSIsICIuYm9va2luZ1Jvd0xpbmUxIHtcbiAgZm9udC1zaXplOiAwLjlyZW07XG59IiwgIi5ib29raW5nUm93TGlu
ZTEge1xuICBmb250LXNpemU6IDAuOXJlbTtcbiAgd2hpdGUtc3BhY2U6IG5vd3JhcDtcbiAgb3ZlcmZsb3c6IGhpZGRlbjtcbiAgdGV4dC1vdmVyZmxvdzog
ZWxsaXBzaXM7XG59IiwgImJvb2tpbmdSb3dMaW5lMS1yZWdlbGVuIl1dfSwgIm5ld19maWxlcyI6IHt9fQ==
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
                print(f"FEIL [{relpath} :: {label}]: '{marker}' funnet {count} ganger (forventet 1) - filen har kanskje endret seg siden dette scriptet ble laget (har du kjort runde A-D forst?).")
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

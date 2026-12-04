"""schema.js (Schema des lokalen Modus) muss zum aktuellen Server-Schema passen."""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def test_local_schema_is_current():
    r = subprocess.run([sys.executable, os.path.join("tools", "gen-local-schema.py"), "--check"],
                       cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr

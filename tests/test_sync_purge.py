import time

import app.sync as sync
from helpers import connect, make_db


def test_purge_old_tombstones_only(tmp_path):
    c = connect(make_db(str(tmp_path / "p")))
    for n in ("Alt", "Neu"):
        c.execute("INSERT INTO cats (name, species, sort) VALUES (?, 'cat', 1)", (n,))
    uids = {n: c.execute("SELECT uid FROM cats WHERE name = ?", (n,)).fetchone()[0] for n in ("Alt", "Neu")}
    c.execute("DELETE FROM cats")
    c.execute("UPDATE sync_tomb SET hlc = '0000000000001-0000-x' WHERE uid = ?", (uids["Alt"],))   # uralt
    c.execute("INSERT INTO sync_pending (tbl, uid, payload, created) VALUES ('cats', 'x', '{}', ?)", (time.time() - 100 * 86400,))
    c.execute("INSERT INTO sync_pending (tbl, uid, payload, created) VALUES ('cats', 'y', '{}', ?)", (time.time(),))
    res = sync.purge(c)
    assert res == {"tombstones": 1, "pending": 1}
    assert not c.execute("SELECT 1 FROM sync_tomb WHERE uid = ?", (uids["Alt"],)).fetchone()
    assert not c.execute("SELECT 1 FROM sync_log WHERE uid = ?", (uids["Alt"],)).fetchone()
    assert c.execute("SELECT 1 FROM sync_tomb WHERE uid = ?", (uids["Neu"],)).fetchone()
    assert c.execute("SELECT 1 FROM sync_log WHERE uid = ?", (uids["Neu"],)).fetchone()
    assert c.execute("SELECT COUNT(*) FROM sync_pending").fetchone()[0] == 1
    assert sync.purge(c) == {"tombstones": 0, "pending": 0}

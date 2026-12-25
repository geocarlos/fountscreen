import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from fountscreen import autosave as autosave_mod
from fountscreen.autosave import AutosaveError, AutosaveStore


class Store(AutosaveStore):
    """The store as seen from one workspace."""

    def write(self, slot, text, for_id=None, workspace="w1"):
        super().write(slot, text, for_id, workspace=workspace)

    def list(self, workspace="w1"):
        return super().list(workspace=workspace)

    def read(self, slot, workspace="w1"):
        return super().read(slot, workspace=workspace)


class WatchedLock:
    """Wraps the store's lock and reports a thread that has to wait for it."""

    def __init__(self, lock):
        self.lock = lock
        self.waiting = threading.Event()

    def __enter__(self):
        if not self.lock.acquire(blocking=False):
            self.waiting.set()
            self.lock.acquire()

    def __exit__(self, *exc):
        self.lock.release()


class AutosaveTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name) / "autosave"
        self.store = Store(self.folder)

    def files(self):
        return sorted(p.name for p in self.folder.iterdir()) if self.folder.is_dir() else []

    def test_round_trip(self):
        text = "INT. ROOM - DAY\r\n\nA\n\u0020\u0020\n\U0001F600\x00"
        self.store.write("sandbox", text, "scripts/Bus Stop.fountain")
        self.store.write("step-2", "b")
        listed = {d["slot"]: d for d in self.store.list()}
        self.assertEqual(listed["sandbox"]["for_id"], "scripts/Bus Stop.fountain")
        self.assertEqual(listed["sandbox"]["size"], len(text.encode("utf-8")))
        self.assertIsNone(listed["step-2"]["for_id"])
        self.assertEqual(self.store.read("sandbox")["text"], text)
        self.store.discard("sandbox")
        self.store.discard("step-2")
        self.assertEqual(self.files(), [])
        self.assertEqual(self.store.list(), [])

    def test_bad_slots(self):
        for slot in ("", "A", "a\n", "a/b", "../a", "a.b", "a" * 41, "\u0663", "a b", None, 5, ["a"]):
            with self.subTest(slot=slot):
                for call in (lambda: self.store.write(slot, "x"), lambda: self.store.read(slot),
                             lambda: self.store.discard(slot)):
                    self.assertRaises(AutosaveError, call)
        self.assertEqual(self.files(), [])

    def test_windows_device_names_are_ordinary_slots(self):
        for slot in ("con", "nul", "aux", "prn", "com1", "lpt9"):
            self.store.write(slot, slot)
            self.assertEqual(self.store.read(slot)["text"], slot)
            self.assertIn(f"slot-{slot}.draft", self.files())
            self.store.discard(slot)
        self.assertEqual(self.files(), [])

    def test_bad_for_id_and_text(self):
        for for_id in ("../x.fountain", "scripts/../x.fountain", "scripts/a/b.fountain", "projects/a",
                       "scripts/CON.fountain", "C:/x.fountain", "scripts/a.txt", "scripts/a\x00.fountain", 5):
            with self.subTest(for_id=for_id):
                self.assertRaises(AutosaveError, self.store.write, "s", "x", for_id)
        for text in (None, 5, b"x", "\ud800"):
            self.assertRaises(AutosaveError, self.store.write, "s", text)
        self.assertEqual(self.files(), [])

    def test_size_cap_counts_utf8_bytes(self):
        with mock.patch.object(autosave_mod, "MAX_BYTES", 4):
            self.store.write("s", "abcd")
            self.assertRaises(AutosaveError, self.store.write, "s", "abcde")
            self.assertRaises(AutosaveError, self.store.write, "s", "\u00e9\u00e9\u00e9")
            self.assertEqual(self.store.read("s")["text"], "abcd")

    def test_failed_replace_keeps_the_previous_draft(self):
        self.store.write("s", "old")
        with mock.patch.object(autosave_mod, "replace_with_retry", side_effect=PermissionError(13, "no")):
            self.assertRaises(PermissionError, self.store.write, "s", "new")
        self.assertEqual(self.store.read("s")["text"], "old")
        self.assertEqual(self.files(), ["slot-s.draft"])

    def test_leftover_temp_files_are_removed(self):
        self.store.write("s", "x")
        self.store.write("s-2", "y")
        (self.folder / ".slot-s.draft.abc.tmp").write_text("script")
        (self.folder / ".slot-s-2.draft.abc.tmp").write_text("script")
        self.store.discard("s")
        self.assertEqual(self.files(), [".slot-s-2.draft.abc.tmp", "slot-s-2.draft"])
        self.store.list()
        self.assertEqual(self.files(), ["slot-s-2.draft"])

    def test_missing_and_damaged(self):
        self.store.discard("nothing")  # not even the folder exists
        self.assertRaises(AutosaveError, self.store.read, "nothing")
        self.store.write("s", "x")
        self.store.discard("nothing")
        for raw in (b"", b"junk", b"[1]\nx", b'{"for_id": "../x"}\nx', b"[" * 3000 + b"\n",
                    b'{"for_id": null}\n\xff'):
            (self.folder / "slot-bad.draft").write_bytes(raw)
            self.assertRaises(AutosaveError, self.store.read, "bad")
        (self.folder / "slot-bad.draft").write_bytes(b"junk")
        self.assertEqual([d["slot"] for d in self.store.list()], ["s"])
        self.store.discard("bad")
        self.assertEqual(self.files(), ["slot-s.draft"])

    def test_for_id_is_only_reported_in_the_workspace_that_wrote_it(self):
        self.store.write("s", "text", "scripts/a.fountain")
        self.assertIsNone(self.store.list("w2")[0]["for_id"])
        self.assertEqual(self.store.read("s", "w2"), {"slot": "s", "for_id": None, "text": "text"})
        self.assertEqual(self.store.read("s")["for_id"], "scripts/a.fountain")
        # a header that does not name its workspace (or names junk) keeps the text too
        for header in (b'{"for_id": "scripts/a.fountain"}', b'{"for_id": "scripts/a.fountain", "workspace": 5}'):
            (self.folder / "slot-s.draft").write_bytes(header + b"\ntext")
            self.assertIsNone(self.store.list()[0]["for_id"])
            self.assertEqual(self.store.read("s")["text"], "text")

    def test_list_waits_for_a_write_instead_of_removing_its_temp_file(self):
        self.store.write("s", "old")
        watched = self.store._lock = WatchedLock(self.store._lock)
        replace = autosave_mod.replace_with_retry
        lister = threading.Thread(target=self.store.list)

        def replace_while_listing(src, dst):
            lister.start()
            # until list() either waits for this write or has run to the end
            while lister.is_alive() and not watched.waiting.wait(0.01):
                pass
            replace(src, dst)

        with mock.patch.object(autosave_mod, "replace_with_retry", replace_while_listing):
            self.store.write("s", "new")
        lister.join()
        self.assertEqual(self.store.read("s")["text"], "new")

    def test_concurrent_writes_to_one_slot(self):
        texts = [str(i) * 50_000 for i in range(8)]
        errors = []

        def write(text):
            try:
                for _ in range(5):
                    self.store.write("s", text)
            except Exception as e:  # reported below; a thread's exception would be lost
                errors.append(e)

        threads = [threading.Thread(target=write, args=(t,)) for t in texts]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(errors, [])
        self.assertIn(self.store.read("s")["text"], texts)
        self.assertEqual(self.files(), ["slot-s.draft"])


if __name__ == "__main__":
    unittest.main()

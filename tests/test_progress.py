import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from fountscreen import progress
from fountscreen.progress import MAX_ATTEMPTS, ProgressError, ProgressStore, ReadOnlyError


class ProgressTestBase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.dir = Path(self._tmp.name)
        self.file = self.dir / "progress.json"
        self.bak = self.dir / "progress.json.bak"

    def store(self) -> ProgressStore:
        return ProgressStore(self.file)

    def corrupt_files(self):
        return list(self.dir.glob("progress.corrupt-*.json"))

    def step(self, store, step="m3-l3-s1", passed=True, helped=False):
        return store.update("record_step", {"step": step, "passed": passed, "helped": helped})


class RoundTripTests(ProgressTestBase):
    def test_fresh_start_has_no_notice(self):
        s = self.store()
        snap = s.snapshot()
        self.assertEqual(snap["notice"], "")
        self.assertEqual(snap["schema_version"], 1)
        self.assertFalse(snap["read_only"])
        self.assertFalse(self.file.exists())

    def test_all_ops_round_trip(self):
        s = self.store()
        self.step(s)
        s.update("record_checkpoint", {"id": "m3-cp", "score": 0.83, "passed": True, "checks": {"element.type": True}})
        s.update("set_personalization", {"genre": "drama", "hero": "Alex"})
        s.update("set_lesson_status", {"lesson": "m3-l3", "status": "completed_with_help"})
        s.update("set_capstone", {"status": "in_progress", "project": "projects/My Short Film"})
        t = self.store().snapshot()
        self.assertEqual(t["personalization"], {"genre": "drama", "hero": "Alex"})
        self.assertEqual(t["lessons"]["m3-l3"]["status"], "completed_with_help")
        self.assertTrue(t["lessons"]["m3-l3"]["steps"]["m3-l3-s1"]["passed"])
        self.assertEqual(t["checkpoints"]["m3-cp"]["best"], 0.83)
        self.assertEqual(t["capstone"], {"status": "in_progress", "project": "projects/My Short Film",
                                         "project_state": "unknown"})
        self.assertEqual(t["notice"], "")

    def test_step_attempts_count_and_passed_is_sticky(self):
        s = self.store()
        self.step(s, passed=False)
        self.step(s, passed=True, helped=True)
        snap = self.step(s, passed=False)
        st = snap["lessons"]["m3-l3"]["steps"]["m3-l3-s1"]
        self.assertEqual((st["attempts"], st["passed"], st["helped"]), (3, True, True))
        self.assertEqual(snap["lessons"]["m3-l3"]["status"], "in_progress")

    def test_record_step_does_not_downgrade_completed_status(self):
        s = self.store()
        s.update("set_lesson_status", {"lesson": "m3-l3", "status": "completed"})
        snap = self.step(s)
        self.assertEqual(snap["lessons"]["m3-l3"]["status"], "completed")

    def test_backup_of_previous_good_file_on_each_save(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        self.assertFalse(self.bak.exists())
        self.step(s, "m1-l1-s2")
        before = json.loads(self.bak.read_text(encoding="utf-8"))
        self.assertEqual(list(before["lessons"]["m1-l1"]["steps"]), ["m1-l1-s1"])
        self.step(s, "m1-l1-s3")
        after = json.loads(self.bak.read_text(encoding="utf-8"))
        self.assertEqual(list(after["lessons"]["m1-l1"]["steps"]), ["m1-l1-s1", "m1-l1-s2"])

    def test_no_temp_files_left_behind(self):
        s = self.store()
        self.step(s)
        self.step(s, "m3-l3-s2")
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), ["progress.json", "progress.json.bak"])


class RecoveryTests(ProgressTestBase):
    def test_corrupt_file_without_bak_starts_fresh_with_notice(self):
        self.file.write_text("{not json", encoding="utf-8")
        s = self.store()
        snap = s.snapshot()
        self.assertEqual(snap["lessons"], {})
        self.assertIn("no usable backup", snap["notice"])
        moved = self.corrupt_files()
        self.assertEqual(len(moved), 1)
        self.assertEqual(moved[0].read_text(encoding="utf-8"), "{not json")  # nothing discarded
        self.assertFalse(self.file.exists())
        self.assertIn(moved[0].name, snap["notice"])

    def test_corrupt_file_with_bak_restores_backup(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        self.step(s, "m1-l1-s2")  # .bak now holds the state with s1 only
        self.file.write_text('{"schema_version": 1, "lessons": []}', encoding="utf-8")  # wrong shape
        t = self.store()
        snap = t.snapshot()
        self.assertIn("backup was restored", snap["notice"])
        self.assertEqual(list(snap["lessons"]["m1-l1"]["steps"]), ["m1-l1-s1"])
        self.assertEqual(len(self.corrupt_files()), 1)

    def test_corrupt_bak_too_starts_fresh(self):
        self.file.write_text("garbage", encoding="utf-8")
        self.bak.write_text("also garbage", encoding="utf-8")
        snap = self.store().snapshot()
        self.assertEqual(snap["lessons"], {})
        self.assertNotEqual(snap["notice"], "")

    def test_missing_file_with_bak_restores(self):
        s = self.store()
        self.step(s)
        self.step(s, "m3-l3-s2")
        self.file.unlink()
        snap = self.store().snapshot()
        self.assertIn("missing", snap["notice"])
        self.assertIn("m3-l3-s1", snap["lessons"]["m3-l3"]["steps"])

    def test_corrupt_file_is_never_copied_over_the_bak(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        self.step(s, "m1-l1-s2")
        good_bak = self.bak.read_text(encoding="utf-8")
        self.file.write_text("garbage", encoding="utf-8")
        with mock.patch.object(ProgressStore, "_quarantine", return_value=None):
            t = self.store()  # could not rename: file stays in place
        self.assertIn("left in place", t.notice)
        self.step(t, "m1-l1-s3")
        self.assertEqual(self.bak.read_text(encoding="utf-8"), good_bak)

    def test_save_refuses_when_corrupt_main_cannot_be_set_aside(self):
        s = self.store()
        self.step(s)
        self.file.write_bytes(b"garbage")  # corrupted after load
        with mock.patch.object(ProgressStore, "_quarantine", return_value=None):
            with self.assertRaises(ProgressError):
                self.step(s, "m3-l3-s2")
        self.assertEqual(self.file.read_bytes(), b"garbage")

    def test_save_quarantines_main_corrupted_after_load(self):
        s = self.store()
        self.step(s)
        self.file.write_bytes(b"garbage")
        self.step(s, "m3-l3-s2")
        self.assertEqual(self.corrupt_files()[0].read_bytes(), b"garbage")
        self.assertIn("m3-l3-s2", self.store().snapshot()["lessons"]["m3-l3"]["steps"])

    def test_transient_read_error_is_not_corruption(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        self.step(s, "m1-l1-s2")
        before = self.file.read_bytes()
        real = Path.read_text
        locked = {"on": True}

        def flaky(self_, *a, **k):
            if locked["on"] and self_.name == "progress.json":
                raise PermissionError(13, "locked")
            return real(self_, *a, **k)

        with mock.patch.object(Path, "read_text", flaky), mock.patch("time.sleep"):
            t = self.store()
            self.assertTrue(t.unavailable)
            self.assertIn("temporarily unreadable", t.notice)
            self.assertEqual(self.corrupt_files(), [])
            with self.assertRaises(ProgressError):
                self.step(t, "m1-l1-s3")
            with self.assertRaises(ProgressError):
                t.reset("all")
            self.assertEqual(self.file.read_bytes(), before)
            locked["on"] = False  # lock clears: the next write reloads and works
            self.step(t, "m1-l1-s3")
        self.assertFalse(t.unavailable)
        steps = self.store().snapshot()["lessons"]["m1-l1"]["steps"]
        self.assertEqual(sorted(steps), ["m1-l1-s1", "m1-l1-s2", "m1-l1-s3"])

    def test_transient_read_error_retries_before_giving_up(self):
        s = self.store()
        self.step(s)
        real = Path.read_text
        calls = {"n": 0}

        def once(self_, *a, **k):
            if self_.name == "progress.json":
                calls["n"] += 1
                if calls["n"] == 1:
                    raise PermissionError(13, "locked")
            return real(self_, *a, **k)

        with mock.patch.object(Path, "read_text", once), mock.patch("time.sleep"):
            t = self.store()
        self.assertFalse(t.unavailable)
        self.assertEqual(t.notice, "")
        self.assertIn("m3-l3", t.snapshot()["lessons"])

    def test_newer_schema_bak_is_not_overwritten(self):
        newer = json.dumps({"schema_version": 2, "x": 1})
        self.bak.write_text(newer, encoding="utf-8")
        s = self.store()
        self.step(s, "m1-l1-s1")
        self.step(s, "m1-l1-s2")
        self.assertEqual(self.bak.read_text(encoding="utf-8"), newer)

    def test_wrong_types_in_sections_are_treated_as_corrupt(self):
        for bad in ('[]', '{"schema_version": "1"}', '{"schema_version": 1, "capstone": 5}',
                    '{"schema_version": 1, "lessons": {"m1-l1": 3}}', '{"schema_version": true}'):
            with self.subTest(bad=bad):
                self.file.write_text(bad, encoding="utf-8")
                snap = ProgressStore(self.file).snapshot()
                self.assertNotEqual(snap["notice"], "")
                self.assertEqual(snap["lessons"], {})


class CompatibilityTests(ProgressTestBase):
    def test_unknown_ids_and_keys_are_preserved(self):
        doc = {"schema_version": 1, "created": "x", "updated": "x", "content_version": "abc",
               "personalization": {"future": 1},
               "lessons": {"m99-l9": {"status": "completed", "steps": {"m99-l9-s1": {"passed": True}}, "extra": 1}},
               "checkpoints": {"m99-cp": {"best": 0.9, "attempts": []}},
               "capstone": {}, "novel": [1, 2]}
        self.file.write_text(json.dumps(doc), encoding="utf-8")
        s = self.store()
        self.step(s)
        saved = json.loads(self.file.read_text(encoding="utf-8"))
        self.assertEqual(saved["lessons"]["m99-l9"], doc["lessons"]["m99-l9"])
        self.assertEqual(saved["checkpoints"]["m99-cp"], doc["checkpoints"]["m99-cp"])
        self.assertEqual(saved["novel"], [1, 2])
        self.assertEqual(saved["personalization"], {"future": 1})
        self.assertEqual(saved["content_version"], "abc")

    def test_newer_schema_is_read_only_and_untouched(self):
        text = json.dumps({"schema_version": 2, "lessons": {"m1-l1": {"status": "completed"}}})
        self.file.write_text(text, encoding="utf-8")
        s = self.store()
        self.assertTrue(s.snapshot()["read_only"])
        self.assertIn("newer version", s.snapshot()["notice"])
        with self.assertRaises(ReadOnlyError):
            self.step(s)
        with self.assertRaises(ProgressError):  # ReadOnlyError is a ProgressError
            s.reset("all")
        self.assertEqual(self.file.read_text(encoding="utf-8"), text)
        self.assertFalse(self.bak.exists())
        self.assertEqual(self.corrupt_files(), [])

    def test_migrations_hook_exists_and_is_empty(self):
        self.assertEqual(progress.MIGRATIONS, [])

    def test_migration_hook_runs_in_order_and_writes_version_backup(self):
        calls = []

        def m1(d):
            calls.append(1)
            d["migrated"] = True
            return d

        self.file.write_text(json.dumps({"schema_version": 1, "lessons": {}}), encoding="utf-8")
        with mock.patch.object(progress, "SCHEMA_VERSION", 2), mock.patch.object(progress, "MIGRATIONS", [m1]):
            snap = ProgressStore(self.file).snapshot()
        self.assertEqual(calls, [1])
        self.assertEqual(snap["schema_version"], 2)
        self.assertTrue(snap["migrated"])
        self.assertTrue((self.dir / "progress.v1.bak").exists())


class ResetTests(ProgressTestBase):
    def seed(self):
        s = self.store()
        for step in ("m3-l1-s1", "m3-l2-s1", "m4-l1-s1", "m99-l1-s1"):
            self.step(s, step)
        s.update("record_checkpoint", {"id": "m3-cp", "score": 0.5, "passed": False})
        s.update("record_checkpoint", {"id": "m4-cp", "score": 0.9, "passed": True})
        s.update("set_personalization", {"genre": "calm"})
        return s

    def test_reset_lesson(self):
        snap = self.seed().reset("m3-l1")
        self.assertEqual(sorted(snap["lessons"]), ["m3-l2", "m4-l1", "m99-l1"])

    def test_reset_checkpoint(self):
        snap = self.seed().reset("m3-cp")
        self.assertEqual(sorted(snap["checkpoints"]), ["m4-cp"])
        self.assertIn("m3-l1", snap["lessons"])

    def test_reset_module_keeps_other_modules_and_unknown_ids(self):
        snap = self.seed().reset("m3")
        self.assertEqual(sorted(snap["lessons"]), ["m4-l1", "m99-l1"])
        self.assertEqual(sorted(snap["checkpoints"]), ["m4-cp"])
        self.assertEqual(snap["personalization"], {"genre": "calm"})

    def test_module_scope_does_not_match_prefix_of_other_module(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        self.step(s, "m10-l1-s1")
        self.assertEqual(sorted(s.reset("m1")["lessons"]), ["m10-l1"])

    def test_reset_all_keeps_bak_of_previous_progress(self):
        s = self.seed()
        snap = s.reset("all")
        self.assertEqual((snap["lessons"], snap["checkpoints"], snap["personalization"]), ({}, {}, {}))
        bak = json.loads(self.bak.read_text(encoding="utf-8"))
        self.assertIn("m3-l1", bak["lessons"])

    def test_reset_rejects_bad_scope(self):
        s = self.store()
        for bad in ("", "everything", "M3", "m3-", "../x", "m3-l1-s1", None, 3, ["all"]):
            with self.subTest(scope=bad), self.assertRaises(ProgressError):
                s.reset(bad)


class AttemptsCapTests(ProgressTestBase):
    def test_checkpoint_attempts_capped_to_last_ten(self):
        s = self.store()
        for i in range(15):
            s.update("record_checkpoint", {"id": "m2-cp", "score": i / 20, "passed": False})
        cp = s.snapshot()["checkpoints"]["m2-cp"]
        self.assertEqual(len(cp["attempts"]), MAX_ATTEMPTS)
        self.assertEqual([a["score"] for a in cp["attempts"]], [i / 20 for i in range(5, 15)])
        self.assertEqual(cp["best"], 14 / 20)  # best survives the cap

    def test_best_and_passed_never_decrease(self):
        s = self.store()
        s.update("record_checkpoint", {"id": "m2-cp", "score": 0.9, "passed": True})
        cp = s.update("record_checkpoint", {"id": "m2-cp", "score": 0.1, "passed": False})["checkpoints"]["m2-cp"]
        self.assertEqual((cp["best"], cp["passed"]), (0.9, True))

    def test_oversized_stored_attempts_are_trimmed_on_next_record(self):
        doc = {"schema_version": 1, "checkpoints": {"m2-cp": {"best": 0.1, "attempts": [{"score": 0.1}] * 30}}}
        self.file.write_text(json.dumps(doc), encoding="utf-8")
        s = self.store()
        cp = s.update("record_checkpoint", {"id": "m2-cp", "score": 0.2, "passed": False})["checkpoints"]["m2-cp"]
        self.assertEqual(len(cp["attempts"]), MAX_ATTEMPTS)


class ReplaceRetryTests(ProgressTestBase):
    def test_save_survives_two_failed_replaces(self):
        s = self.store()
        real = os.replace
        calls = {"n": 0}

        def flaky(src, dst):
            calls["n"] += 1
            if calls["n"] <= 2:
                raise PermissionError(13, "locked")
            return real(src, dst)

        with mock.patch("os.replace", side_effect=flaky), mock.patch("time.sleep"):
            self.step(s)
        self.assertGreater(calls["n"], 2)
        self.assertTrue(self.store().snapshot()["lessons"]["m3-l3"]["steps"]["m3-l3-s1"]["passed"])

    def test_persistent_lock_raises_and_leaves_state_and_file_unchanged(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        on_disk = self.file.read_text(encoding="utf-8")
        with mock.patch("os.replace", side_effect=PermissionError(13, "locked")), mock.patch("time.sleep"):
            with self.assertRaises(ProgressError):
                self.step(s, "m1-l1-s2")
        self.assertEqual(self.file.read_text(encoding="utf-8"), on_disk)
        self.assertNotIn("m1-l1-s2", s.snapshot()["lessons"]["m1-l1"]["steps"])
        self.assertEqual([p.name for p in self.dir.iterdir() if p.name.endswith(".tmp")], [])
        self.step(s, "m1-l1-s2")  # recovers once the lock clears
        self.assertIn("m1-l1-s2", self.store().snapshot()["lessons"]["m1-l1"]["steps"])


class ValidationTests(ProgressTestBase):
    def assertRejected(self, op, payloads):
        s = self.store()
        for p in payloads:
            with self.subTest(op=op, payload=p), self.assertRaises(ProgressError):
                s.update(op, p)
        self.assertFalse(self.file.exists())  # nothing was written

    def test_unknown_op_and_non_object_payloads(self):
        s = self.store()
        for op in ("nope", "", None, 5):
            with self.subTest(op=op), self.assertRaises(ProgressError):
                s.update(op, {})
        for p in (None, [], "x", 3):
            with self.subTest(payload=p), self.assertRaises(ProgressError):
                s.update("record_step", p)

    def test_record_step_rejects_bad_payloads(self):
        self.assertRejected("record_step", [
            {}, {"step": "m3-l3-s1"}, {"passed": True},
            {"step": "m3-l3", "passed": True}, {"step": "m3-l3-s", "passed": True},
            {"step": "../m3-l3-s1", "passed": True}, {"step": "m3-l3-s1\n", "passed": True},
            {"step": "m3-l3-s1", "passed": "yes"}, {"step": "m3-l3-s1", "passed": 1},
            {"step": "m3-l3-s1", "passed": True, "helped": "no"},
            {"step": 7, "passed": True},
            {"step": "m3-l3-s1", "passed": True, "answer": "INT. ROOM - DAY"},  # no raw text
        ])

    def test_record_checkpoint_rejects_bad_payloads(self):
        ok = {"id": "m3-cp", "score": 0.5, "passed": True}
        self.assertRejected("record_checkpoint", [
            {}, {**ok, "id": "m3-l1"}, {**ok, "id": "x"}, {**ok, "id": None},
            {**ok, "score": 1.1}, {**ok, "score": -0.1}, {**ok, "score": "0.5"},
            {**ok, "score": float("nan")}, {**ok, "score": float("inf")}, {**ok, "score": True},
            {**ok, "passed": "true"},
            {**ok, "checks": []}, {**ok, "checks": {"a": 1}}, {**ok, "checks": {"has space": True}},
            {**ok, "checks": {f"c{i}": True for i in range(41)}},
            {**ok, "text": "INT. ROOM - DAY"},
        ])

    def test_set_personalization_rejects_bad_payloads(self):
        self.assertRejected("set_personalization", [
            {}, {"genre": ""}, {"genre": "   "}, {"genre": "x" * 41}, {"genre": 3},
            {"genre": "line\nbreak"}, {"hero": ""}, {"hero": "x" * 41}, {"hero": None},
            {"hero": "tab\there"}, {"style": "drama"}, {"instrument": 3}, {"theme": "dark"},
        ])

    def test_set_personalization_partial_update_keeps_other_value(self):
        s = self.store()
        s.update("set_personalization", {"genre": "  thriller "})
        snap = s.update("set_personalization", {"hero": "Sam"})
        self.assertEqual(snap["personalization"], {"genre": "thriller", "hero": "Sam"})

    def test_set_lesson_status_rejects_bad_payloads(self):
        self.assertRejected("set_lesson_status", [
            {}, {"lesson": "m3-l3"}, {"status": "completed"},
            {"lesson": "m3", "status": "completed"}, {"lesson": "m3-l3-s1", "status": "completed"},
            {"lesson": "m3-l3", "status": "done"}, {"lesson": "m3-l3", "status": None},
            {"lesson": 3, "status": "completed"},
        ])

    def test_set_capstone_rejects_bad_payloads(self):
        ok = "projects/My Film"
        self.assertRejected("set_capstone", [
            {}, {"status": "finished"}, {"project": ok},
            {"status": "completed", "project": ""}, {"status": "completed", "project": 4},
            {"status": "completed", "project": "C:\\Users\\me\\Film"},
            {"status": "completed", "project": "/etc/Film"},
            {"status": "completed", "project": "\\\\server\\share\\Film"},
            {"status": "completed", "project": "projects/../x"},
            {"status": "completed", "project": "projects//x"},
            {"status": "completed", "project": "projects/"},
            {"status": "completed", "project": "projects/a/b"},
            {"status": "completed", "project": "scripts/Film"},
            {"status": "completed", "project": "projects/Film.fountain/.."},
            {"status": "completed", "project": "projects/CON"},
            {"status": "completed", "project": "projects/a\nb"},
            {"status": "completed", "project": "projects/" + "x" * 81},
            {"status": "completed", "project": "projects/ lead"},
            {"status": "completed", "book": ok},
        ])


class NoRawTextTests(ProgressTestBase):
    def test_saved_file_contains_only_schema_fields(self):
        s = self.store()
        text = "INT. SECRET ROOM - NIGHT\n\nALEX opens the safe."
        with self.assertRaises(ProgressError):
            s.update("record_step", {"step": "m1-l1-s1", "passed": True, "text": text})
        with self.assertRaises(ProgressError):
            s.update("set_personalization", {"genre": text})
        with self.assertRaises(ProgressError):
            s.update("record_checkpoint", {"id": "m2-cp", "score": 1, "passed": True, "checks": {text: True}})
        self.step(s, "m1-l1-s1")
        s.update("record_checkpoint", {"id": "m2-cp", "score": 1, "passed": True, "checks": {"element.type": True}})
        text = self.file.read_text(encoding="utf-8")
        self.assertNotIn("SECRET", text)
        self.assertNotIn("safe", text)


class ExtrasTests(ProgressTestBase):
    def test_dismiss_notice(self):
        self.file.write_text("garbage", encoding="utf-8")
        s = self.store()
        self.assertNotEqual(s.snapshot()["notice"], "")
        self.assertEqual(s.dismiss_notice()["notice"], "")
        self.assertEqual(s.snapshot()["notice"], "")

    def test_content_version_updates_on_record_ops(self):
        s = self.store()
        self.assertEqual(s.update("record_step", {"step": "m1-l1-s1", "passed": True,
                                                  "content_version": "abc.123-x_y"})["content_version"], "abc.123-x_y")
        snap = s.update("record_checkpoint", {"id": "m2-cp", "score": 1, "passed": True, "content_version": "v2"})
        self.assertEqual(snap["content_version"], "v2")
        self.assertEqual(self.step(s)["content_version"], "v2")  # absent: unchanged

    def test_content_version_rejects_bad_values(self):
        s = self.store()
        for bad in ("", "x" * 65, "has space", "a/b", 5, None, "\u0663", "x\n"):
            with self.subTest(cv=bad), self.assertRaises(ProgressError):
                s.update("record_step", {"step": "m1-l1-s1", "passed": True, "content_version": bad})
        with self.assertRaises(ProgressError):
            s.update("record_checkpoint", {"id": "m2-cp", "score": 1, "passed": True, "content_version": "a b"})
        self.assertFalse(self.file.exists())

    def test_ids_reject_unicode_digits_and_zero(self):
        s = self.store()
        for step in ("m\u0663-l1-s1", "m3-l\u0661-s1", "m3-l1-s\u0661", "m0-l1-s1", "m00-l1-s1",
                     "m3-l0-s1", "m3-l1-s0", "m03-l1-s1", "m3-l01-s1"):
            with self.subTest(step=step), self.assertRaises(ProgressError):
                s.update("record_step", {"step": step, "passed": True})
        for scope in ("m0", "m03", "m\u0663", "m3-l0"):
            with self.subTest(scope=scope), self.assertRaises(ProgressError):
                s.reset(scope)

    def test_reset_all_writes_safety_copy(self):
        s = self.store()
        self.step(s)
        before = self.file.read_bytes()
        s.reset("all")
        copies = list(self.dir.glob("progress.reset-*.bak"))
        self.assertEqual(len(copies), 1)
        self.assertEqual(copies[0].read_bytes(), before)
        s.reset("all")  # same-second collision gets its own copy
        self.assertEqual(len(list(self.dir.glob("progress.reset-*.bak"))), 2)

    def test_reset_all_copies_the_backup_when_the_main_file_is_gone(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        self.step(s, "m1-l1-s2")
        backup = self.bak.read_bytes()
        self.file.write_text("{broken", encoding="utf-8")
        t = self.store()  # sets the damaged file aside and shows the backup
        t.reset("all")
        self.assertEqual(t.reset_copy.read_bytes(), backup)

    def test_reset_all_copies_after_a_lock_clears(self):
        s = self.store()
        self.step(s)
        before = self.file.read_bytes()
        with mock.patch.object(Path, "read_text", side_effect=PermissionError(13, "locked")), \
                mock.patch("time.sleep"):
            t = self.store()
        self.assertTrue(t.unavailable)
        t.reset("all")
        self.assertEqual(t.reset_copy.read_bytes(), before)

    def test_scoped_reset_makes_no_safety_copy(self):
        s = self.store()
        self.step(s)
        s.reset("m3")
        self.assertEqual(list(self.dir.glob("progress.reset-*.bak")), [])

    def test_retry_also_covers_bak_replace(self):
        s = self.store()
        self.step(s, "m1-l1-s1")  # no .bak yet
        real = os.replace
        calls = []

        def flaky(src, dst):
            calls.append(Path(dst).name)
            if len(calls) <= 2:
                raise PermissionError(13, "locked")
            return real(src, dst)

        with mock.patch("os.replace", side_effect=flaky), mock.patch("time.sleep"):
            self.step(s, "m1-l1-s2")  # rotates the .bak first: its replace hits the failures
        self.assertEqual(calls[:3], ["progress.json.bak"] * 3)
        self.assertEqual(list(json.loads(self.bak.read_text(encoding="utf-8"))["lessons"]["m1-l1"]["steps"]),
                         ["m1-l1-s1"])
        self.assertEqual(sorted(self.store().snapshot()["lessons"]["m1-l1"]["steps"]), ["m1-l1-s1", "m1-l1-s2"])


class CapstoneProjectTests(ProgressTestBase):
    def test_project_existence_is_checked_through_the_callable(self):
        present = {"projects/My Film"}
        s = ProgressStore(self.file, project_exists=lambda pid: pid in present)
        with self.assertRaisesRegex(ProgressError, "project not found"):
            s.update("set_capstone", {"status": "in_progress", "project": "projects/Other"})
        self.assertFalse(self.file.exists())
        snap = s.update("set_capstone", {"status": "in_progress", "project": "projects/My Film"})
        self.assertEqual(snap["capstone"]["project_state"], "ok")

    def test_missing_project_is_reported_and_progress_kept(self):
        present = {"projects/My Film"}
        s = ProgressStore(self.file, project_exists=lambda pid: pid in present)
        self.step(s)
        s.update("set_capstone", {"status": "in_progress", "project": "projects/My Film"})
        present.clear()  # the learner deleted the project folder
        for snap in (s.snapshot(), ProgressStore(self.file, project_exists=lambda pid: pid in present).snapshot()):
            self.assertEqual(snap["capstone"]["project_state"], "not_found")
            self.assertEqual(snap["capstone"]["project"], "projects/My Film")
            self.assertEqual(snap["capstone"]["status"], "in_progress")
            self.assertIn("m3-l3", snap["lessons"])
            self.assertEqual(snap["notice"], "")

    def test_state_is_not_persisted_and_status_update_keeps_project(self):
        s = ProgressStore(self.file, project_exists=lambda pid: True)
        s.update("set_capstone", {"status": "in_progress", "project": "projects/Film"})
        snap = s.update("set_capstone", {"status": "completed"})
        self.assertEqual(snap["capstone"]["project"], "projects/Film")
        saved = json.loads(self.file.read_text(encoding="utf-8"))
        self.assertEqual(saved["capstone"], {"status": "completed", "project": "projects/Film"})

    def test_exists_callable_errors_do_not_break_the_snapshot(self):
        def boom(pid):
            raise OSError("disk")
        s = ProgressStore(self.file, project_exists=boom)
        self.assertEqual(s.snapshot()["capstone"]["project_state"], "none")
        self.file.write_text(json.dumps({"schema_version": 1, "capstone": {"project": "projects/A"}}),
                             encoding="utf-8")
        self.assertEqual(ProgressStore(self.file, project_exists=boom).snapshot()["capstone"]["project_state"],
                         "unknown")

    def test_bad_stored_project_shape_is_dropped_from_view_not_progress(self):
        for bad in ("../../Windows", "C:\\x", "projects/a/b", 5, ""):
            with self.subTest(bad=bad):
                doc = {"schema_version": 1, "lessons": {"m1-l1": {"status": "completed", "steps": {}}},
                       "capstone": {"status": "in_progress", "project": bad}}
                self.file.write_text(json.dumps(doc), encoding="utf-8")
                snap = ProgressStore(self.file, project_exists=lambda pid: True).snapshot()
                self.assertNotIn("project", snap["capstone"])
                self.assertEqual(snap["capstone"]["project_state"], "invalid")
                self.assertEqual(snap["capstone"]["status"], "in_progress")
                self.assertEqual(snap["lessons"]["m1-l1"]["status"], "completed")
                self.assertEqual(self.corrupt_files(), [])
                self.assertEqual(snap["notice"], "")

    def test_no_callable_means_unknown_state(self):
        s = self.store()
        snap = s.update("set_capstone", {"status": "in_progress", "project": "projects/Film"})
        self.assertEqual(snap["capstone"]["project_state"], "unknown")


class DerivedStatusTests(ProgressTestBase):
    def test_invalid_stored_status_is_recomputed_on_load(self):
        doc = {"schema_version": 1, "lessons": {
            "m1-l1": {"status": "banana", "steps": {"m1-l1-s1": {"passed": True}}},
            "m1-l2": {"status": 5, "steps": {}},
            "m1-l3": {"steps": {}, "status": "completed_with_help"}}}
        self.file.write_text(json.dumps(doc), encoding="utf-8")
        lessons = self.store().snapshot()["lessons"]
        self.assertEqual(lessons["m1-l1"]["status"], "in_progress")
        self.assertEqual(lessons["m1-l2"]["status"], "not_started")
        self.assertEqual(lessons["m1-l3"]["status"], "completed_with_help")

    def test_dropped_m_fields_are_not_created(self):
        s = self.store()
        snap = self.step(s)
        self.assertNotIn("ear", snap)
        for op in ("record_ear",):
            with self.assertRaises(ProgressError):
                s.update(op, {"kind": "interval", "asked": 1, "correct": 1})


class WriteFailureTests(ProgressTestBase):
    def test_failure_writing_temp_leaves_no_temp_and_old_file(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        before = self.file.read_bytes()
        with mock.patch("pathlib.Path.write_text", side_effect=OSError(28, "disk full")):
            with self.assertRaises(ProgressError):
                self.step(s, "m1-l1-s2")
        self.assertEqual(self.file.read_bytes(), before)
        self.assertEqual([p.name for p in self.dir.iterdir()], ["progress.json"])

    def test_failure_on_main_replace_after_bak_leaves_both_valid_and_no_temp(self):
        s = self.store()
        self.step(s, "m1-l1-s1")
        real = os.replace

        def only_bak(src, dst):
            if Path(dst).name == "progress.json":
                raise PermissionError(13, "locked")
            return real(src, dst)

        with mock.patch("os.replace", side_effect=only_bak), mock.patch("time.sleep"):
            with self.assertRaises(ProgressError):
                self.step(s, "m1-l1-s2")
        for f in (self.file, self.bak):
            self.assertIn("m1-l1-s1", json.loads(f.read_text(encoding="utf-8"))["lessons"]["m1-l1"]["steps"])
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), ["progress.json", "progress.json.bak"])

    def test_threads_do_not_lose_updates_or_leave_temp_files(self):
        s = self.store()
        errors = []

        def work(n):
            try:
                for k in range(1, 6):
                    self.step(s, f"m{n}-l1-s{k}")
            except Exception as exc:  # noqa: BLE001
                errors.append(exc)

        threads = [threading.Thread(target=work, args=(n,)) for n in range(1, 7)]
        for th in threads:
            th.start()
        for th in threads:
            th.join()
        self.assertEqual(errors, [])
        lessons = self.store().snapshot()["lessons"]
        for n in range(1, 7):
            self.assertEqual(len(lessons[f"m{n}-l1"]["steps"]), 5)
        self.assertEqual([p.name for p in self.dir.iterdir() if p.name.endswith(".tmp")], [])

    def test_newer_schema_with_corrupt_neighbours_never_quarantined_or_backed_up(self):
        text = json.dumps({"schema_version": 9})
        self.file.write_text(text, encoding="utf-8")
        s = self.store()
        self.assertTrue(s.read_only)
        with self.assertRaises(ReadOnlyError):
            s.update("set_capstone", {"status": "completed"})
        self.assertEqual(self.file.read_text(encoding="utf-8"), text)


class FixRoundTests(ProgressTestBase):
    DEEP = "[" * 200_000

    def test_deeply_nested_main_is_quarantined_with_notice(self):
        self.file.write_text(self.DEEP, encoding="utf-8")
        s = self.store()
        self.assertNotEqual(s.snapshot()["notice"], "")
        self.assertEqual(len(self.corrupt_files()), 1)
        deep_lessons = '{"schema_version": 1, "lessons": ' + "[" * 200_000
        self.file.write_text(deep_lessons, encoding="utf-8")
        self.assertEqual(self.store().snapshot()["lessons"], {})

    def test_deeply_nested_bak_is_ignored(self):
        self.bak.write_text(self.DEEP, encoding="utf-8")
        s = self.store()  # main missing, bak unusable
        self.assertEqual(s.snapshot()["lessons"], {})
        self.step(s)
        self.step(s, "m3-l3-s2")  # rotation over a deep .bak must not crash
        self.file.write_text(self.DEEP, encoding="utf-8")
        self.assertNotEqual(self.store().snapshot()["notice"], "")

    def test_bom_file_is_valid(self):
        s = self.store()
        self.step(s)
        self.file.write_bytes(b"\xef\xbb\xbf" + self.file.read_bytes())
        t = self.store()
        self.assertEqual(t.snapshot()["notice"], "")
        self.assertEqual(self.corrupt_files(), [])
        self.assertIn("m3-l3", t.snapshot()["lessons"])

    def test_newer_bak_with_missing_main_is_kept_and_noticed(self):
        newer = json.dumps({"schema_version": 2})
        self.bak.write_text(newer, encoding="utf-8")
        s = self.store()
        self.assertIn("newer version", s.snapshot()["notice"])
        self.step(s)
        self.step(s, "m3-l3-s2")
        self.assertEqual(self.bak.read_text(encoding="utf-8"), newer)

    def test_short_text_rejects_separators_and_format_chars(self):
        s = self.store()
        for bad in ("a\u2028b", "a\u2029b", "a\u202eb", "a\x85b", "a\u200bb", "a\x7fb"):
            for field in ("genre", "hero"):
                with self.subTest(bad=bad, field=field), self.assertRaises(ProgressError):
                    s.update("set_personalization", {field: bad})

    def test_short_text_allows_zwnj_zwj_and_emoji(self):
        s = self.store()
        for good in ("\u0645\u06cc\u200c\u0631\u0648\u0645", "\U0001F468\u200d\U0001F469\u200d\U0001F467",
                     "caf\u00e9 \u2764\ufe0f"):
            with self.subTest(good=good):
                snap = s.update("set_personalization", {"hero": good})
                self.assertEqual(snap["personalization"]["hero"], good)
        for bad in ("a\u202eb", "a\ufeffb", "a\u2028b", "a\u2060b", "a\u2066b", "a\u200bb"):
            with self.subTest(bad=bad), self.assertRaises(ProgressError):
                s.update("set_personalization", {"hero": bad})

    def test_set_lesson_status_accepts_checkpoint_ids_on_purpose(self):
        snap = self.store().update("set_lesson_status", {"lesson": "m1-cp", "status": "completed"})
        self.assertEqual(snap["lessons"]["m1-cp"]["status"], "completed")


if __name__ == "__main__":
    unittest.main()


class ReviewRoundTwoTests(ProgressTestBase):
    def test_huge_int_score_is_rejected_not_overflow(self):
        s = self.store()
        with self.assertRaises(ProgressError):
            s.update("record_checkpoint", {"id": "m1-cp", "score": 10 ** 400, "passed": True})

    def test_huge_int_stored_best_does_not_crash_load(self):
        self.file.write_text('{"schema_version": 1, "checkpoints": {"m1-cp": {"best": 1' + "0" * 400 + "}}}",
                             encoding="utf-8")
        self.store().snapshot()  # must not raise

    def test_newer_main_written_after_load_is_not_overwritten(self):
        s = self.store()
        self.step(s)
        newer = json.dumps({"schema_version": 2, "x": 1})
        self.file.write_text(newer, encoding="utf-8")
        with self.assertRaises(ReadOnlyError):
            self.step(s, "m3-l3-s2")
        self.assertEqual(self.file.read_text(encoding="utf-8"), newer)

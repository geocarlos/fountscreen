"""The case table shared with the JS mock (tests/js/bridge-mock-rules.test.js), run against the real bridge."""
import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fountscreen.api import Api, Dialogs
from fountscreen.progress import ProgressStore
from fountscreen.settings import Settings
from fountscreen.workspace import Workspace

CASES = json.loads((Path(__file__).parent / "js" / "fixtures" / "bridge-cases.json").read_text(encoding="utf-8"))
REF = re.compile(r"\$(\d+)\.(\w+)")


def fill(value, results):
    if isinstance(value, str):
        m = REF.fullmatch(value)
        return results[int(m[1])][m[2]] if m else value
    if isinstance(value, list):
        return [fill(v, results) for v in value]
    if not isinstance(value, dict):
        return value
    if "$repeat" in value:
        return value["$repeat"][0] * value["$repeat"][1]
    return {k: fill(v, results) for k, v in value.items()}


class BridgeCaseTests(unittest.TestCase):
    def subset(self, actual, expected, where):
        if isinstance(expected, list):
            self.assertEqual(len(actual), len(expected), f"{where}: {actual}")
            for a, e in zip(actual, expected):
                self.subset(a, e, where)
        elif isinstance(expected, dict):
            for k, v in expected.items():
                self.assertIn(k, actual, where)
                self.subset(actual[k], v, f"{where}.{k}")
        else:  # JSON has one number type, but true is not 1
            self.assertEqual((actual, isinstance(actual, bool)), (expected, isinstance(expected, bool)), where)

    def build(self, base: Path, scenario: dict) -> Api:
        settings = Settings()
        settings.save = mock.Mock(side_effect=lambda: not settings.read_only)  # never touch the real config dir
        progress_file = base / "progress.json"
        if scenario.get("readonly"):
            settings.read_only = True
            progress_file.write_text('{"schema_version": 2}', encoding="utf-8")
        for folder in ("ws", "chosen", "out"):
            (base / folder).mkdir()
        (base / "imported.fountain").write_text("Title: Imported\n", encoding="utf-8")
        cancel = scenario.get("cancel")
        dialogs = Dialogs(
            open_file=lambda: None if cancel else str(base / "imported.fountain"),
            save_file=lambda name: None if cancel else str(base / "out" / name),
            choose_folder=lambda: None if cancel else str(base / "chosen"))
        workspace = Workspace(base / "ws")
        workspace.ensure()
        api = Api(settings, ProgressStore(progress_file), workspace, dialogs, reveal=lambda path: None,
                  local_dir=base / "local", content_root=base / "content")
        self.addCleanup(api._close)
        return api

    def test_cases(self):
        for scenario in CASES:
            with self.subTest(scenario["name"]), tempfile.TemporaryDirectory() as tmp:
                api = self.build(Path(tmp).resolve(), scenario)
                results = []
                for i, step in enumerate(scenario["steps"]):
                    # Through JSON both ways, like the transport.
                    args = json.loads(json.dumps(fill(step["args"], results)))
                    try:
                        result = getattr(api, step["call"])(*args)
                    except TypeError:  # arity: pywebview rejects the promise; the mock answers like _safe
                        result = {"ok": False, "error": "The request was not valid."}
                    results.append(result)
                    where = f"step {i} {step['call']} {result}"
                    self.subset(result, fill(step["expect"], results), where)
                    if "keys" in step:
                        self.assertEqual(sorted(result), step["keys"], where)
                api._close()


if __name__ == "__main__":
    unittest.main()

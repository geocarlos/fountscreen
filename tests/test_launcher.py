import runpy
import unittest
from pathlib import Path
from unittest import mock

import fountscreen

LAUNCHER = Path(__file__).resolve().parents[1] / "installer" / "launcher.py"


class LauncherTest(unittest.TestCase):
    def test_run_as_script_exits_with_the_code_of_main(self) -> None:
        with mock.patch.object(fountscreen, "main", return_value=3) as main:
            with self.assertRaises(SystemExit) as caught:
                runpy.run_path(str(LAUNCHER), run_name="__main__")
        self.assertEqual(caught.exception.code, 3)
        main.assert_called_once_with()

    def test_import_alone_starts_nothing(self) -> None:
        with mock.patch.object(fountscreen, "main") as main:
            runpy.run_path(str(LAUNCHER), run_name="launcher")
        main.assert_not_called()


if __name__ == "__main__":
    unittest.main()

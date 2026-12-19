import unittest

import fountscreen


class SmokeTest(unittest.TestCase):
    def test_version_exists(self) -> None:
        self.assertTrue(hasattr(fountscreen, "__version__"))
        self.assertIsInstance(fountscreen.__version__, str)
        self.assertTrue(fountscreen.__version__)


if __name__ == "__main__":
    unittest.main()

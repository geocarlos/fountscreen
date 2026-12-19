import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fountscreen import paths


class PathsTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.tmp = Path(self._tmp.name)

    def env(self, **kw):
        p = mock.patch.dict(os.environ, kw)
        p.start()
        self.addCleanup(p.stop)

    def test_config_and_local_dirs_use_env(self):
        self.env(APPDATA=str(self.tmp / "roam"), LOCALAPPDATA=str(self.tmp / "local"))
        self.assertEqual(paths.config_dir(), self.tmp / "roam" / "FountScreen")
        self.assertEqual(paths.local_dir(), self.tmp / "local" / "FountScreen")
        self.assertTrue(paths.config_dir().is_dir())

    def test_preview_profile_uses_separate_folders(self):
        self.env(APPDATA=str(self.tmp / "roam"), LOCALAPPDATA=str(self.tmp / "local"))
        lookup = lambda: self.tmp / "docs"
        normal = (paths.config_dir(), paths.local_dir(), paths.workspace_default(lookup))
        self.addCleanup(paths.set_preview, False)
        paths.set_preview(True)
        self.assertTrue(paths.is_preview())
        preview = (paths.config_dir(), paths.local_dir(), paths.workspace_default(lookup))
        for n, p in zip(normal, preview):
            self.assertNotEqual(n, p)
            self.assertIn("preview", p.name.lower())
        paths.set_preview(False)
        self.assertEqual((paths.config_dir(), paths.local_dir(), paths.workspace_default(lookup)), normal)

    def test_assets_dir_in_source_tree(self):
        self.assertTrue((paths.assets_dir() / "strings" / "en.json").is_file())

    def test_assets_dir_frozen_uses_meipass(self):
        with mock.patch.object(paths.sys, "frozen", True, create=True), \
                mock.patch.object(paths.sys, "_MEIPASS", str(self.tmp), create=True):
            self.assertEqual(paths.assets_dir(), self.tmp / "fountscreen" / "assets")

    def test_known_folder_is_used(self):
        docs = self.tmp / "OneDrive" / "Documents"
        self.assertEqual(paths.documents_dir(lambda: docs), docs)
        self.assertEqual(paths.workspace_default(lambda: docs), docs / "FountScreen")

    def test_known_folder_fallback(self):
        expected = Path.home() / "Documents"
        self.assertEqual(paths.documents_dir(lambda: None), expected)
        self.assertEqual(paths.workspace_default(lambda: None), expected / "FountScreen")

        def boom():
            raise OSError("no shell")

        self.assertEqual(paths.documents_dir(boom), expected)

    def test_real_lookup_does_not_crash(self):
        found = paths._windows_documents_folder()
        self.assertTrue(found is None or isinstance(found, Path))

    def test_is_fountain(self):
        self.assertEqual(paths.FOUNTAIN_EXTENSIONS, {".fountain", ".txt"})
        self.assertTrue(paths.is_fountain(Path("a.fountain")))
        self.assertTrue(paths.is_fountain(Path("A.FOUNTAIN")))
        self.assertTrue(paths.is_fountain(Path("a.txt")))
        self.assertFalse(paths.is_fountain(Path("a.pdf")))
        self.assertFalse(paths.is_fountain(Path("fountain")))

    def test_preview_workspace_name(self):
        lookup = lambda: self.tmp / "docs"
        self.addCleanup(paths.set_preview, False)
        self.assertEqual(paths.workspace_default(lookup), self.tmp / "docs" / "FountScreen")
        paths.set_preview(True)
        self.assertEqual(paths.workspace_default(lookup), self.tmp / "docs" / "FountScreen Preview")

    def test_is_local_path_rejects_urls_and_network_shares(self):
        for bad in ("https://example.com/x", "file://host/share", "\\\\server\\share", "//server/share"):
            with self.subTest(bad=bad):
                self.assertFalse(paths.is_local_path(bad))
        self.assertTrue(paths.is_local_path("C:\\Users\\me\\Scripts"))


if __name__ == "__main__":
    unittest.main()

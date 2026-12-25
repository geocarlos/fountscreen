"""Window lifecycle without a GUI: ``appcore`` directly, ``app`` against a fake ``webview`` module."""

import contextlib
import importlib
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest import mock

import fountscreen
from fountscreen import appcore, paths
from fountscreen.appcore import (ERROR_ALREADY_EXISTS, Debouncer, SingleInstance, background_color,
                                 block_new_window, close_decision, is_app_url, make_navigation_guard,
                                 parse_args, record_resize)
from fountscreen.progress import ProgressStore
from fountscreen.settings import Settings

SRC = Path(appcore.__file__).resolve().parent
ORIGIN = "http://127.0.0.1:5000"


class FakeTimer:
    instances: list = []

    def __init__(self, delay, fn):
        self.delay, self.fn, self.cancelled, self.started, self.daemon = delay, fn, False, False, False
        FakeTimer.instances.append(self)

    def start(self):
        self.started = True

    def cancel(self):
        self.cancelled = True

    def fire(self):
        if not self.cancelled:
            self.fn()


class ParseArgsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.course = Path(self.tmp.name) / "course"
        self.course.mkdir()
        (self.course / "manifest.json").write_text("{}", encoding="utf-8")

    def refused(self, argv, fragment):
        err = io.StringIO()
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit) as caught:
            parse_args(argv)
        self.assertEqual(caught.exception.code, 2)
        self.assertIn(fragment, err.getvalue())

    def test_defaults(self):
        a = parse_args([])
        self.assertEqual((a.debug, a.reset_progress, a.preview, a.content_dir), (False, False, False, None))

    def test_flags(self):
        a = parse_args(["--debug", "--reset-progress", "--preview"])
        self.assertTrue(a.debug and a.reset_progress and a.preview)

    def test_content_dir_with_preview(self):
        a = parse_args(["--preview", "--content-dir", str(self.course)])
        self.assertEqual(a.content_dir, self.course.resolve())

    def test_content_dir_needs_preview(self):
        self.refused(["--content-dir", str(self.course)], "--preview")

    def test_content_dir_needs_a_manifest(self):
        for folder in (self.tmp.name, str(self.course / "missing"), "", str(self.course / "manifest.json")):
            with self.subTest(folder=folder):
                self.refused(["--preview", "--content-dir", folder], "manifest.json")

    def test_no_file_argument_unknown_or_abbreviated_flag(self):
        for argv in (["a.fountain"], ["--nope"], ["--reset"]):
            with self.subTest(argv=argv):
                self.refused(argv, "error")


class DebouncerTests(unittest.TestCase):
    def setUp(self):
        FakeTimer.instances = []
        self.calls = 0

    def _fn(self):
        self.calls += 1

    def test_only_last_call_fires(self):
        d = Debouncer(1.0, self._fn, FakeTimer)
        d.call()
        d.call()
        d.call()
        self.assertEqual([t.cancelled for t in FakeTimer.instances], [True, True, False])
        self.assertTrue(all(t.started and t.daemon and t.delay == 1.0 for t in FakeTimer.instances))
        for t in FakeTimer.instances:
            t.fire()
        self.assertEqual(self.calls, 1)

    def test_cancel(self):
        d = Debouncer(1.0, self._fn, FakeTimer)
        d.cancel()  # nothing pending
        d.call()
        d.cancel()
        FakeTimer.instances[0].fire()
        self.assertEqual(self.calls, 0)


class SingleInstanceTests(unittest.TestCase):
    def _make(self, handle, error):
        closed = []
        return SingleInstance("N", lambda name: handle, lambda: error, closed.append), closed

    def test_first_instance_holds_mutex_and_releases_once(self):
        guard, closed = self._make(42, 0)
        self.assertTrue(guard.acquire())
        self.assertEqual(closed, [])
        guard.release()
        guard.release()
        self.assertEqual(closed, [42])

    def test_second_instance_detected_and_handle_closed(self):
        guard, closed = self._make(42, ERROR_ALREADY_EXISTS)
        self.assertFalse(guard.acquire())
        self.assertEqual(closed, [42])

    def test_creation_failure_does_not_block_startup(self):
        guard, closed = self._make(None, 5)
        self.assertTrue(guard.acquire())
        self.assertEqual(closed, [])

    def test_mutex_names(self):
        self.assertEqual(appcore.mutex_name(False), "Local\\FountScreen.SingleInstance")
        self.assertTrue(appcore.mutex_name(True).startswith("Local\\FountScreen.Preview."))

    @unittest.skipUnless(sys.platform == "win32", "Windows named mutex")
    def test_windows_mutex_excludes_a_second_holder(self):
        name = f"Local\\FountScreen.Test.{os.getpid()}"
        first, second = appcore.windows_single_instance(name), appcore.windows_single_instance(name)
        self.assertTrue(first.acquire())
        self.assertFalse(second.acquire())
        first.release()
        self.assertTrue(second.acquire())
        second.release()


class NavigationTests(unittest.TestCase):
    def test_app_origin_and_about_blank_allowed(self):
        for url in (ORIGIN + "/tok/", ORIGIN + "/tok/#/lesson/m1-l1", ORIGIN + "/tok/app.js?x=1",
                    "about:blank"):
            self.assertTrue(is_app_url(url, ORIGIN), url)

    def test_everything_else_refused(self):
        for url in ("https://example.com/", "http://127.0.0.1:5001/tok/", "http://localhost:5000/tok/",
                    "https://127.0.0.1:5000/tok/", "file:///C:/Windows/win.ini", "about:config",
                    "about:blank#x", "data:text/html,hi", "javascript:alert(1)",
                    "http://127.0.0.1:5000@evil.com/", "http://user:pw@127.0.0.1:5000/",
                    "http://127.0.0.1:5000.evil.com/", "http://127.0.0.1/", "", "http://[::1", None, 5):
            self.assertFalse(is_app_url(url, ORIGIN), repr(url))

    def test_guard_sets_cancel(self):
        guard = make_navigation_guard(ORIGIN)
        ok = SimpleNamespace(Uri=ORIGIN + "/tok/", Cancel=False)
        bad = SimpleNamespace(Uri="https://example.com/", Cancel=False)
        guard(None, ok)
        guard(None, bad)
        self.assertFalse(ok.Cancel)
        self.assertTrue(bad.Cancel)

    def test_guard_cancels_when_uri_unreadable(self):
        class Broken:
            Cancel = False

            @property
            def Uri(self):
                raise RuntimeError("boom")

        args = Broken()
        make_navigation_guard(ORIGIN)(None, args)
        self.assertTrue(args.Cancel)

    def test_new_windows_are_swallowed(self):
        handled = []
        block_new_window(None, SimpleNamespace(set_Handled=handled.append))
        self.assertEqual(handled, [True])


class WindowHelperTests(unittest.TestCase):
    def test_background_color(self):
        self.assertEqual(background_color("dark", False), appcore.DARK_BACKGROUND)
        self.assertEqual(background_color("light", True), appcore.LIGHT_BACKGROUND)
        self.assertEqual(background_color("auto", True), appcore.DARK_BACKGROUND)
        self.assertEqual(background_color("auto", False), appcore.LIGHT_BACKGROUND)

    def test_close_decision(self):
        def never():
            raise AssertionError("must not ask when clean")

        def broken():
            raise RuntimeError("boom")

        self.assertIsNone(close_decision(lambda: False, never))
        self.assertIsNone(close_decision(lambda: True, lambda: True))
        self.assertIs(close_decision(lambda: True, lambda: False), False)
        self.assertIs(close_decision(lambda: True, broken), False)
        self.assertIs(close_decision(broken, lambda: True), False)

    def test_record_resize_keeps_the_normal_size(self):
        s = Settings()
        self.assertTrue(record_resize(s, appcore.WINDOW_NORMAL, 900, 700))
        self.assertTrue(record_resize(s, appcore.WINDOW_MAXIMIZED, 1920, 1040))
        self.assertEqual(s.window, {"width": 900, "height": 700, "maximized": True})
        self.assertFalse(record_resize(s, appcore.WINDOW_MINIMIZED, 160, 28))
        self.assertTrue(s.window["maximized"])
        self.assertTrue(record_resize(s, appcore.WINDOW_NORMAL, 901, 701))
        self.assertEqual(s.window, {"width": 901, "height": 701, "maximized": False})


# ----- app.py against a fake webview --------------------------------------------------------------

class Hook:
    def __init__(self):
        self.handlers = []

    def __iadd__(self, handler):
        self.handlers.append(handler)
        return self

    def fire(self, *args):
        return [h(*args) for h in self.handlers]


class FakeWindow:
    def __init__(self, title, **options):
        self.title, self.options, self.destroyed, self.dialogs = title, options, False, []
        self.events = SimpleNamespace(before_show=Hook(), shown=Hook(), closing=Hook(), resized=Hook())
        self.native = SimpleNamespace(
            WindowState=0, webview=SimpleNamespace(NavigationStarting=Hook(),
                                                   CoreWebView2InitializationCompleted=Hook()),
            browser=SimpleNamespace(on_new_window_request=None),
            Handle=SimpleNamespace(ToInt64=lambda: 7))

    def destroy(self):
        self.destroyed = True

    def create_file_dialog(self, kind, **options):
        self.dialogs.append((kind, options))
        return ("C:\\x\\chosen",)


def fake_webview():
    module = ModuleType("webview")
    module.settings = {}
    module.screens = [SimpleNamespace(width=1920, height=1080)]
    module.FileDialog = SimpleNamespace(OPEN="open", SAVE="save", FOLDER="folder")
    module.windows = []
    module.during_start = lambda window: None
    module.started = []

    def create_window(title, **options):
        module.windows.append(FakeWindow(title, **options))
        return module.windows[-1]

    def start(**options):
        module.started.append(options)
        window = module.windows[-1]
        window.events.before_show.fire()
        window.events.shown.fire()
        module.during_start(window)

    module.create_window, module.start = create_window, start
    return module


class AppTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        env = mock.patch.dict(os.environ, {"APPDATA": str(self.tmp / "roaming"),
                                           "LOCALAPPDATA": str(self.tmp / "local")})
        env.start()
        self.addCleanup(env.stop)
        documents = mock.patch.object(paths.Path, "home", return_value=self.tmp)
        documents.start()
        self.addCleanup(documents.stop)
        lookup = mock.patch.object(paths.workspace_default, "__defaults__", (lambda: self.tmp / "Documents",))
        lookup.start()
        self.addCleanup(lookup.stop)
        self.addCleanup(paths.set_preview, False)

        self.webview = fake_webview()
        modules = mock.patch.dict(sys.modules, {"webview": self.webview})
        modules.start()  # also forgets fountscreen.app again when stopped
        self.addCleanup(modules.stop)
        self.addCleanup(vars(fountscreen).pop, "app", None)
        sys.modules.pop("fountscreen.app", None)
        self.app = importlib.import_module("fountscreen.app")

        self.mutexes, self.released, self.boxes, self.servers = [], [], [], []
        self.answer = 0
        self.first = True

        def single_instance(name):
            self.mutexes.append(name)
            return SimpleNamespace(acquire=lambda: self.first, release=lambda: self.released.append(name))

        def server(content_root):
            self.servers.append(RealServer(content_root))
            self.addCleanup(self.servers[-1].stop)
            return self.servers[-1]

        def message_box(hwnd, text, title, flags):
            self.boxes.append((text, flags))
            return self.answer

        RealServer = self.app.AppServer
        for name, value in (("windows_single_instance", single_instance), ("AppServer", server),
                            ("_message_box", message_box), ("system_prefers_dark", lambda: False),
                            ("_destroy_later", lambda window: window.destroy())):
            patcher = mock.patch.object(self.app, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def run_app(self, *argv, during=None):
        if during:
            self.webview.during_start = during
        with contextlib.redirect_stderr(io.StringIO()) as err:
            code = self.app.run_app(list(argv))
        self.stderr = err.getvalue()
        return code

    def assert_failure_box(self, start):
        self.assertEqual(len(self.boxes), 1, self.boxes)
        text, flags = self.boxes[0]
        self.assertTrue(text.startswith(start), text)
        self.assertEqual(flags & 0x4, 0, "an OK box, not a question")
        self.assertIn(text, self.stderr)
        self.assertNotIn("Traceback", text)

    def assert_cleaned_up(self):
        self.assertEqual(self.released, self.mutexes)
        for server in self.servers:
            self.assertFalse(server.thread.is_alive())
            self.assertEqual(server.httpd.socket.fileno(), -1)

    def test_window_options_guard_and_shutdown(self):
        seen = {}

        def during(window):
            api = window.options["js_api"]
            seen["state"] = api.get_state()
            seen["alive"] = self.servers[0].thread.is_alive()
            args = SimpleNamespace(Uri="https://example.com/", Cancel=False)
            window.native.webview.NavigationStarting.fire(None, args)
            seen["cancelled"] = args.Cancel
            seen["new_window"] = window.native.browser.on_new_window_request

        self.assertEqual(self.run_app(during=during), 0)
        window = self.webview.windows[0]
        self.assertIs(window.options["text_select"], True)
        self.assertEqual(window.title, "FountScreen")
        self.assertEqual(window.options["url"], self.servers[0].page_url())
        self.assertFalse(self.webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"])
        self.assertEqual(self.webview.started[0]["storage_path"],
                         str(self.tmp / "local" / "FountScreen" / "webview"))
        self.assertTrue(seen["alive"] and seen["cancelled"])
        self.assertIs(seen["new_window"], block_new_window)
        self.assertFalse(seen["state"]["preview"])
        self.assertTrue((self.tmp / "Documents" / "FountScreen" / "scripts").is_dir())
        self.assertEqual(self.mutexes, [appcore.MUTEX_NAME])
        self.assert_cleaned_up()

    def test_preview_uses_its_own_mutex_data_and_workspace(self):
        self.assertEqual(self.run_app("--preview", during=lambda w: w.options["js_api"].progress_update(
            "set_personalization", {"genre": "comedy"})), 0)
        self.assertEqual(self.mutexes, [appcore.PREVIEW_MUTEX_NAME])
        self.assertEqual(self.webview.windows[0].title, "FountScreen (preview)")
        for kind in ("roaming", "local"):
            self.assertEqual([p.name for p in (self.tmp / kind).iterdir()], ["FountScreen-preview"])
        self.assertTrue((self.tmp / "roaming" / "FountScreen-preview" / "progress.json").is_file())
        self.assertEqual([p.name for p in (self.tmp / "Documents").iterdir()], ["FountScreen Preview"])

    def test_missing_course_still_opens_and_content_dir_is_used(self):
        hashes = []

        def during(window):
            hashes.append(window.options["js_api"].get_state()["content_hash"])

        with mock.patch.object(self.app, "assets_dir", return_value=self.tmp / "no-assets"):
            self.assertEqual(self.run_app(during=during), 0)
        self.assertIn("npm run content:build", self.stderr)
        course = self.tmp / "course"
        course.mkdir()
        (course / "manifest.json").write_text("{}", encoding="utf-8")
        self.assertEqual(self.run_app("--preview", "--content-dir", str(course), during=during), 0)
        self.assertNotIn("content:build", self.stderr)
        self.assertEqual(self.servers[-1].content_root, course.resolve())
        self.assertIsNotNone(hashes[-1])

    def test_second_instance_exits_without_touching_anything(self):
        self.first = False
        self.assertEqual(self.run_app("--reset-progress"), 0)
        self.assertEqual((self.webview.windows, self.servers, self.released), ([], [], []))
        self.assertIn("already running", self.boxes[0][0])
        self.assertFalse((self.tmp / "roaming").exists())

    def test_close_asks_the_bridge_about_unsaved_work(self):
        results = []

        def during(window):
            api = window.options["js_api"]
            results.extend(window.events.closing.fire())  # clean: no question
            api.set_unsaved(True)
            results.extend(window.events.closing.fire())  # no answer
            self.answer = 7
            results.extend(window.events.closing.fire())  # No
            self.answer = 6
            results.extend(window.events.closing.fire())  # Yes
            self.assertTrue(self.servers[0].thread.is_alive())  # closing itself tears nothing down

        self.run_app(during=during)
        self.assertEqual(results, [None, False, False, None])
        self.assertEqual(len(self.boxes), 3)
        self.assertTrue(all(flags & 0x100 for _, flags in self.boxes), "No must be the default button")

    def test_resize_is_saved_on_shutdown(self):
        def during(window):
            window.events.resized.fire(1000, 700)
            window.native.WindowState = 2
            window.events.resized.fire(1920, 1040)

        self.run_app(during=during)
        with mock.patch.object(paths, "_preview", False):
            self.assertEqual(Settings.load().window, {"width": 1000, "height": 700, "maximized": True})

    def test_dialog_filters(self):
        def during(window):
            app = window.events.closing.handlers[0].__self__
            self.assertEqual(app._open_dialog(), "C:\\x\\chosen")
            self.assertEqual(app._save_dialog("a.fountain"), "C:\\x\\chosen")  # no extension added here
            app._save_dialog("a.pdf")
            app._folder_dialog()
            self.assertEqual([(k, o.get("file_types")) for k, o in window.dialogs],
                             [("open", self.app.FOUNTAIN_FILTER), ("save", self.app.FOUNTAIN_FILTER),
                              ("save", self.app.PDF_FILTER), ("folder", None)])

        self.run_app(during=during)

    def test_no_guard_no_window(self):
        real = self.webview.create_window

        def create_window(title, **options):
            window = real(title, **options)
            del window.native.browser.on_new_window_request
            return window

        self.webview.create_window = create_window
        self.assertEqual(self.run_app(), 1)
        self.assertTrue(self.webview.windows[0].destroyed)
        self.assert_cleaned_up()
        self.assert_failure_box(self.app.NO_WEBVIEW2)
        self.assertIn("Install the Microsoft Edge WebView2 Runtime", self.boxes[0][0])

    def test_failed_start_releases_server_and_mutex(self):
        def boom(**options):
            raise RuntimeError("INT. SECRET SCRIPT - DAY")

        self.webview.start = boom
        self.assertEqual(self.run_app(), 1)
        self.assertEqual(len(self.servers), 1)
        self.assert_cleaned_up()
        self.assert_failure_box(self.app.CRASHED)
        log = self.tmp / "local" / "FountScreen" / "logs" / "startup.log"
        self.assertIn(str(log), self.boxes[0][0])
        for text in (log.read_text(encoding="utf-8"), self.stderr):
            self.assertIn("RuntimeError", text)
            self.assertIn("in boom", text)
            self.assertNotIn("SECRET", text)

    def test_crash_before_the_window_releases_the_mutex(self):
        with mock.patch.object(self.app, "ProgressStore", side_effect=RuntimeError("x")):
            self.assertEqual(self.run_app(), 1)
        self.assertEqual(len(self.released), 1)
        self.assert_cleaned_up()
        self.assert_failure_box(self.app.CRASHED)

    def test_crash_box_claims_no_log_when_none_was_written(self):
        with mock.patch.object(self.app, "ProgressStore", side_effect=RuntimeError("x")), \
                mock.patch.object(self.app, "append_log", return_value=None):
            self.assertEqual(self.run_app(), 1)
        self.assertEqual(self.boxes[0][0], self.app.CRASHED)

    def test_server_bind_failure(self):
        with mock.patch.object(self.app, "AppServer", side_effect=OSError(10013, "access denied")):
            self.assertEqual(self.run_app(), 1)
        self.assertEqual(self.webview.windows, [])
        self.assertEqual(len(self.released), 1)
        self.assert_cleaned_up()
        self.assert_failure_box(self.app.SERVER_FAILED)
        self.assertIn("errno 10013", self.stderr)

    def test_the_box_comes_after_everything_is_released(self):
        seen = []

        def message_box(hwnd, text, title, flags):
            seen.append((hwnd, list(self.released), self.servers[0].thread.is_alive()))
            return 1

        self.webview.start = mock.Mock(side_effect=RuntimeError("x"))
        with mock.patch.object(self.app, "_message_box", message_box):
            self.run_app()
        self.assertEqual(seen, [(0, [appcore.MUTEX_NAME], False)])

    def test_webview2_initialisation_failure_closes_with_a_message(self):
        results = []
        error = SimpleNamespace(GetType=lambda: SimpleNamespace(Name="COMException"), HResult=-2147024891)

        def during(window):
            window.options["js_api"].set_unsaved(True)  # even then nothing may be asked
            hook = window.native.webview.CoreWebView2InitializationCompleted
            hook.fire(None, SimpleNamespace(IsSuccess=False, InitializationException=error))
            results.extend(window.events.closing.fire())

        self.assertEqual(self.run_app(during=during), 1)
        self.assertTrue(self.webview.windows[0].destroyed)
        self.assertEqual(results, [None])
        self.assert_failure_box(self.app.WEBVIEW_FAILED)
        self.assertIn("COMException", self.stderr)
        self.assert_cleaned_up()

    def test_closing_while_webview2_is_starting_is_not_a_failure(self):
        def during(window):
            window.events.closing.fire()
            hook = window.native.webview.CoreWebView2InitializationCompleted
            hook.fire(None, SimpleNamespace(IsSuccess=False))  # aborted by the close

        self.assertEqual(self.run_app(during=during), 0)
        self.assertEqual(self.boxes, [])

    def test_a_refused_close_does_not_hide_a_later_initialisation_failure(self):
        def during(window):
            window.options["js_api"].set_unsaved(True)
            window.events.closing.fire()  # no answer: the window stays
            hook = window.native.webview.CoreWebView2InitializationCompleted
            hook.fire(None, SimpleNamespace(IsSuccess=False))

        self.assertEqual(self.run_app(during=during), 1)
        self.assertEqual(self.boxes[-1][0], self.app.WEBVIEW_FAILED)

    def test_webview2_initialisation_success_changes_nothing(self):
        def during(window):
            hook = window.native.webview.CoreWebView2InitializationCompleted
            hook.fire(None, SimpleNamespace(IsSuccess=True))

        self.assertEqual(self.run_app(during=during), 0)
        self.assertFalse(self.webview.windows[0].destroyed)
        self.assertEqual(self.boxes, [])

    def test_a_close_request_during_the_prompt_is_refused_without_a_second_prompt(self):
        for answer, outer in ((7, False), (6, None)):
            with self.subTest(answer=answer):
                prompts, inner, results = [], [], []

                def during(window):
                    api = window.options["js_api"]

                    def message_box(hwnd, text, title, flags):
                        prompts.append(text)
                        if len(prompts) == 1:  # a second request while the first prompt is up
                            inner.extend(window.events.closing.fire())
                            api.set_unsaved(False)  # a late save must not let a third one through
                            inner.extend(window.events.closing.fire())
                            api.set_unsaved(True)
                        return answer

                    with mock.patch.object(self.app, "_message_box", message_box):
                        api.set_unsaved(True)
                        results.extend(window.events.closing.fire())
                        results.extend(window.events.closing.fire())  # the guard does not stick

                self.run_app(during=during)
                self.assertEqual(inner, [False, False])
                self.assertEqual(results, [outer, outer])
                self.assertEqual(len(prompts), 2)

    def _seed_progress(self):
        folder = self.tmp / "roaming" / "FountScreen"
        folder.mkdir(parents=True)
        store = ProgressStore(folder / "progress.json")
        store.update("set_personalization", {"genre": "comedy"})
        store.update("set_personalization", {"hero": "Sam"})  # now there is a .bak with the genre
        return folder

    def _copies(self, folder):
        return [json.loads(p.read_text(encoding="utf-8"))["personalization"]
                for p in folder.glob("progress.reset-*.bak")]

    def test_reset_progress_reports_the_copy_it_made(self):
        folder = self._seed_progress()
        self.assertEqual(self.run_app("--reset-progress"), 0)
        self.assertEqual(self._copies(folder), [{"genre": "comedy", "hero": "Sam"}])
        name = next(folder.glob("progress.reset-*.bak")).name
        self.assertIn(f"kept as {name}.", self.stderr)

    def test_reset_progress_with_a_damaged_file_keeps_the_recovered_data(self):
        folder = self._seed_progress()
        (folder / "progress.json").write_text("{broken", encoding="utf-8")
        seen = {}
        self.assertEqual(self.run_app(
            "--reset-progress",
            during=lambda w: seen.update(w.options["js_api"].get_state()["progress"])), 0)
        self.assertEqual(self._copies(folder), [{"genre": "comedy"}])
        self.assertIn("last backup was restored", self.stderr)
        self.assertIn("A safety copy of the saved file was kept as progress.reset-", self.stderr)
        self.assertEqual((seen["personalization"], seen["notice"]), ({}, ""))

    def test_reset_progress_with_nothing_to_copy_says_so(self):
        self.assertEqual(self.run_app("--reset-progress"), 0)
        self.assertIn("Progress was reset. There was no saved progress file to copy.", self.stderr)
        self.assertNotIn("kept as", self.stderr)

    def test_reset_progress_with_a_damaged_file_and_no_backup(self):
        folder = self.tmp / "roaming" / "FountScreen"
        folder.mkdir(parents=True)
        (folder / "progress.json").write_text("{broken", encoding="utf-8")
        self.assertEqual(self.run_app("--reset-progress"), 0)
        self.assertEqual(len(list(folder.glob("progress.corrupt-*.json"))), 1)
        self.assertIn("no usable backup", self.stderr)
        self.assertIn("There was no saved progress file to copy.", self.stderr)

    def test_reset_progress_that_fails_claims_no_reset(self):
        self._seed_progress()
        with mock.patch("shutil.copyfile", side_effect=OSError(28, "disk full")):
            self.assertEqual(self.run_app("--reset-progress"), 0)
        self.assertEqual(self.stderr.count("Progress was not reset"), 1)
        self.assertNotIn("Progress was reset.", self.stderr)


class DestroyLaterTests(unittest.TestCase):
    def test_destroy_runs_on_another_thread(self):
        with mock.patch.dict(sys.modules, {"webview": fake_webview()}):
            self.addCleanup(vars(fountscreen).pop, "app", None)
            sys.modules.pop("fountscreen.app", None)
            app = importlib.import_module("fountscreen.app")
            done, threads = threading.Event(), []

            def destroy():
                threads.append(threading.current_thread())
                done.set()

            app._destroy_later(SimpleNamespace(destroy=destroy))
            self.assertTrue(done.wait(5))
        self.assertIsNot(threads[0], threading.current_thread())


class SourceTests(unittest.TestCase):
    def test_webview_only_imported_by_app_and_load_css_never_called(self):
        pattern = re.compile(r"^\s*(import webview|from webview)", re.M)
        for path in SRC.glob("*.py"):
            source = path.read_text(encoding="utf-8")
            self.assertEqual(bool(pattern.search(source)), path.name == "app.py", path.name)
            self.assertNotIn("load_css(", source, path.name)

    def test_importing_package_and_core_does_not_load_webview(self):
        code = ("import sys, fountscreen, fountscreen.appcore, fountscreen.api; "
                "sys.exit(1 if 'webview' in sys.modules or 'fountscreen.app' in sys.modules else 0)")
        self.assertEqual(subprocess.run([sys.executable, "-c", code]).returncode, 0)


if __name__ == "__main__":
    unittest.main()

"""FountScreen: a tutorial app for screenwriting basics with Fountain."""

from importlib.metadata import PackageNotFoundError, version

try:
    __version__ = version("fountscreen")
except PackageNotFoundError:  # running from a source tree without installation
    __version__ = "0.0.0+unknown"


def main(argv: "list[str] | None" = None) -> int:
    """Entry point. ``.app`` (and with it pywebview) is imported lazily, only when the window starts."""
    from .app import run_app

    return run_app(argv)

"""Local atomic files and process locks; no platform requests."""
import json
import os
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path


_REPLACE_RETRY_SECONDS = 2.0


def _replace_when_available(source, target):
    """Windows readers can briefly deny replacement of an otherwise writable file.

    Retry only this already-written temporary file, never the operation that
    produced its contents (which may have made a platform request).
    """
    deadline = time.monotonic() + _REPLACE_RETRY_SECONDS
    delay = 0.01
    while True:
        try:
            os.replace(source, target)
            return
        except OSError as exc:
            remaining = deadline - time.monotonic()
            if (os.name != 'nt' or getattr(exc, 'winerror', None) not in {5, 32, 33}
                    or remaining <= 0):
                raise
            time.sleep(min(delay, remaining))
            delay = min(delay * 2, 0.1)


def atomic_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix='.' + path.name, dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            stream.write(text); stream.flush(); os.fsync(stream.fileno())
        _replace_when_available(name, path)
    finally:
        if os.path.exists(name): os.unlink(name)


def atomic_json(path: Path, value) -> None:
    atomic_text(path, json.dumps(value, ensure_ascii=False, indent=2))


@contextmanager
def process_lock(path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    stream = path.open('a+b')
    if path.stat().st_size == 0: stream.write(b'0'); stream.flush()
    stream.seek(0)
    locked = False
    try:
        if os.name == 'nt':
            import msvcrt
            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        locked = True
        yield
    finally:
        if locked:
            stream.seek(0)
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream.fileno(), fcntl.LOCK_UN)
        stream.close()

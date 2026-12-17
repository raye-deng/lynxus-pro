"""Start the packaged backend after denying the process probe blocked by App Sandbox."""

import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

node, entry = sys.argv[1:]
sandbox = [
    "/usr/bin/sandbox-exec",
    "-p",
    '(version 1) (allow default) (deny process-exec (literal "/bin/ps"))',
]
with tempfile.TemporaryDirectory(prefix="mas-startup-") as scratch:
    root = Path(scratch)
    env = {
        "PATH": os.environ["PATH"],
        "HOME": scratch,
        "TMPDIR": scratch,
        "DO_NOT_TRACK": "1",
        "LYNXUS_PRO_TELEMETRY_ENABLED": "false",
        "LYNXUS_PRO_DESKTOP_SHELL_DISCOVERY_PENDING": "1",
    }
    subprocess.run(
        sandbox
        + [
            node,
            "-e",
            """const {error} = require('node:child_process').spawnSync('/bin/ps', ['-p', String(process.pid)]);
if (!['EPERM', 'EACCES'].includes(error?.code)) process.exit(1);""",
        ],
        env=env,
        check=True,
        timeout=10,
    )
    with socket.socket() as listener:
        listener.bind(("localhost", 0))
        port = listener.getsockname()[1]
    with (root / "backend.log").open("w+") as log:
        backend = subprocess.Popen(
            sandbox
            + [
                node,
                "--no-global-search-paths",
                entry,
                "--mode",
                "desktop",
                "--base-dir",
                str(root / "state"),
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
            ],
            env=env,
            stdout=log,
            stderr=subprocess.STDOUT,
        )
        try:
            deadline = time.monotonic() + 35
            while backend.poll() is None and time.monotonic() < deadline:
                try:
                    url = f"http://127.0.0.1:{port}/.well-known/t3/environment"
                    with urllib.request.urlopen(url, timeout=1) as response:
                        if response.status == 200:
                            print("Packaged desktop backend reached readiness with /bin/ps denied.")
                            break
                except (urllib.error.URLError, TimeoutError):
                    pass
                time.sleep(0.25)
            else:
                log.seek(0)
                print(log.read()[-8000:], file=sys.stderr)
                sys.exit("Packaged desktop backend did not reach readiness.")
        finally:
            if backend.poll() is None:
                backend.terminate()
                try:
                    backend.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    backend.kill()
                    backend.wait()

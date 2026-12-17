"""Point the generated wrapper at a verified, job-local Gradle archive."""
import hashlib
import os
from pathlib import Path
import re
import subprocess

properties = Path("gradle/wrapper/gradle-wrapper.properties")
config = properties.read_text()
match = re.search(r"^distributionUrl=.*services\.gradle\.org/distributions/(gradle-[\d.]+-bin\.zip)$", config, re.M)
if not match:
    raise SystemExit("Unrecognized Gradle wrapper distribution")
name = match.group(1)
archive = Path(os.environ["LYNUXS_WORKSPACE"]) / "cache" / name
curl = [
    "curl", "--fail", "--silent", "--show-error", "--location",
    "--retry", "3", "--retry-all-errors", "--connect-timeout", "10",
]
checksum = subprocess.check_output(
    curl + ["--max-time", "30", f"https://downloads.gradle.org/distributions/{name}.sha256"],
    text=True,
).strip()
if not re.fullmatch("[0-9a-f]{64}", checksum):
    raise SystemExit("Invalid official Gradle checksum")
subprocess.run(curl + ["--max-time", "600", "-o", str(archive), f"https://mirrors.huaweicloud.com/gradle/{name}"], check=True)
digest = hashlib.sha256()
with archive.open("rb") as file:
    for chunk in iter(lambda: file.read(1024 * 1024), b""):
        digest.update(chunk)
if digest.hexdigest() != checksum:
    raise SystemExit("Gradle distribution checksum mismatch")
properties.write_text(config.replace(match.group(), f"distributionUrl={archive.as_uri()}"))
print(f"Verified {name} {checksum}")

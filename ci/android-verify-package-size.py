#!/usr/bin/env python3
"""Record compressed APK sizes and verify the intentional release-size changes."""
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile

apk = Path(sys.argv[1])
with ZipFile(apk) as package:
    bundle = package.getinfo("assets/index.android.bundle")
    libraries = [entry for entry in package.infolist() if entry.filename.startswith("lib/")]
    bundled_pdf = {"libpdfn.so", "libNitroPdfJsi.so", "libpdfium.so"}
    if any(entry.filename.rsplit("/", 1)[-1] in bundled_pdf for entry in libraries):
        sys.exit("Android package still contains the embedded PDF viewer.")
    if bundle.compress_type != ZIP_DEFLATED or bundle.compress_size >= bundle.file_size:
        sys.exit("Android release did not compress the Hermes bundle.")
    print(f"Android package size in bytes: APK={apk.stat().st_size} "
          f"Hermes={bundle.compress_size}/{bundle.file_size} "
          f"native={sum(entry.compress_size for entry in libraries)}")

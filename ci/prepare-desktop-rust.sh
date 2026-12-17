# Sourced by the macOS packaging jobs.
case "$(uname -m)" in
  arm64) rust_host=aarch64-apple-darwin ;;
  x86_64) rust_host=x86_64-apple-darwin ;;
  *) echo "Unsupported Rust host architecture" >&2; exit 1 ;;
esac
if [ ! -x "$CARGO_HOME/bin/rustup" ]; then (
  cd "$LYNUXS_WORKSPACE/tools"
  rust_url="$RUSTUP_UPDATE_ROOT/dist/$rust_host/rustup-init"
  for file in rustup-init rustup-init.sha256; do
    curl --fail --location --retry 5 --retry-all-errors --connect-timeout 15 \
      "$rust_url${file#rustup-init}" -o "$file"
  done
  shasum -a 256 -c rustup-init.sha256
  chmod +x rustup-init
  ./rustup-init -y --no-modify-path --profile minimal --default-toolchain stable
); fi
export PATH="$CARGO_HOME/bin:$PATH"
case "$DESKTOP_ARCH" in
  arm64) rustup target add aarch64-apple-darwin ;;
  x64) rustup target add x86_64-apple-darwin ;;
  universal) rustup target add aarch64-apple-darwin x86_64-apple-darwin ;;
  *) echo "Unsupported desktop architecture: $DESKTOP_ARCH" >&2; exit 1 ;;
esac

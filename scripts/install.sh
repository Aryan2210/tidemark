#!/usr/bin/env sh
# Tidemark install script.
#   curl -fsSL https://tidemarkdb.dev/install.sh | sh
#
# Downloads the latest prebuilt release for your platform and installs it. If no matching
# release exists yet (or the download fails for any reason), falls back to
# `npm install -g tidemark-db` when npm is available.
#
# The release is three files that must stay together (tidemark, better_sqlite3.node,
# web-client/ — see scripts/build-binary.mjs for why), so this installs them into a home
# directory and puts a small wrapper script on PATH, rather than dropping a lone binary
# into an existing bin/ directory.
set -eu

REPO="Aryan2210/tidemark"
TIDEMARK_HOME="${TIDEMARK_HOME:-$HOME/.local/lib/tidemark}"
BIN_DIR="${TIDEMARK_INSTALL_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "$*" >&2; }
die() {
  say "error: $*"
  exit 1
}

detect_platform() {
  os="$(uname -s)"
  arch="$(uname -m)"
  case "$os" in
    Darwin) os="macos" ;;
    Linux) os="linux" ;;
    *) die "unsupported OS: $os (try 'npm install -g tidemark-db' instead)" ;;
  esac
  case "$arch" in
    x86_64 | amd64) arch="x64" ;;
    arm64 | aarch64) arch="arm64" ;;
    *) die "unsupported architecture: $arch (try 'npm install -g tidemark-db' instead)" ;;
  esac
  printf '%s-%s\n' "$os" "$arch"
}

fallback_to_npm() {
  if command -v npm >/dev/null 2>&1; then
    say "Falling back to npm install -g tidemark-db ..."
    npm install -g tidemark-db
    say "Installed. Run 'tidemark --help' to get started."
    exit 0
  fi
  die "no prebuilt binary available and npm isn't installed. Install Node.js (>=18) and npm, then run: npm install -g tidemark-db"
}

main() {
  platform="$(detect_platform)"
  asset="tidemark-${platform}.tar.gz"
  url="https://github.com/${REPO}/releases/latest/download/${asset}"

  tmp_dir="$(mktemp -d)"
  trap 'rm -rf "$tmp_dir"' EXIT

  say "Downloading $url ..."
  if ! curl -fsSL "$url" -o "$tmp_dir/$asset" 2>/dev/null; then
    say "No prebuilt binary found for $platform (releases may not exist yet)."
    fallback_to_npm
  fi

  tar -xzf "$tmp_dir/$asset" -C "$tmp_dir"
  [ -f "$tmp_dir/tidemark" ] || die "downloaded archive didn't contain a 'tidemark' binary"

  rm -rf "$TIDEMARK_HOME"
  mkdir -p "$TIDEMARK_HOME" "$BIN_DIR"
  cp -R "$tmp_dir/tidemark" "$tmp_dir/better_sqlite3.node" "$tmp_dir/web-client" "$TIDEMARK_HOME/"
  chmod +x "$TIDEMARK_HOME/tidemark"

  cat > "$BIN_DIR/tidemark" <<WRAPPER
#!/usr/bin/env sh
exec "$TIDEMARK_HOME/tidemark" "\$@"
WRAPPER
  chmod +x "$BIN_DIR/tidemark"

  say "Installed tidemark to $TIDEMARK_HOME (launcher: $BIN_DIR/tidemark)"
  case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *) say "Note: $BIN_DIR isn't on your PATH. Add this to your shell profile:" ;
       say "  export PATH=\"$BIN_DIR:\$PATH\"" ;;
  esac
  say "Run 'tidemark --help' to get started."
}

main "$@"

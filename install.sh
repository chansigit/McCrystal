#!/bin/bash
# Install the McCrystal server and web client on a Mac, in one go:
#
#   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/chansigit/McCrystal/main/install.sh)"
#
# or ./install.sh inside a clone. It is safe to run again: finished steps are skipped and an
# interrupted download goes on from where it stopped. MCCRYSTAL_DIR picks the folder
# (default ~/McCrystal).
set -euo pipefail

REPO="${MCCRYSTAL_REPO:-https://github.com/chansigit/McCrystal.git}"
MAP_REPO="https://github.com/cjlaaa/Mir2-GeeM2"
MAP_COMMIT="48bfebdd3ab0567f827601607484c3fe111e9f3a"
MAP_COUNT=386
NEEDED_GB=12

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\nInstall stopped: %s\n' "$*" >&2; exit 1; }
has_sdk() { command -v dotnet >/dev/null && dotnet --list-sdks 2>/dev/null | grep -q '^8\.'; }
has_node() { command -v npm >/dev/null && [[ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 20 ]]; }

# Everything is in functions, so a download of this script cut short runs nothing.
dependencies() {
    step "1/5 Dependencies"
    local brew missing=()
    for brew in /opt/homebrew /usr/local; do
        [[ -x "$brew/bin/brew" ]] && { export PATH="$brew/opt/dotnet@8/bin:$brew/bin:$PATH"; break; }
    done
    has_sdk || missing+=(dotnet@8)
    has_node || missing+=(node)
    if [[ ${#missing[@]} -gt 0 ]]; then
        command -v brew >/dev/null || die "Homebrew is needed to install ${missing[*]}. Get it from https://brew.sh, then run this again."
        echo "Installing with Homebrew: ${missing[*]}"
        brew install "${missing[@]}"
        hash -r
    fi
    has_sdk || die "the .NET 8 SDK is still not found."
    has_node || die "Node.js 20 or newer is still not found. If an older one is installed, update it."
    command -v git >/dev/null && command -v python3 >/dev/null || die "git and python3 are needed. Run: xcode-select --install"
    echo ".NET $(dotnet --list-sdks | awk '/^8\./ {v=$1} END {print v}'), Node.js $(node -v)"
}

code() {
    step "2/5 Code"
    local here="${BASH_SOURCE[0]:-}"
    if [[ -n "$here" && -f "$here" && -f "$(dirname "$here")/Client.Web/play-176.sh" ]]; then
        ROOT="$(cd "$(dirname "$here")" && pwd)"
    else
        ROOT="${MCCRYSTAL_DIR:-$HOME/McCrystal}"
        if [[ ! -e "$ROOT" ]]; then
            git clone "$REPO" "$ROOT"
        elif [[ ! -f "$ROOT/Client.Web/play-176.sh" ]]; then
            die "$ROOT exists and is not McCrystal. Set MCCRYSTAL_DIR to another folder."
        fi
        ROOT="$(cd "$ROOT" && pwd)"
    fi
    cd "$ROOT"
    echo "$ROOT"
    local free
    free="$(df -g . | awk 'NR==2 {print $4}')"
    [[ -f Build/Client/Debug/Data/ChrSel.Lib || "$free" -ge "$NEEDED_GB" ]] ||
        die "about $NEEDED_GB GB of free disk space is needed and there is $free GB."
}

maps() {
    step "3/5 Maps"
    local base="ThirdParty/legend-176" source
    source="$base/snapshots/geem2-official-176"
    # The import writes the pack's database and drop tables again, so it must not run over
    # an install that someone has since changed.
    if [[ "$(find Packs/mir-176/Maps -name '*.map' | wc -l)" -ge "$MAP_COUNT" ]]; then
        echo "Already imported."
        return
    fi
    if [[ ! -f "$source/GEEM2.db" ]]; then
        mkdir -p "$base/repos" "$base/snapshots"
        rm -rf "$base/repos/install.part" "$source.part"
        git clone --quiet --filter=blob:none --no-checkout "$MAP_REPO" "$base/repos/install.part"
        mkdir "$source.part"
        git -C "$base/repos/install.part" archive "$MAP_COMMIT" | tar -x -C "$source.part"
        rm -rf "$base/repos/install.part"
        [[ ! -e "$source" ]] || die "$source is incomplete. Move it away and run this again."
        mv "$source.part" "$source"
    fi
    mkdir -p "$base/repos"
    dotnet run --project Tools/Mir176Import -v quiet --property:WarningLevel=0 -- --source "$source" \
        --pack Packs/mir-176/pack.yaml --report "$base/repos/import.md" --write
}

build() {
    step "4/5 Build"
    ./Client.Web/play-176.sh --build
    echo "Built."
}

art() {
    step "5/5 Art and sounds (about 8 GB)"
    python3 Client.Web/get-assets.py || die "the download is not complete. Run this again to go on from here."
}

main() {
    [[ "$(uname)" == Darwin ]] || die "this script is for macOS."
    dependencies
    code
    maps
    # The valley of the herbs has ground of our own, laid over the map that was imported.
    python3 Tools/MapArt/ground.py lay Packs/mir-176/Maps/2.map Packs/mir-176/MapArt/2.ground
    # So do the tops of Bichon's walls, which people can walk on.
    python3 Tools/MapArt/ground.py lay Packs/mir-176/Maps/0.map Packs/mir-176/MapArt/0.ground
    build
    art
    step "Installed"
    printf 'Start the game with:\n\n    cd "%s" && ./Client.Web/play-176.sh\n\n' "$ROOT"
    echo "Then open http://127.0.0.1:5080 in your browser."
}

main "$@"

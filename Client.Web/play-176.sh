#!/bin/bash
# Play the mir-176 pack in the browser: build, start the game server, start the gateway.
# --build only builds, which install.sh uses to check that everything is in place.
# Characters are kept in Build/Server/state-dev; set MCCRYSTAL_STATE to use another place.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STATE="${MCCRYSTAL_STATE:-$ROOT/Build/Server/state-dev}"
PACK="$ROOT/Packs/mir-176/pack.yaml"
PORT=7100
export PATH="/opt/homebrew/opt/dotnet@8/bin:/usr/local/opt/dotnet@8/bin:$PATH"
BUILD_ONLY=false
[[ "${1:-}" != "--build" ]] || BUILD_ONLY=true
command -v dotnet >/dev/null || { echo "Install the .NET 8 SDK first." >&2; exit 1; }
command -v npm >/dev/null || { echo "Install Node.js 20+ first." >&2; exit 1; }
$BUILD_ONLY || [[ -f "$ROOT/Build/Client/Debug/Data/ChrSel.Lib" ]] || {
    echo "No game art yet. Run: ./install.sh" >&2; exit 1; }
for port in $PORT 5080; do
    if ! $BUILD_ONLY && lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then
        echo "Port $port is in use; is the game already running?" >&2; exit 1
    fi
done

cd "$ROOT/Client.Web"
[[ -d node_modules ]] || npm ci

# build <stamp> <project> <options> -- <sources>: skipped while no source is newer than the stamp.
build() {
    local stamp="$1.built" output="$1" project="$2" options=() started
    shift 2
    while [[ "$1" != "--" ]]; do options+=("$1"); shift; done
    shift
    if [[ -f "$stamp" && -f "$output" ]] && [[ -z "$(find "$@" \( -name obj -o -name bin -o -name node_modules \
        -o -name wwwroot -o -name src -o -name .DS_Store \) -prune -o -newer "$stamp" -print | head -1)" ]]; then
        return 0
    fi
    started="$(mktemp)"
    dotnet build "$project" ${options[@]+"${options[@]}"} -v quiet -clp:ErrorsOnly || { rm -f "$started"; return 1; }
    mv "$started" "$stamp" # as old as the start of the build, so an edit made during it counts
}
npm run --silent build -- --log-level=warning &
bundle_pid=$!
# The gateway answers the server's version check with the hash of the native client.
[[ -f "$ROOT/Build/Client/Debug/Client.dll" ]] || dotnet build "$ROOT/Client/Client.csproj" -v quiet -clp:ErrorsOnly
SERVER_DIR="$ROOT/Build/Server/Release"
GATEWAY="$ROOT/Client.Web/bin/Debug/net8.0/Client.Web.dll"
build "$SERVER_DIR/Server.Console.dll" "$ROOT/Server.Console/Server.Console.csproj" -c Release -- \
    "$ROOT/Shared" "$ROOT/Server" "$ROOT/Server.Admin" "$ROOT/Server.Console"
build "$GATEWAY" Client.Web.csproj -- "$ROOT/Shared" "$ROOT/Client.Web" \
    "$ROOT/Client/MirObjects/MapCode.cs" "$ROOT/Server/ContentPacks/ContentPack.cs"
wait "$bundle_pid"
! $BUILD_ONLY || exit 0

mkdir -p "$STATE"
server_pid=""
gateway_pid=""
cleanup() {
    trap '' INT TERM HUP # a second Ctrl+C must not cut the save short
    [[ -n "$server_pid$gateway_pid" ]] || return 0
    echo "Saving and stopping the game server..."
    kill -TERM $server_pid $gateway_pid 2>/dev/null || true
    wait $server_pid $gateway_pid 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 0' INT TERM HUP
# Both run in the background, where Ctrl+C does not reach them; cleanup stops them together.
# Loading the maps allocates about a gigabyte, which the server collector does far faster.
: > "$STATE/console.log" # the wait below must not read the previous run
(cd "$SERVER_DIR" && DOTNET_gcServer=1 DOTNET_GCHeapCount=4 exec dotnet Server.Console.dll --pack "$PACK" --state "$STATE") \
    > "$STATE/console.log" 2>&1 &
server_pid=$!
dotnet "$GATEWAY" --server 127.0.0.1:$PORT --pack "$PACK" &
gateway_pid=$!
for ((attempt = 0; attempt < 600; attempt++)); do
    kill -0 "$server_pid" 2>/dev/null || { tail -5 "$STATE/console.log" >&2; exit 1; }
    kill -0 "$gateway_pid" 2>/dev/null || { echo "The web gateway stopped." >&2; exit 1; }
    grep -q "Network Started" "$STATE/console.log" 2>/dev/null && (: < /dev/tcp/127.0.0.1/5080) 2>/dev/null && break
    sleep 0.1
done
echo "Open http://127.0.0.1:5080 in your browser. Press Ctrl+C to save and stop."
wait "$gateway_pid" || true

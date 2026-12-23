#!/bin/bash
# Play the mir-176 pack in the browser: build, start the game server, start the gateway.
# Characters are kept in Build/Server/state-dev; set MCCRYSTAL_STATE to use another place.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STATE="${MCCRYSTAL_STATE:-$ROOT/Build/Server/state-dev}"
PACK="$ROOT/Packs/mir-176/pack.yaml"
PORT=7100
export PATH="/opt/homebrew/opt/dotnet@8/bin:$PATH"
command -v dotnet >/dev/null || { echo "Install the .NET 8 SDK first." >&2; exit 1; }
command -v npm >/dev/null || { echo "Install Node.js 20+ first." >&2; exit 1; }
[[ -f "$ROOT/Build/Client/Debug/Data/ChrSel.Lib" ]] || {
    echo "No game art yet. Run: python3 Client.Web/get-assets.py" >&2; exit 1; }
for port in $PORT 5080; do
    if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then
        echo "Port $port is in use; is the game already running?" >&2; exit 1
    fi
done

cd "$ROOT/Client.Web"
[[ -d node_modules ]] || npm ci
npm run build
# The gateway answers the server's version check with the hash of the native client.
[[ -f "$ROOT/Build/Client/Debug/Client.dll" ]] || dotnet build "$ROOT/Client/Client.csproj" -v quiet -clp:ErrorsOnly
dotnet build "$ROOT/Server.Console/Server.Console.csproj" -c Release -v quiet -clp:ErrorsOnly
dotnet build Client.Web.csproj -v quiet -clp:ErrorsOnly

mkdir -p "$STATE"
server_pid=""
cleanup() {
    [[ -n "$server_pid" ]] || return 0
    echo "Saving and stopping the game server..."
    kill -TERM "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
}
trap cleanup EXIT
# Ctrl+C reaches the server as well; it saves and exits, and cleanup waits for that.
(cd "$ROOT/Build/Server/Release" && exec dotnet Server.Console.dll --pack "$PACK" --state "$STATE") \
    > "$STATE/console.log" 2>&1 &
server_pid=$!
for ((attempt = 0; attempt < 120; attempt++)); do
    kill -0 "$server_pid" 2>/dev/null || { tail -5 "$STATE/console.log" >&2; exit 1; }
    lsof -nP -a -p "$server_pid" -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1 && break
    sleep 0.5
done
echo "Open http://127.0.0.1:5080 in your browser. Press Ctrl+C to save and stop."
dotnet run --no-build --project Client.Web.csproj -- --server 127.0.0.1:$PORT --pack "$PACK" || true

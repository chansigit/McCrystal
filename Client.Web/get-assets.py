#!/usr/bin/env python3
"""Download the art, map tiles and sounds the browser client draws from.

They come from the Crystal project's own patch server, the address the native client's
updater uses (Client/Settings.cs P_Host), and go to Build/Client/Debug, which Git ignores.
Only .Lib, .wav and SoundList.lst files are taken: nothing executable, and no .map files,
because the maps have to be the content pack's own. Run it again to resume.

    python3 Client.Web/get-assets.py --list     # sizes only
    python3 Client.Web/get-assets.py
"""
import argparse, gzip, http.client, io, struct, sys, threading, time, urllib.parse, urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HOST = "https://mirfiles.com/resources/mir2/crystal/patch/"
ROOT = Path(__file__).resolve().parents[1] / "Build/Client/Debug"
JOBS = 16
local = threading.local()
stopping = threading.Event()


def connect():
    url = urllib.parse.urlsplit(HOST)
    proxy = urllib.request.getproxies().get("https")
    if proxy and not urllib.request.proxy_bypass(url.hostname):
        via = urllib.parse.urlsplit(proxy if "://" in proxy else "http://" + proxy)
        connection = http.client.HTTPSConnection(via.hostname, via.port or 80, timeout=60)
        connection.set_tunnel(url.hostname, 443)
        return connection
    return http.client.HTTPSConnection(url.hostname, timeout=60)


def get(name):
    """Each thread keeps one connection open. Most files are small, and a new TLS handshake
    for every one of them took longer than the files themselves."""
    if not getattr(local, "connection", None): local.connection = connect()
    path = urllib.parse.urlsplit(HOST).path + urllib.parse.quote(name.replace("\\", "/"))
    local.connection.request("GET", path, headers={"User-Agent": "crystal-assets"})
    response = local.connection.getresponse()
    if response.status != 200: raise OSError(f"HTTP {response.status}")
    return response


def hang_up():
    if getattr(local, "connection", None): local.connection.close()
    local.connection = None


def read_list(data):
    stream = io.BytesIO(data)
    def number(fmt): return struct.unpack(fmt, stream.read(struct.calcsize(fmt)))[0]
    for _ in range(number("<i")):
        size = shift = 0
        while True:  # BinaryReader's 7-bit encoded string length
            byte = stream.read(1)[0]
            size |= (byte & 0x7F) << shift
            shift += 7
            if byte < 0x80: break
        name = stream.read(size).decode("utf-8")
        length, compressed = number("<i"), number("<i")
        stream.read(8)  # creation time
        yield name, length, compressed


def wanted(name):
    low = name.lower()
    if low.startswith("data\\") or low.startswith("map\\"): return low.endswith(".lib")
    return low.startswith("sound\\") and low.endswith((".wav", ".lst"))


def target(name):
    path = (ROOT / name.replace("\\", "/")).resolve()
    if not path.is_relative_to(ROOT): raise ValueError(f"unsafe path in the file list: {name}")
    return path


def fetch(name, length, compressed, progress):
    path = target(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    # A file is stored gzipped, under its own name plus .gz, whenever the two sizes differ
    # (Client/Forms/AMain.cs DownloadFile).
    packed = compressed != length or compressed == 0
    problem = "stopped"
    for attempt in range(4):
        if stopping.is_set(): break
        written = 0
        try:
            with get(name + (".gz" if packed else "")) as response, open(part, "wb") as out:
                source = gzip.GzipFile(fileobj=response) if packed else response
                while chunk := source.read(1 << 18):
                    if stopping.is_set(): raise OSError("stopped")
                    out.write(chunk)
                    written += len(chunk)
                    progress(len(chunk))
                response.read()  # leave the connection ready for the next file
            if part.stat().st_size != length: raise OSError(f"got {part.stat().st_size} bytes, expected {length}")
            part.replace(path)
            return
        except (OSError, EOFError, http.client.HTTPException) as error:
            problem = error
            progress(-written)
            hang_up()
            stopping.wait(2 ** attempt)
    part.unlink(missing_ok=True)
    raise OSError(f"{name}: {problem}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--list", action="store_true", help="show the sizes and stop")
    parser.add_argument("--only", help="only names containing this text")
    parser.add_argument("--jobs", type=int, default=JOBS, help=f"files at a time (default {JOBS})")
    options = parser.parse_args()
    if not 1 <= options.jobs <= 32: parser.error("--jobs must be 1 to 32")
    with get("PList.gz") as response: files = [f for f in read_list(response.read()) if wanted(f[0])]
    if options.only: files = [f for f in files if options.only.lower() in f[0].lower()]
    todo = [f for f in files if not (target(f[0]).is_file() and target(f[0]).stat().st_size == f[1])]
    total = sum(f[1] for f in todo)
    print(f"{len(files)} files, {sum(f[1] for f in files) / 1e9:.2f} GB; still to fetch: {len(todo)} files, {total / 1e9:.2f} GB")
    if options.list:
        groups = Counter()
        for name, length, _ in files: groups["/".join(name.split("\\")[:2]) if name.count("\\") > 1 else name.split("\\")[0]] += length
        for group, size in groups.most_common(): print(f"{size / 1e6:9.1f} MB  {group}")
        return 0
    # Largest first, so the end is not one thread finishing a big file alone.
    todo.sort(key=lambda f: -f[1])
    done, finished, failed, lock = 0, 0, [], threading.Lock()
    def progress(count):
        nonlocal done
        with lock: done += count
    def work(entry):
        nonlocal finished
        try: fetch(*entry, progress)
        except (OSError, ValueError) as error:
            with lock: failed.append(str(error))
        else:
            with lock: finished += 1
    pool = ThreadPoolExecutor(options.jobs)
    started = time.time()
    try:
        jobs = [pool.submit(work, entry) for entry in todo]
        while not all(job.done() for job in jobs):
            time.sleep(1)
            speed = done / (time.time() - started)
            left = f"{(total - done) / speed / 60:.0f} min left" if speed > 0 else "..."
            print(f"\r  {finished}/{len(todo)} files  {done / 1e9:.2f}/{total / 1e9:.2f} GB  {speed / 1e6:.1f} MB/s  {left}   ", end="", flush=True)
    except KeyboardInterrupt:
        stopping.set()
        pool.shutdown(cancel_futures=True)
        print("\nStopped. Run it again to go on from here.")
        return 130
    pool.shutdown()
    print()
    for line in failed: print("FAILED", line)
    print("Some files are missing; run this again." if failed else "Done.")
    return 1 if failed else 0


if __name__ == "__main__": sys.exit(main())

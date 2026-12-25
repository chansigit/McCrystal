"""The library editor in a browser: a small server for this computer only."""
import base64
import io
import json
import threading
import webbrowser
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

from PIL import Image

from mirlib import Frame, Library, prepare, retire_hd

MOST_BYTES = 512 * 1024 * 1024


class Desk:
    """The one library that is open, and what has been changed in it."""
    def __init__(self, data):
        self.data, self.lock = data, threading.RLock()
        self.name, self.path, self.library, self.changed, self.dirty = None, None, None, set(), False

    def names(self):
        return sorted(p.relative_to(self.data).with_suffix("").as_posix() for p in self.data.rglob("*") if p.suffix.lower() == ".lib")

    def open(self, name):
        if name not in self.names(): raise ValueError(f"没有图库 {name}")
        path = next(p for p in (self.data / name).parent.iterdir() if p.stem == Path(name).name and p.suffix.lower() == ".lib")
        library = Library.read(path)
        self.name, self.path, self.library, self.changed, self.dirty = name, path, library, set(), False
        return self.state()

    def state(self):
        if not self.library: return {"name": None}
        return {"name": self.name, "path": str(self.path), "version": self.library.version, "dirty": self.dirty,
                "hd": (self.data / "HD" / self.name).is_dir(), "frames": [self.row(f) for f in self.library.frames],
                "animations": self.library.describe()["animations"]}

    @staticmethod
    def row(f): return [0 if f.blank else f.width, 0 if f.blank else f.height, f.x, f.y, int(bool(f.mask))]

    def frame(self, i):
        if not self.library or not 0 <= i < len(self.library.frames): raise ValueError("没有这一帧")
        return self.library.frames[i]

    def touch(self, i, picture=True):
        self.dirty = True
        if picture: self.changed.add(i)
        return {"index": i, "row": self.row(self.library.frames[i]), "count": len(self.library.frames)}

    def put(self, i, blob, options):
        if i == -1:
            if not self.library: raise ValueError("先打开一个图库")
        else: self.frame(i)
        with Image.open(io.BytesIO(blob)) as picture: image, left, top = prepare(picture, *cutting(options))
        if not image: raise ValueError("去掉背景以后图里什么都没有了")
        frame = Frame() if i == -1 else self.library.frames[i]
        frame.put(image)
        frame.x += left
        frame.y += top
        if i == -1:
            self.library.frames.append(frame)
            i = len(self.library.frames) - 1
        return self.touch(i)

    def save(self):
        if not self.library: raise ValueError("没有打开的图库")
        backup = self.library.write(self.path)
        moved = retire_hd(self.path, self.changed)
        self.changed, self.dirty = set(), False
        return {"backup": str(backup) if backup else None, "hd": moved, "path": str(self.path)}

    def export(self):
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:
            for i, f in enumerate(self.library.frames):
                for layer, name in ((f, f"{i:05}.png"), (f.mask, f"{i:05}-mask.png")):
                    if layer and not layer.blank: z.writestr(name, png(layer.image()))
            z.writestr("library.json", json.dumps(self.library.describe(), ensure_ascii=False, indent=1))
        return out.getvalue()


def cutting(options): return options.get("key") or None, int(options.get("tolerance") or 40), options.get("trim") in (True, "true", "1")


def png(image):
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def pack(request):
    pictures, about = [], None
    for file in request["files"]:
        blob = base64.b64decode(file["data"])
        if Path(file["name"]).name == "library.json": about = json.loads(blob)
        else:
            with Image.open(io.BytesIO(blob)) as picture: pictures.append((Path(file["name"]).name, picture.convert("RGBA")))
    if not pictures: raise ValueError("没有选图片")
    return Library.build(pictures, about, *cutting(request), int(request.get("x") or 0), int(request.get("y") or 0)).dump()


def handler(desk, port):
    page = Path(__file__).with_name("ui.html")

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_): pass

        def answer(self, body, kind="application/json", status=200, name=None):
            if not isinstance(body, bytes): body = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            if name: self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quote(name)}")
            self.end_headers()
            self.wfile.write(body)

        def run(self, work):
            # Only this computer's own page: another site cannot send the header, nor a name of its own that leads here.
            if self.headers.get("Host") not in (f"127.0.0.1:{port}", f"localhost:{port}"): return self.answer({"error": "forbidden"}, status=403)
            if self.command == "POST" and self.headers.get("X-Lib-Tool") != "1": return self.answer({"error": "forbidden"}, status=403)
            try:
                url = urlparse(self.path)
                with desk.lock: work(url.path, {k: v[0] for k, v in parse_qs(url.query).items()})
            except (BrokenPipeError, ConnectionResetError): pass
            except Exception as e: self.answer({"error": str(e) or type(e).__name__}, status=400)

        def do_GET(self): self.run(self.get)
        def do_POST(self): self.run(self.post)

        def get(self, path, q):
            if path == "/": self.answer(page.read_bytes(), "text/html; charset=utf-8")
            elif path == "/api/list": self.answer(desk.names())
            elif path == "/api/state": self.answer(desk.state())
            elif path == "/frame":
                frame = desk.frame(int(q["i"]))
                layer = frame.mask if q.get("mask") else frame
                image = layer.image() if layer else None
                if image: self.answer(png(image), "image/png", name=f"{desk.name.replace('/', '-')}-{int(q['i']):05}.png" if q.get("save") else None)
                else: self.answer({"error": "blank"}, status=404)
            elif path == "/export.zip":
                desk.frame(0)
                self.answer(desk.export(), "application/zip", name=desk.name.replace("/", "-") + ".zip")
            else: self.answer({"error": "not found"}, status=404)

        def post(self, path, q):
            size = int(self.headers.get("Content-Length") or 0)
            if size > MOST_BYTES: raise ValueError("一次传得太多了")
            body = self.rfile.read(size)
            if path == "/api/open": self.answer(desk.open(json.loads(body)["name"]))
            elif path == "/api/put": self.answer(desk.put(int(q["i"]), body, q))
            elif path == "/api/move":
                r = json.loads(body)
                frame, x, y = desk.frame(r["i"]), int(r["x"]), int(r["y"])
                if not all(-32768 <= n <= 32767 for n in (x, y)): raise ValueError("偏移超出范围")
                frame.x, frame.y = x, y
                self.answer(desk.touch(r["i"], False))
            elif path == "/api/clear":
                i = json.loads(body)["i"]
                desk.frame(i)
                desk.library.frames[i] = Frame()
                self.answer(desk.touch(i))
            elif path == "/api/save": self.answer(desk.save())
            elif path == "/api/pack": self.answer(pack(json.loads(body)), "application/octet-stream")
            else: self.answer({"error": "not found"}, status=404)
    return Handler


def serve(data, port, browser=True):
    if not data.is_dir(): raise ValueError(f"找不到客户端数据目录 {data}")
    server = ThreadingHTTPServer(("127.0.0.1", port), handler(Desk(data), port))
    server.daemon_threads = True
    print(f"图库编辑器：http://127.0.0.1:{port}   按 Ctrl+C 关闭")
    if browser: webbrowser.open(f"http://127.0.0.1:{port}")
    try: server.serve_forever()
    except KeyboardInterrupt: print()
    return 0

export function requestOrigin(request: Request) {
  const url = new URL(request.url);
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host).split(",")[0].trim();
  const proto = (request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")).split(",")[0].trim();
  let prefix = "";
  const referer = request.headers.get("referer") ?? "";
  const match = referer.match(/\/hds-[a-z0-9]+-\d+-[a-z0-9]+/i);
  if (match) prefix = match[0];
  return `${proto}://${host}${prefix}`.replace(/\/$/, "");
}

function toB64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin);
}

const HOLEN = String.raw`import json, os, re, socket, sys, webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen

ORIGIN = os.environ.get("BERGHEIM_ORIGIN", "").rstrip("/")
ROOT = Path(__file__).resolve().parent / "Bergheim"
ROOT.mkdir(exist_ok=True)

def fetch(path):
    path = path.split("#", 1)[0].split("?", 1)[0]
    if path.startswith("http"):
        if not path.startswith(ORIGIN):
            return b""
        path = path[len(ORIGIN):] or "/"
    if not path.startswith("/"):
        path = "/" + path
    dest = ROOT / "index.html" if path == "/" else ROOT / path.lstrip("/")
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0 and path != "/":
        return dest.read_bytes()
    print("lade", path)
    try:
        data = urlopen(Request(ORIGIN + path, headers={"User-Agent": "Bergheim"}), timeout=180).read()
    except Exception as err:
        print("fehlt", path, err)
        return b""
    dest.write_bytes(data)
    return data

if not ORIGIN:
    print("Keine Adresse.")
    sys.exit(1)

html = fetch("/").decode("utf-8", "ignore")
if (not html) or ("/@vite/" in html) or ("/@react-refresh" in html):
    print("Diese Vorschau laesst sich nicht kopieren. Das Spiel oeffnet im Browser.")
    webbrowser.open(ORIGIN + "/")
    sys.exit(0)

seen = {"/"}
queue = []
def consider(text):
    for href in re.findall(r"""["']([^"']+)["']""", text):
        if href.startswith(ORIGIN):
            href = href[len(ORIGIN):]
        if not href.startswith("/") or href.startswith("//"):
            continue
        clean = href.split("#", 1)[0].split("?", 1)[0]
        if re.search(r"\.(js|css|woff2?|png|jpe?g|webp|svg|gif|ico|bin|fbx|glb|mp3|wav|json|wasm)$", clean, re.I):
            if clean not in seen:
                queue.append(clean)

consider(html)
try:
    listing = json.loads(fetch("/download/files.json").decode("utf-8"))
    for rel in listing:
        queue.append("/" + str(rel).lstrip("/"))
except Exception as err:
    print("liste fehlt", err)

while queue:
    path = queue.pop(0)
    if path in seen:
        continue
    seen.add(path)
    data = fetch(path)
    if path.endswith((".html", ".js", ".css")):
        consider(data.decode("utf-8", "ignore"))

port = 8765
while port < 8780:
    probe = socket.socket()
    try:
        probe.bind(("127.0.0.1", port))
        probe.close()
        break
    except OSError:
        probe.close()
        port += 1

os.chdir(ROOT)
print("Secret of Bergheim  http://127.0.0.1:%d/" % port)
webbrowser.open("http://127.0.0.1:%d/" % port)

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        return

ThreadingHTTPServer(("127.0.0.1", port), Quiet).serve_forever()
`;

export function macPack(origin: string) {
  const b64 = toB64(HOLEN);
  return `#!/bin/bash
cd "$(dirname "$0")"
export BERGHEIM_ORIGIN="${origin}"
base64 -D > holen.py << 'END'
${b64}
END
python3 holen.py || python holen.py || open "$BERGHEIM_ORIGIN"
`;
}

export function winPack(origin: string) {
  const lines = (toB64(HOLEN).match(/.{1,76}/g) ?? []).map((line) => `>> "%~dp0holen.b64" echo ${line}`).join("\r\n");
  return `@echo off
cd /d "%~dp0"
set BERGHEIM_ORIGIN=${origin}
> "%~dp0holen.b64" echo -----BEGIN CERTIFICATE-----
${lines}
>> "%~dp0holen.b64" echo -----END CERTIFICATE-----
certutil -decode -f "%~dp0holen.b64" "%~dp0holen.py" >nul
where py >nul 2>&1 && (py -3 "%~dp0holen.py" & goto :eof)
where python >nul 2>&1 && (python "%~dp0holen.py" & goto :eof)
echo Python 3 fehlt. Das Spiel oeffnet im Browser.
start "" "${origin}"
pause
`;
}

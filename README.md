# openlist-web

A lightweight SolidJS + Vite + TypeScript frontend for [OpenList](https://github.com/OpenListTeam/OpenList), meant to replace the official frontend. It keeps the backend contract unchanged: the backend serves `dist/index.html` and substitutes the placeholders in it.

## Develop

```bash
npm install
npm run dev        # Vite dev server; /api /d /p /sd /ad /ae /ap are proxied to the backend
npm test           # Vitest (TZ=UTC)
npm run typecheck
```

The dev proxy targets `http://localhost:5299` by default. Override with `OPENLIST_BACKEND=http://host:port npm run dev`.

## Build

```bash
npm run build
```

Writes `dist/` (`index.html`, `assets/`, plus empty `images/`, `static/`, `streamer/`) and then checks the build contract: the nine placeholders in `index.html` each appear exactly once, the four directories exist, and the first-screen JS (gzip) is at most 80 KB and CSS at most 20 KB. The build fails otherwise.

## Use it with OpenList

Pick one:

1. Set `"dist_dir": "/absolute/path/to/openlist-web/dist"` in OpenList's `data/config.json` and restart the backend.
2. Copy the contents of `dist/` into `OpenList/public/dist/` and rebuild the Go binary (the files are embedded).

## Local dev backend

`scripts/dev-backend.sh` builds and runs an OpenList backend on port 5299 with its own data directory under `.dev-backend/`, `dist_dir` pointing at this project's `dist/`. Run `npm run build` first.

```bash
scripts/dev-backend.sh start [--rebuild]   # idempotent; admin / admin, seeds a Local storage at /本地存储
scripts/dev-backend.sh status
scripts/dev-backend.sh stop
scripts/dev-backend.sh reset               # stop and delete data and storage
```

`OPENLIST_SRC` selects the backend source checkout (default `../OpenList`). `INIT_WIZARD=1` skips the preset admin so the init wizard can be tested. `scripts/seed-storage.sh` mounts the storage and creates sample files (needs `jq`; `ffmpeg` is optional).

For slow offline-download testing (`127.0.0.1:5398`):

```bash
wsl.exe -e bash -lc "nohup python3 /mnt/d/Projects/openlist-web/scripts/slow-server.py >/tmp/olw-slow.log 2>&1 &"
```

## Credits

The official OpenList frontend (MIT licensed) is the reference for the backend API usage, player list and other behaviour ported here. Thanks to its authors.

## License

MIT

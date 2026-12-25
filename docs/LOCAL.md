# Running the Coach locally (Windows)

The local copy can call Claude and ChatGPT with your own API keys (see docs/DATA.md, "Fallback when Claude is unavailable"). The Claude-hosted page can't, because its sandbox blocks outside requests.

## Quick start (ready-made folder)

1. Unzip a staged release that contains `Start Coach.bat`, `serve.ps1`, `README.txt` and a `Coach\` folder.
2. Double-click `Start Coach.bat`. It runs `serve.ps1` in the Windows PowerShell that ships with Windows. That serves `Coach\` at http://localhost:8000/, for this computer only, and opens the browser. Close the window to stop.
3. Open Prepare > Lists and analysis > "AI and prompt settings", then "Local copy: your API keys", paste an Anthropic and/or OpenAI key, then "Save keys". Keys are kept in that browser's storage for `http://localhost:8000` only.

## Building the folder from the repo

The page can't boot without the compiled rules bundle, which is not in git (CLAUDE.md). With a permitted bundle in `<rules-dir>` and optional `meta_*.json` aggregates in `<extras-dir>`:

```bash
python tools/stage_web.py --rules <rules-dir> --extras <extras-dir> --out <new-dir>/Coach
cp tools/local/serve.ps1 "tools/local/Start Coach.bat" tools/local/README.txt <new-dir>/
```

Then zip `<new-dir>` and never commit it: `Coach/rules/` is the compiled bundle.

Any static server works in place of `serve.ps1`, for example `python -m http.server 8000 --bind 127.0.0.1 --directory <new-dir>/Coach`. Keep the same address each time, because saved keys belong to that address.

## What differs from the hosted page

- AI steps use your keys (Claude first, then ChatGPT on limits, then paste). Calls bill your API accounts.
- Saved games, plans and notes from the hosted page don't carry over (no artifact database locally).

Warhammer Matchup Coach - local copy
====================================

1. Unzip this folder somewhere you keep it (for example Documents\Coach local).
2. Double-click "Start Coach.bat". A black window opens and the Coach opens in your browser
   at http://localhost:8000/ . Keep the window open while you use the Coach; close it to stop.
3. Open Prepare > Lists and analysis > "AI and prompt settings", then "Local copy: your API keys".
   Paste your Anthropic API key and/or OpenAI API key and press "Save keys".
   Keys stay in this browser on this computer. Use the same browser and the same address
   (http://localhost:8000/) next time and they will still be there. "Forget keys" removes them.

Claude answers first. If Claude hits a limit or runs out of credit, ChatGPT answers instead
(labelled as ChatGPT). If both are out, the page asks you to paste an answer.
Calls are billed to your Anthropic and OpenAI API accounts (console.anthropic.com and
platform.openai.com), not your Claude or ChatGPT subscriptions.

If Windows says the file is from the internet: right-click "Start Coach.bat" > Properties >
tick "Unblock" > OK, or choose "More info > Run anyway" on the blue SmartScreen box.
If port 8000 is in use, edit serve.ps1 and change 8000 to 8001.

Saved games, plans and notes from the Claude-hosted page do not carry over: this copy keeps
its own data in this browser. This folder contains the compiled rules bundle; keep it private.

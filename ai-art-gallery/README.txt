What It's Like to Be an AI — An AI Art Gallery
==============================================

This is a self-contained static website (HTML + CSS + JavaScript + Three.js).
Everything it needs is inside this folder — no build step, no npm install,
no internet connection required.

IMPORTANT: it uses JavaScript modules, so you CANNOT just double-click
index.html (opening it as a file:// URL will not work). You must serve the
folder over a small local web server. Pick ONE of the options below.

-----------------------------------------------------------------
OPTION 1 — Python (already installed on most machines)
-----------------------------------------------------------------
1. Open a terminal / command prompt IN THIS FOLDER.
2. Run:
       python -m http.server 8000
   (On some systems the command is "python3" instead of "python".)
3. Open your browser to:  http://localhost:8000
4. To stop the server, press Ctrl + C in the terminal.

-----------------------------------------------------------------
OPTION 2 — Node.js
-----------------------------------------------------------------
1. Open a terminal IN THIS FOLDER.
2. Run:
       npx serve .
   (or:  npx http-server -p 8000 . )
3. Open the URL it prints (e.g. http://localhost:3000).

-----------------------------------------------------------------
OPTION 3 — VS Code
-----------------------------------------------------------------
Install the "Live Server" extension, right-click index.html,
and choose "Open with Live Server".

-----------------------------------------------------------------
Controls
-----------------------------------------------------------------
  Left / Right arrows or Space ... move between stops
  Z or click a work ............... view the work up close
  F ............................... fullscreen
  Home / End ...................... jump to first / last stop

Add ?quality=high or ?quality=low to the URL to force a quality tier,
e.g. http://localhost:8000/?quality=high
The gallery auto-detects: it runs full quality (shadows + bloom) on a real
GPU and a lighter mode on software renderers.

-----------------------------------------------------------------
Hosting it publicly
-----------------------------------------------------------------
Because it is fully static, you can drop the CONTENTS of this folder onto
any static host (Netlify, GitHub Pages, Cloudflare Pages, S3, nginx, etc.).
No server-side code is required.

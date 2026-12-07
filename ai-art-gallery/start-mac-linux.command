#!/bin/bash
cd "$(dirname "$0")"
echo "Starting local server at http://localhost:8000 (press Ctrl+C to stop)"
( sleep 1; command -v open >/dev/null && open http://localhost:8000 || (command -v xdg-open >/dev/null && xdg-open http://localhost:8000) ) &
python3 -m http.server 8000

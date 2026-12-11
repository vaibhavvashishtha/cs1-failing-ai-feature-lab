#!/usr/bin/env bash
# npm run down: frees the lab ports (4201 agent, 4300-4302 UI, 4400 gateway).
for p in 4201 4300 4301 4302 4400; do
  pid=$(lsof -t -i :$p -sTCP:LISTEN 2>/dev/null || fuser $p/tcp 2>/dev/null)
  [ -n "$pid" ] && kill $pid 2>/dev/null && echo "  freed port $p"
done
echo "  ✓ ports free"

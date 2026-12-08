#!/usr/bin/env bash
cd /app/applet
if ! nc -z 127.0.0.1 3000 2>/dev/null; then
  npm run dev -- --host 0.0.0.0 --port 3000 &
fi

#!/bin/bash
# Start Backend
echo "Starting Backend..."
uv run uvicorn web.backend.main:app --reload --port 8000 &
BACKEND_PID=$!

# Start Frontend
echo "Starting Frontend..."
cd web/frontend
npm run dev -- --host &
FRONTEND_PID=$!

# Handle shutdown
trap "kill $BACKEND_PID $FRONTEND_PID" EXIT

wait

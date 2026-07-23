#!/bin/bash

# start.sh — Start all systems with fresh database and seed data
# Usage: ./start.sh [--no-seed] [--keep-db]
#   --no-seed:  Skip seeding demo data
#   --keep-db:  Keep existing database (don't reset)

set -e

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$REPO_ROOT/backend"
FRONTEND_DIR="$REPO_ROOT/frontend"
DB_FILE="$BACKEND_DIR/bank.db"

NO_SEED=false
KEEP_DB=false

# Kill any existing processes on ports 8000 and 5173
cleanup_ports() {
  lsof -ti :8000 2>/dev/null | xargs kill -9 2>/dev/null || true
  lsof -ti :5173 2>/dev/null | xargs kill -9 2>/dev/null || true
  sleep 1
}

cleanup_ports

# Parse arguments
while [[ $# -gt 0 ]]; do
  case $1 in
    --no-seed)
      NO_SEED=true
      shift
      ;;
    --keep-db)
      KEEP_DB=true
      shift
      ;;
    *)
      echo "Unknown option: $1"
      echo "Usage: $0 [--no-seed] [--keep-db]"
      exit 1
      ;;
  esac
done

echo "=========================================="
echo "🏦 Banking System Startup"
echo "=========================================="

# Check if .env exists in backend
if [ ! -f "$BACKEND_DIR/.env" ]; then
  echo "⚠️  Creating .env from .env.example..."
  cp "$BACKEND_DIR/.env.example" "$BACKEND_DIR/.env"
  echo "✓ .env created (update with your API keys if needed)"
fi

# Database management
if [ "$KEEP_DB" = false ]; then
  if [ -f "$DB_FILE" ]; then
    echo "🔄 Removing existing database: $DB_FILE"
    rm "$DB_FILE"
  fi
  echo "✓ Database will be created fresh on first backend startup"
fi

echo ""
echo "=========================================="
echo "📦 Installing dependencies"
echo "=========================================="

# Backend dependencies
echo "📍 Backend dependencies..."
cd "$BACKEND_DIR"
if [ ! -d ".venv" ]; then
  echo "  Creating Python virtual environment..."
  uv venv
fi
echo "  Installing Python packages..."
uv sync --all-groups > /dev/null 2>&1 || uv sync --all-groups
echo "✓ Backend dependencies ready"

# Frontend dependencies
echo "📍 Frontend dependencies..."
cd "$FRONTEND_DIR"
echo "  Installing Node packages..."
npm install
echo "✓ Frontend dependencies ready"

echo ""
echo "=========================================="
echo "🌱 Seeding database"
echo "=========================================="

if [ "$NO_SEED" = false ]; then
  cd "$BACKEND_DIR"
  echo "Populating database with demo data..."
  uv run python -m app.seed
  echo "✓ Database seeded"
else
  echo "⊘ Skipping seed (--no-seed flag set)"
fi

echo ""
echo "=========================================="
echo "🚀 Starting services"
echo "=========================================="
echo ""
echo "Backend:  http://localhost:8000"
echo "Frontend: http://localhost:5173"
echo "OpenAPI:  http://localhost:8000/docs"
echo ""
echo "📝 Demo credentials:"
echo "   Customer: alice / alice123"
echo "   Customer: bob / bob123"
echo "   Customer: carol / carol123"
echo "   Ops:      ops / ops123"
echo ""
echo "Press Ctrl+C to stop all services"
echo "=========================================="
echo ""

# Start backend in background
cd "$BACKEND_DIR"
uv run uvicorn app.main:app --reload &
BACKEND_PID=$!

# Give backend a moment to start
sleep 2

# Start frontend in background
cd "$FRONTEND_DIR"
npm run dev &
FRONTEND_PID=$!

# Trap to cleanup on exit
trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; echo ''; echo '👋 Shutting down...'; wait 2>/dev/null" EXIT

# Wait for both processes
wait

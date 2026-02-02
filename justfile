# Situation Monitor Development Orchestration
# Usage: just dev

# Default recipe - start everything
default: dev

# Log directory
logs_dir := "logs"

# Start all development servers
dev: infra
    @mkdir -p {{logs_dir}}
    @echo "Starting Feed Engine (port 3002)..."
    cd server && npm run dev > ../{{logs_dir}}/feed-engine.log 2>&1 &
    @echo "Starting Legacy Server (port 3001)..."
    cd server && npm run dev:legacy > ../{{logs_dir}}/legacy-server.log 2>&1 &
    @echo "Starting frontend server (port 8888)..."
    python3 -m http.server 8888 > {{logs_dir}}/frontend.log 2>&1 &
    @echo ""
    @echo "All servers started!"
    @echo "  Feed Engine:    http://localhost:3002"
    @echo "  Legacy Server:  http://localhost:3001"
    @echo "  Frontend:       http://localhost:8888"
    @echo ""
    @echo "Logs: {{logs_dir}}/"
    @echo "Run 'just logs' to tail all logs"
    @echo "Run 'just stop' to stop all servers"

# Start infrastructure only
infra:
    @echo "Starting Postgres and Redis..."
    cd server && docker-compose up -d

# Tail all logs
logs:
    tail -f {{logs_dir}}/*.log

# Stop all servers
stop:
    @echo "Stopping servers..."
    -pkill -f "tsx watch src/index.ts" || true
    -pkill -f "node --watch index.js" || true
    -pkill -f "python3 -m http.server 8888" || true
    @echo "Stopping infrastructure..."
    cd server && docker-compose down
    @echo "All stopped."

# Clean log files
clean:
    rm -rf {{logs_dir}}
    @echo "Logs cleaned."

# Check status of all services
status:
    @echo "=== Infrastructure ==="
    cd server && docker-compose ps
    @echo ""
    @echo "=== Servers ==="
    @pgrep -f "tsx watch src/index.ts" > /dev/null && echo "Feed Engine: running" || echo "Feed Engine: stopped"
    @pgrep -f "node --watch index.js" > /dev/null && echo "Legacy Server: running" || echo "Legacy Server: stopped"
    @pgrep -f "python3 -m http.server 8888" > /dev/null && echo "Frontend: running" || echo "Frontend: stopped"

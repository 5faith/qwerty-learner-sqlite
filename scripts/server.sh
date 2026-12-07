#!/usr/bin/env bash
# qwerty-learner 服务管理脚本（Node 服务同时托管前端静态资源与 SQLite API）
# 用法: ./scripts/server.sh {start|stop|restart|status}
# 可选环境变量:
#   PORT=3001             监听端口
#   DATA_DIR=./data       SQLite 数据目录
#   STATIC_DIR=./build    前端静态资源目录
#   BUILD=1               强制重新构建前端
#   SKIP_BUILD=1          跳过前端构建（需已有构建产物）

set -uo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR" || exit 1

PORT="${PORT:-3001}"
DATA_DIR="${DATA_DIR:-$APP_DIR/data}"
STATIC_DIR="${STATIC_DIR:-$APP_DIR/build}"
LOG_DIR="$APP_DIR/logs"
LOG_FILE="$LOG_DIR/server.log"
PID_FILE="$LOG_DIR/server.pid"

log() { echo "[server] $*"; }

health_ok() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1
  elif command -v wget >/dev/null 2>&1; then
    wget -q -T 2 -O /dev/null "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1
  else
    # 没有 curl/wget 时无法探测，交给调用方的进程存活判断
    return 0
  fi
}

# 读取 PID 文件；PID 文件缺失或进程已不存在时，按启动命令特征兜底查找
find_pid() {
  local pid=""
  if [ -f "$PID_FILE" ]; then
    pid="$(tr -d '[:space:]' < "$PID_FILE")"
  fi
  if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
    pid="$(pgrep -f "$APP_DIR/server/index.js" | head -n 1 || true)"
  fi
  echo "$pid"
}

start() {
  mkdir -p "$LOG_DIR" "$DATA_DIR"

  if ! command -v node >/dev/null 2>&1; then
    echo "[server] 未检测到 node，请先安装 Node.js (>=20)" >&2
    return 1
  fi

  # 已有实例在运行则退出，避免重复启动占用端口
  local old_pid
  old_pid="$(find_pid)"
  if [ -n "$old_pid" ]; then
    log "服务已在运行 (PID=$old_pid)，如需重启请执行 ./scripts/server.sh restart"
    return 0
  fi
  rm -f "$PID_FILE"

  # 首次启动时安装依赖；better-sqlite3 为原生模块，需在目标机器上编译
  if [ ! -d "$APP_DIR/node_modules" ]; then
    log "安装前端依赖..."
    npm install || return 1
  fi
  if [ ! -d "$APP_DIR/server/node_modules" ]; then
    log "安装后端依赖..."
    (cd "$APP_DIR/server" && npm install --omit=dev) || return 1
  fi

  # 默认只在缺少构建产物时构建，避免每次启动都耗时
  if [ "${BUILD:-0}" = "1" ] || { [ "${SKIP_BUILD:-0}" != "1" ] && [ ! -f "$STATIC_DIR/index.html" ]; }; then
    log "构建前端..."
    npm run build || return 1
  fi

  log "启动服务: PORT=$PORT DATA_DIR=$DATA_DIR STATIC_DIR=$STATIC_DIR"
  PORT="$PORT" DATA_DIR="$DATA_DIR" STATIC_DIR="$STATIC_DIR" \
    nohup node "$APP_DIR/server/index.js" >>"$LOG_FILE" 2>&1 &
  local new_pid=$!
  echo "$new_pid" > "$PID_FILE"

  # 最多等待约 15 秒确认服务就绪
  local ready=0
  for _ in $(seq 1 30); do
    if ! kill -0 "$new_pid" 2>/dev/null; then
      log "启动失败，最近日志:"
      tail -n 30 "$LOG_FILE"
      rm -f "$PID_FILE"
      return 1
    fi
    if health_ok; then
      ready=1
      break
    fi
    sleep 0.5
  done

  if [ "$ready" = "1" ]; then
    log "启动成功: http://127.0.0.1:$PORT (PID=$new_pid)"
  else
    log "进程已启动 (PID=$new_pid)，但健康检查未通过，请查看日志: $LOG_FILE"
  fi
  log "日志文件: $LOG_FILE"
}

stop() {
  local pid
  pid="$(find_pid)"

  if [ -z "$pid" ]; then
    log "服务未运行"
    rm -f "$PID_FILE"
    return 0
  fi

  log "停止服务 (PID=$pid)..."
  # 发送 SIGTERM，server 会先关闭 SQLite 连接再退出，避免数据文件损坏
  kill -TERM "$pid" 2>/dev/null || true

  for _ in $(seq 1 20); do
    if ! kill -0 "$pid" 2>/dev/null; then
      break
    fi
    sleep 0.5
  done

  if kill -0 "$pid" 2>/dev/null; then
    log "优雅退出超时，强制结束"
    kill -KILL "$pid" 2>/dev/null || true
  fi

  rm -f "$PID_FILE"
  log "服务已停止"
}

status() {
  local pid
  pid="$(find_pid)"

  if [ -z "$pid" ]; then
    log "服务未运行"
    return 1
  fi

  if health_ok; then
    log "服务运行中 (PID=$pid)，健康检查通过: http://127.0.0.1:$PORT/api/health"
  else
    log "进程存在 (PID=$pid)，但健康检查未通过，请查看日志: $LOG_FILE"
    return 1
  fi
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  restart)
    # 重启时端口/目录变量保持一致，stop 后立即 start
    stop
    start
    ;;
  status) status ;;
  *)
    echo "用法: $0 {start|stop|restart|status}" >&2
    exit 1
    ;;
esac

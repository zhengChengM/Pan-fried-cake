#!/bin/bash
# 抖音云启动脚本：平台固定从 /opt/application/run.sh 启动服务，且只允许监听 8000 端口。
set -e
cd /opt/application
exec uvicorn main:app --host 0.0.0.0 --port 8000

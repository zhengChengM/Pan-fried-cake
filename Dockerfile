# 抖音云托管部署入口：在仓库根目录执行 docker build 或直接用抖音云「代码仓库」部署。
# 环境变量：
#   DOUYIN_SECRET=你的小游戏 Secret（必填，才能用 code2session 换真实 openid）
#   DATABASE_URL=mysql+pymysql://user:pass@host:3306/db?charset=utf8mb4（不填则用容器内 SQLite）
#   AMAP_KEY=高德 Web 服务 key（不填则客户端降级手选省份）
FROM python:3.11-slim

WORKDIR /app

COPY server/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY server/ ./

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

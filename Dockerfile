# 抖音云托管部署入口：在仓库根目录执行 docker build 或直接用抖音云「代码仓库」部署。
# 环境变量：
#   DOUYIN_SECRET=你的小游戏 Secret（必填，才能用 code2session 换真实 openid）
#   DATABASE_URL=mysql+pymysql://user:pass@host:3306/db?charset=utf8mb4（不填则用容器内 SQLite）
#   AMAP_KEY=高德 Web 服务 key（不填则客户端降级手选省份）
# 基础镜像使用抖音云官方提供的大陆可访问镜像源，避免 Docker Hub 访问失败。
FROM public-cn-beijing.cr.volces.com/public/python:3.9.15

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY server/requirements.txt ./requirements.txt
# 使用国内 PyPI 镜像并加重试，避免构建机下载超时；清华源失败时回退阿里云
RUN pip install --no-cache-dir --retries 5 --timeout 60 -i https://pypi.tuna.tsinghua.edu.cn/simple -r requirements.txt \
    || pip install --no-cache-dir --retries 5 --timeout 60 -i https://mirrors.aliyun.com/pypi/simple -r requirements.txt

COPY server/ ./

EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]

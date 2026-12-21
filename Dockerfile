# 抖音云托管部署入口：在仓库根目录执行 docker build 或直接用抖音云「代码仓库」部署。
# 环境变量：
#   DOUYIN_SECRET=你的小游戏 Secret（必填，才能用 code2session 换真实 openid）
#   DATABASE_URL=mysql+pymysql://user:pass@host:3306/db?charset=utf8mb4（不填则用容器内 SQLite）
#   AMAP_KEY=高德 Web 服务 key（不填则客户端降级手选省份）
# 基础镜像使用抖音云官方提供的大陆可访问镜像源，避免 Docker Hub 访问失败。
FROM public-cn-beijing.cr.volces.com/public/python:3.9.15

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /opt/application

COPY server/requirements.txt ./requirements.txt
# 依赖 wheel 已随仓库提供，构建时完全不走 PyPI，规避云端构建机下载限速
COPY server/wheels/ /tmp/wheels/
RUN pip install --no-cache-dir --no-index --find-links=/tmp/wheels -r requirements.txt \
    && rm -rf /tmp/wheels

COPY server/*.py server/run.sh ./
RUN chmod a+x run.sh

EXPOSE 8000

# 抖音云固定读取 /opt/application/run.sh 启动服务
CMD ["/opt/application/run.sh"]

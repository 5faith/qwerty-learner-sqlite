FROM node:20 AS build

# 设置工作目录
WORKDIR /app

COPY package.json yarn.lock ./
RUN npm config set registry https://registry.npmmirror.com
# HUSKY=0 避免镜像内没有 .git 时 prepare 脚本失败
RUN HUSKY=0 npm install

COPY . .
RUN npm run build

# 安装后端依赖（better-sqlite3 为原生模块，在构建阶段完成编译/预编译下载）
WORKDIR /app/server
RUN npm install --omit=dev

# 运行时使用 Node 托管前端静态文件和 API
FROM node:20-slim

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5173
ENV DATA_DIR=/app/data
ENV STATIC_DIR=/app/build

COPY --from=build /app/server ./server
COPY --from=build /app/build ./build

EXPOSE 5173

CMD ["node", "server/index.js"]

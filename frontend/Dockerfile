# 1. ビルド環境
FROM node:20-bookworm-slim AS build-stage

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

# 2. 本番（配信）環境
FROM nginx:stable-alpine AS production-stage

# ビルドした静的ファイルをNginxのドキュメントルートへコピー
COPY --from=build-stage /app/dist /usr/share/nginx/html

# Nginx設定ファイルを適用
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]

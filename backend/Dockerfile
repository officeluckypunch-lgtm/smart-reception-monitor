FROM node:20-bookworm-slim

# noble(BLE用)のコンパイルに必要なパッケージとBluetooth関連ツールをインストール
RUN apt-get update && apt-get install -y \
    build-essential \
    pkg-config \
    libbluetooth-dev \
    libudev-dev \
    bluetooth \
    bluez \
    python3 \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./

# node-gyp等を使ったネイティブモジュールのビルドに対応しつつインストール
RUN npm install

# アプリケーションソースをコピー
COPY src/ ./src/

# ポートの公開
EXPOSE 3000

# バックエンド起動
CMD ["npm", "start"]

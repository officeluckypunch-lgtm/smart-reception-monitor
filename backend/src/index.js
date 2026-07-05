require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const apiServer = require('./api_server');
const websocket = require('./websocket');
const bleScanner = require('./ble_scanner');
const recorder = require('./recorder');

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 3000;

// CORS のグローバル許可
app.use(cors());

// JSONパーサー
app.use(express.json());

// APIルートの割り当て
app.use('/api', apiServer);

// 開発環境用のヘルパー: uploads ディレクトリを静的配信
const MEDIA_DIR = process.env.MEDIA_DIR || path.join(__dirname, '../../volumes/media');
app.use('/media', express.static(MEDIA_DIR));

// WebSocketサーバーの初期化
websocket.init(server);

// 録画機能の初期化
recorder.init();

// BLEスキャナーの起動
bleScanner.start((eventData) => {
  // BLEまたは擬似検知時にフロントへ「motion-detected」をWebSocketで一斉配信
  websocket.broadcast('motion-detected', eventData);
  // 自動録画を開始
  recorder.startRecording();
});

// 静的ファイルのフロントエンド統合 (Docker環境外や、直接起動した際のフォールバック)
const frontendDist = path.join(__dirname, '../../frontend/dist');
if (require('fs').existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// サーバー起動
server.listen(PORT, () => {
  console.log('==================================================');
  console.log(`[Server] 受付モニタリングシステム 起動完了`);
  console.log(`[Server] ローカルAPI: http://localhost:${PORT}`);
  console.log(`[Server] BLE 動作モード: ${bleScanner.isMockMode() ? '擬似(MOCK)' : '実機スキャン(BLE)'}`);
  console.log('==================================================');
});

// エラー時のシグナル処理
process.on('SIGTERM', () => {
  console.log('SIGTERMを受信。サーバーを終了します。');
  server.close(() => {
    process.exit(0);
  });
});

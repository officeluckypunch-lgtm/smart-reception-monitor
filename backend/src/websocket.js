const { WebSocketServer } = require('ws');

let wss = null;

function init(server) {
  wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    console.log('[WebSocket] クライアントが接続しました。現在接続数:', wss.clients.size);

    // 接続時に現在の接続ステータスを送信
    ws.send(JSON.stringify({
      type: 'connection-success',
      data: { clientsCount: wss.clients.size }
    }));

    ws.on('close', () => {
      console.log('[WebSocket] クライアントが切断しました。現在接続数:', wss.clients.size);
    });

    ws.on('error', (error) => {
      console.error('[WebSocket] エラー:', error);
    });
  });

  return wss;
}

// 全ての接続済みクライアントへメッセージを送信する関数
function broadcast(type, data) {
  if (!wss) {
    console.warn('[WebSocket] サーバーが初期化されていません。ブロードキャストをスキップします。');
    return;
  }

  const payload = JSON.stringify({ type, data });
  let count = 0;

  wss.clients.forEach((client) => {
    if (client.readyState === 1) { // 1 = OPEN
      client.send(payload);
      count++;
    }
  });

  console.log(`[WebSocket] イベント '${type}' を ${count} 台のクライアントへ配信しました。`);
}

module.exports = {
  init,
  broadcast
};

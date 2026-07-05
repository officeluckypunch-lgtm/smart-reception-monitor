import { ref, computed, nextTick } from 'vue';

// 共通の状態定義
export const wsConnected = ref(false);
export const mediaFiles = ref([]);
export const settings = ref({
  playlist: [],
  timeoutSeconds: 30
});
export const bleStatus = ref({
  isMock: true,
  targetMac: '未設定',
  testVideoUrl: 'https://www.pexels.com/ja-jp/search/videos/'
});

// 検知表示状態
export const cameraActive = ref(false);
export const triggerSource = ref('');
export const countdownPercentage = ref(100);
export const systemLogs = ref([]);
export const showMockCameraFeed = ref(true);

// API/WebSocket URL定義
export const API_BASE = `http://${window.location.hostname}:3000/api`;
export const WS_URL = `ws://${window.location.hostname}:3000/ws`;

// ログ出力関数
export function addLog(message, type = 'info') {
  const now = new Date();
  const timeStr = now.toTimeString().split(' ')[0];
  systemLogs.value.push({
    time: timeStr,
    message,
    type
  });
  
  if (systemLogs.value.length > 50) {
    systemLogs.value.shift();
  }

  // ログスクロール用のイベント発火などの代わりに、コンポーネント側で自動スクロールさせます
}

export function clearLogs() {
  systemLogs.value = [];
}

// 日時フォーマット
export function formatDate(dateStr) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}/${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getDate().toString().padStart(2, '0')} ${d.toTimeString().split(' ')[0]}`;
}

// ファイルサイズフォーマット
export function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// メディアの種類判定
export function isMediaVideo(fileName) {
  if (!fileName) return false;
  const ext = fileName.split('.').pop().toLowerCase();
  return ['mp4', 'webm', 'ogg'].includes(ext);
}

// メディアの絶対URL取得
export function getMediaUrl(fileName) {
  if (window.location.port === '8080' || window.location.port === '80') {
    return `/media/${fileName}`;
  }
  return `http://${window.location.hostname}:3000/media/${fileName}`;
}

// プレイリスト同期API
export async function fetchSettings() {
  try {
    const res = await fetch(`${API_BASE}/settings`);
    if (!res.ok) throw new Error('設定の取得に失敗しました');
    const data = await res.json();
    settings.value = data;
    addLog(`設定ロード完了: プレイリスト項目数=${data.playlist ? data.playlist.length : 0}, 復帰時間=${data.timeoutSeconds}秒`);
  } catch (error) {
    addLog(`設定取得エラー: ${error.message}`, 'error');
  }
}

export async function fetchMediaFiles() {
  try {
    const res = await fetch(`${API_BASE}/media-files`);
    if (!res.ok) throw new Error('メディア一覧の取得に失敗しました');
    mediaFiles.value = await res.json();
  } catch (error) {
    addLog(`メディア一覧取得エラー: ${error.message}`, 'error');
  }
}

export async function fetchBleStatus() {
  try {
    const res = await fetch(`${API_BASE}/ble-status`);
    if (!res.ok) throw new Error('BLE状態の取得に失敗しました');
    bleStatus.value = await res.json();
  } catch (error) {
    addLog(`BLE状態確認エラー: ${error.message}`, 'error');
  }
}

export async function savePlaylist() {
  try {
    const res = await fetch(`${API_BASE}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playlist: settings.value.playlist
      })
    });
    if (!res.ok) throw new Error('プレイリストの保存に失敗しました');
    addLog('プレイリスト設定を更新・保存しました。');
  } catch (error) {
    addLog(`設定保存エラー: ${error.message}`, 'error');
  }
}

export async function saveSettings() {
  try {
    const res = await fetch(`${API_BASE}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timeoutSeconds: settings.value.timeoutSeconds
      })
    });
    if (!res.ok) throw new Error('設定の保存に失敗しました');
    addLog(`パラメータ更新成功: 自動復帰秒数 = ${settings.value.timeoutSeconds}秒`);
  } catch (error) {
    addLog(`設定保存エラー: ${error.message}`, 'error');
  }
}

export async function deleteMedia(fileName) {
  if (!confirm(`本当に「${fileName}」を削除しますか？`)) return;
  
  try {
    const res = await fetch(`${API_BASE}/media-files/${fileName}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('ファイル削除に失敗しました');
    addLog(`ファイルを削除しました: ${fileName}`);
    fetchMediaFiles();
  } catch (error) {
    addLog(`ファイル削除エラー: ${error.message}`, 'error');
  }
}

export async function triggerMockSensor() {
  try {
    const res = await fetch(`${API_BASE}/mock/trigger`, { method: 'POST' });
    if (!res.ok) throw new Error('テスト検知信号送信エラー');
    addLog('管理画面からテスト検知イベントをバックエンドにリクエストしました。');
  } catch (error) {
    addLog(`テスト検知信号送信に失敗しました: ${error.message}`, 'error');
  }
}

// WebSocket 接続管理
let ws = null;
export function connectWebSocket(onMotionDetected, onConfigUpdated) {
  addLog('WebSocket 接続を開始します...');
  ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    wsConnected.value = true;
    addLog('WebSocket サーバーと接続しました。リアルタイム監視中。', 'highlight');
  };

  ws.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data);
      const { type, data } = message;
      
      if (type === 'motion-detected') {
        addLog(`動体検知シグナル受信 (${data.source})`, 'highlight');
        if (onMotionDetected) onMotionDetected(data.source);
      } else if (type === 'config-updated') {
        addLog('システム設定が更新されました。');
        settings.value = data;
        if (onConfigUpdated) onConfigUpdated(data);
      }
    } catch (e) {
      console.error('WS メッセージ解析エラー:', e);
    }
  };

  ws.onclose = () => {
    wsConnected.value = false;
    addLog('WebSocket サーバーから切断されました。5秒後に再接続します。', 'error');
    setTimeout(() => connectWebSocket(onMotionDetected, onConfigUpdated), 5000);
  };

  ws.onerror = (err) => {
    wsConnected.value = false;
    console.error('WS 接続エラー:', err);
  };
}

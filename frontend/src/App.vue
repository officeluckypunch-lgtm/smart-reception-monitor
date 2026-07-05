<template>
  <component :is="currentView" />
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import SignageView from './views/SignageView.vue';
import AdminView from './views/AdminView.vue';
import { 
  fetchSettings, 
  fetchMediaFiles, 
  fetchBleStatus, 
  connectWebSocket,
  cameraActive,
  triggerSource,
  countdownPercentage,
  settings,
  addLog
} from './store/state';

// ハッシュ変更監視による簡易ルーティング
const currentHash = ref(window.location.hash);

function handleHashChange() {
  currentHash.value = window.location.hash;
}

const currentView = computed(() => {
  return currentHash.value === '#admin' ? AdminView : SignageView;
});

// カウントダウン用のタイマー定義
// 常にマウントされているApp.vueで管理することで、タブ切替や画面再読込（ハッシュ遷移）が生じてもタイマー状態を安全に維持します
let countdownTimer = null;
let countdownInterval = null;
let countdownRemaining = 0;

function triggerCameraOverlay(source) {
  triggerSource.value = source;
  cameraActive.value = true;

  // タイムアウト時間を設定値から算出
  countdownRemaining = settings.value.timeoutSeconds * 1000;
  countdownPercentage.value = 100;

  // 既存のタイマーをリセット（センサーの追加検知に対応）
  if (countdownTimer) clearTimeout(countdownTimer);
  if (countdownInterval) clearInterval(countdownInterval);

  const totalDuration = countdownRemaining;
  const step = 100;
  
  countdownInterval = setInterval(() => {
    countdownRemaining -= step;
    countdownPercentage.value = Math.max(0, (countdownRemaining / totalDuration) * 100);
    
    if (countdownRemaining <= 0) {
      clearInterval(countdownInterval);
    }
  }, step);

  countdownTimer = setTimeout(() => {
    cameraActive.value = false;
    addLog('動体検知の表示時間が終了しました。通常表示に復帰します。');
  }, totalDuration);
}

// キーボードの Escape キーでハッシュ切り替え（開発者デバッグ用）
function handleKeyDown(e) {
  if (e.key === 'Escape' || e.key === 'Esc') {
    if (window.location.hash === '#admin') {
      window.location.hash = '';
    } else {
      window.location.hash = 'admin';
    }
  }
}

onMounted(() => {
  // 初期データの取得
  fetchSettings();
  fetchMediaFiles();
  fetchBleStatus();

  // WebSocket 接続開始 (動体検知時に5秒遅延して triggerCameraOverlay を実行)
  connectWebSocket((source) => {
    setTimeout(() => {
      triggerCameraOverlay(source);
    }, 5000);
  });

  // イベント監視を開始
  window.addEventListener('hashchange', handleHashChange);
  window.addEventListener('keydown', handleKeyDown);

  addLog('システムがロードされました。');
});

onUnmounted(() => {
  if (countdownTimer) clearTimeout(countdownTimer);
  if (countdownInterval) clearInterval(countdownInterval);
  window.removeEventListener('hashchange', handleHashChange);
  window.removeEventListener('keydown', handleKeyDown);
});
</script>

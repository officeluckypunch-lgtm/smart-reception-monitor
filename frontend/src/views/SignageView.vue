<template>
  <div 
    class="signage-viewport"
    :class="{ 'camera-active': cameraActive }"
  >
    <!-- 通常モード: プレイリストループ再生 -->
    <template v-if="activeMediaUrl">
      <!-- ビデオ要素 (※1本のみならループ、複数なら再生終了時に次へ) -->
      <video 
        v-if="isMediaVideo(activeMediaItem.name)" 
        :key="'video-' + activeMediaUrl"
        class="signage-loop-media" 
        :src="activeMediaUrl"
        autoplay 
        muted 
        playsinline
        :loop="activePlaylist.length === 1"
        @timeupdate="onVideoTimeUpdate"
        @ended="playNext"
      ></video>
      <!-- 画像要素 -->
      <img 
        v-else 
        :key="'image-' + activeMediaUrl"
        class="signage-loop-media" 
        :src="activeMediaUrl"
        alt="Signage Content" 
      />

      <!-- 暗転フェード用オーバーレイ (動画切り替え時に静止画化するのを隠す、かつ切り替え時のローディングチラつきを抑える) -->
      <div 
        class="media-fade-overlay" 
        :class="{ 'fading': isFading }"
      ></div>
    </template>

    <!-- メディア未設定時の警告表示 -->
    <div v-else class="glass-panel no-media-alert">
      <AlertTriangle class="upload-icon" style="color: var(--warning);" />
      <h2 class="alert-headline">再生メディアが設定されていません</h2>
      <p class="alert-subtext">
        管理画面（URL末尾に #admin を付与）にアクセスし、再生する画像または動画ファイルをアップロードして「再生有効」に設定してください。
      </p>
    </div>

    <!-- 検知モード: 受付カメラ映像オーバーレイ -->
    <div class="camera-overlay" :class="{ active: cameraActive }">
      <div class="camera-container">
        <!-- WebRTC(WHEP) プレイヤー -->
        <video 
          ref="cameraVideoRef"
          class="camera-video"
          autoplay
          muted
          playsinline
          v-show="!showMockCameraFeed"
          @loadeddata="onVideoReady"
        ></video>

        <div v-if="showMockCameraFeed" class="mock-feed-graphics" style="position: absolute; inset: 0; background: radial-gradient(circle, #1a1a2e 0%, #080710 100%); display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: -1;">
          <div style="font-size: 5rem; animation: pulse-hud 2s infinite;">📹</div>
          <div style="font-size: 1.5rem; font-weight: bold; margin-top: 1rem; color: var(--secondary-color);">EZVIZ C6N - リアルタイム中継</div>
          <div style="font-family: monospace; font-size: 0.9rem; opacity: 0.6; margin-top: 0.5rem; display: flex; align-items: center; gap: 8px;">
            <span class="status-dot" style="background: var(--warning); box-shadow: 0 0 8px var(--warning); animation: none;"></span>
            RTSP STREAM STANDBY
          </div>
          <!-- アニメーションスキャンライン -->
          <div class="scanline" style="position: absolute; width: 100%; height: 4px; background: rgba(6, 182, 212, 0.15); animation: scan 6s linear infinite; top: 0;"></div>
        </div>

        <!-- 復帰までのカウントダウンプログレスバー -->
        <div class="camera-countdown" :style="{ width: `${countdownPercentage}%` }"></div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { AlertTriangle } from 'lucide-vue-next';
import { 
  settings, 
  cameraActive, 
  triggerSource, 
  countdownPercentage, 
  showMockCameraFeed, 
  isMediaVideo, 
  getMediaUrl, 
  addLog,
  API_BASE
} from '../store/state';

// タイムスタンプとループ状態
const currentTimestamp = ref('');
let timeInterval = null;

const currentPlayIndex = ref(0);
const imagePlayTimer = ref(null);
const cameraVideoRef = ref(null);

let rtcPeerConnection = null;

// --- プレイリスト再生制御 ---

const activePlaylist = computed(() => {
  if (!settings.value.playlist) return [];
  const currentHour = new Date().getHours();
  
  let list = settings.value.playlist.filter(item => {
    if (!item.enabled) return false;
    const start = item.startHour !== undefined ? item.startHour : 0;
    const end = item.endHour !== undefined ? item.endHour : 24;
    
    if (start < end) {
      return currentHour >= start && currentHour < end;
    } else {
      return currentHour >= start || currentHour < end;
    }
  });

  if (list.length === 0) {
    list = settings.value.playlist.filter(item => item.enabled);
  }
  return list;
});

const activeMediaItem = computed(() => {
  if (activePlaylist.value.length === 0) return null;
  if (currentPlayIndex.value >= activePlaylist.value.length) {
    currentPlayIndex.value = 0;
  }
  return activePlaylist.value[currentPlayIndex.value];
});

const activeMediaUrl = computed(() => {
  return activeMediaItem.value ? getMediaUrl(activeMediaItem.value.name) : null;
});

const FADE_DURATION = 400; // ms (style.css の transition 0.4s と同期)
const isFading = ref(false);
let isTransitioning = false; // トランジション進行中フラグ

function onVideoTimeUpdate(event) {
  // 1本のみループ再生の場合はカスタムフェードトランジションを行わない
  if (activePlaylist.value.length <= 1) return;

  const video = event.target;
  const timeLeft = video.duration - video.currentTime;
  const fadeThreshold = FADE_DURATION / 1000; // 0.4秒

  // 残り時間がフェード時間以下かつ、まだトランジションを開始していない場合にフェードインをトリガー
  if (timeLeft > 0 && timeLeft <= fadeThreshold && !isTransitioning) {
    triggerTransition();
  }
}

function triggerTransition() {
  if (isTransitioning) return;
  isTransitioning = true;
  isFading.value = true; // 暗転開始 (動画は再生中のまま画面が黒くなっていく)

  // 暗転が完了したタイミング（400ms後）で次の動画へ切り替える
  setTimeout(() => {
    currentPlayIndex.value = (currentPlayIndex.value + 1) % activePlaylist.value.length;
    resetImageTimer();

    // 切り替え直後に一瞬（50ms）待ってからフェードアウト（明転）開始
    // これにより新しい動画の初期読み込みラグ（黒画面や最初の静止フレーム）を完全に隠蔽する
    nextTick(() => {
      setTimeout(() => {
        isFading.value = false;
        
        // フェードアウトアニメーションの完了を待ってトランジションフラグをクリア
        setTimeout(() => {
          isTransitioning = false;
        }, FADE_DURATION);
      }, 50);
    });
  }, FADE_DURATION);
}

function playNext() {
  // 画像から動画、あるいは timeupdate が何らかの理由で検知できなかった場合のフォールバック
  if (isTransitioning) return;
  
  if (activePlaylist.value.length <= 1) {
    currentPlayIndex.value = 0;
    resetImageTimer();
    return;
  }
  
  triggerTransition();
}

function resetImageTimer() {
  if (imagePlayTimer.value) {
    clearTimeout(imagePlayTimer.value);
    imagePlayTimer.value = null;
  }
  
  const currentItem = activeMediaItem.value;
  if (currentItem && !isMediaVideo(currentItem.name)) {
    imagePlayTimer.value = setTimeout(() => {
      playNext();
    }, 10000); // 静止画は10秒ループ
  }
}

// --- WebRTC (WHEP) カメラストリーミング制御 ---

async function startCameraStream() {
  showMockCameraFeed.value = true; // 映像の最初のフレームがロードされるまで待機画面を表示
  
  if (!cameraVideoRef.value) {
    return;
  }

  try {
    const whepUrl = `http://${window.location.hostname}:8889/cam/whep`;
    addLog(`[WebRTC] WHEP接続試行中...: ${whepUrl}`);

    rtcPeerConnection = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    rtcPeerConnection.ontrack = (event) => {
      if (cameraVideoRef.value && event.streams[0]) {
        cameraVideoRef.value.srcObject = event.streams[0];
        addLog('[WebRTC] カメラストリームを検出、描画を開始しました。', 'highlight');
      }
    };

    rtcPeerConnection.oniceconnectionstatechange = () => {
      addLog(`[WebRTC] ICE状態変化: ${rtcPeerConnection.iceConnectionState}`);
      if (rtcPeerConnection.iceConnectionState === 'failed' || rtcPeerConnection.iceConnectionState === 'disconnected') {
        addLog('[WebRTC] WebRTC接続が切断されました。待機画面に切り替えます。', 'error');
        showMockCameraFeed.value = true;
      }
    };

    rtcPeerConnection.addTransceiver('video', { direction: 'recvonly' });

    const offer = await rtcPeerConnection.createOffer();
    await rtcPeerConnection.setLocalDescription(offer);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    const response = await fetch(whepUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp' },
      body: offer.sdp,
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`WHEPサーバーがエラーを返しました: ${response.status}`);
    }

    const answerSdp = await response.text();
    await rtcPeerConnection.setRemoteDescription(new RTCSessionDescription({
      type: 'answer',
      sdp: answerSdp
    }));

    addLog('[WebRTC] WHEP シグナリング成功。接続完了。');

  } catch (error) {
    console.error('WebRTC接続失敗:', error);
    addLog(`[WebRTC] カメラ映像の接続に失敗しました: ${error.message} (カメラ未接続のため待機画面を表示します)`, 'warning');
    showMockCameraFeed.value = true;
    if (cameraVideoRef.value) {
      cameraVideoRef.value.srcObject = null;
    }
  }
}

function onVideoReady() {
  addLog('[WebRTC] カメラ映像の最初のフレームがロードされました。表示を開始します。', 'highlight');
  showMockCameraFeed.value = false;
}

function stopCameraStream() {
  if (rtcPeerConnection) {
    addLog('[WebRTC] ストリームを切断しました。');
    rtcPeerConnection.close();
    rtcPeerConnection = null;
  }
  if (cameraVideoRef.value) {
    cameraVideoRef.value.srcObject = null;
  }
  showMockCameraFeed.value = true; // 次回の検知時に備えて待機画面にリセット
}

// 監視設定
watch(() => activeMediaItem.value, () => {
  resetImageTimer();
});

watch(() => cameraActive.value, (isActive) => {
  if (isActive) {
    startCameraStream();
  } else {
    stopCameraStream();
  }
});

// ライフサイクル
onMounted(() => {
  // 現在時刻の更新ループ
  timeInterval = setInterval(() => {
    const d = new Date();
    currentTimestamp.value = `${d.getFullYear()}/${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getDate().toString().padStart(2, '0')} ${d.toTimeString().split(' ')[0]}`;
  }, 1000);

  // 初期化タイマー始動
  resetImageTimer();

  // 初期マウント時にすでに検知状態ならストリーム起動
  if (cameraActive.value) {
    startCameraStream();
  }
});

onUnmounted(() => {
  clearInterval(timeInterval);
  if (imagePlayTimer.value) {
    clearTimeout(imagePlayTimer.value);
  }
  stopCameraStream();
});
</script>

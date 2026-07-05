<template>
  <div class="glass-panel log-panel">
    <div class="log-header">
      <span>リアルタイムイベントログ</span>
      <button class="clear-logs-btn" @click="clearLogs">ログ消去</button>
    </div>
    <div class="log-body" ref="logBodyRef">
      <div 
        v-for="(log, idx) in systemLogs" 
        :key="idx" 
        class="log-entry"
        :class="log.type"
      >
        <span class="log-timestamp">[{{ log.time }}]</span>
        <span class="log-msg">{{ log.message }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick, onMounted } from 'vue';
import { systemLogs, clearLogs } from '../store/state';

const logBodyRef = ref(null);

// ログが追加されたら一番下まで自動スクロール
function scrollToBottom() {
  nextTick(() => {
    if (logBodyRef.value) {
      logBodyRef.value.scrollTop = logBodyRef.value.scrollHeight;
    }
  });
}

// ログの長さが変わったらスクロール
watch(() => systemLogs.value.length, () => {
  scrollToBottom();
});

onMounted(() => {
  scrollToBottom();
});
</script>

<template>
  <div class="panel-section">
    <!-- 構成設定 -->
    <div class="glass-panel control-card">
      <h2 class="panel-title">
        <Sliders class="panel-icon" />
      </h2>
      
      <div class="form-group">
        <label>センサー検知後にメディア表示へ復帰するまでのLIVE持続時間</label>
        <div class="slider-wrapper">
          <input 
            type="range" 
            min="5" 
            max="120" 
            v-model="settings.timeoutSeconds" 
            class="custom-range"
            @change="saveSettings"
          />
          <span class="slider-value">{{ settings.timeoutSeconds }}秒</span>
        </div>
      </div>
    </div>

    <!-- 診断テストツール -->
    <div class="glass-panel control-card">
      <h2 class="panel-title">
        <Activity class="panel-icon" />
      </h2>
      
      <p style="font-size: 0.85rem; color: var(--text-secondary); line-height: 1.5;">
        手動でテスト信号を送信し、画面の切り替え動作を確認できます。
      </p>

      <button class="btn btn-primary" @click="triggerMockSensor">
        <Radio class="btn-icon" />
        テスト検知を送信
      </button>
      
      <a 
        :href="bleStatus.testVideoUrl" 
        target="_blank" 
        rel="noopener noreferrer" 
        class="btn btn-outline" 
        style="text-decoration: none;"
      >
        <ExternalLink class="btn-icon" />
        フリー動画素材を探す
      </a>
    </div>
  </div>
</template>

<script setup>
import { 
  Sliders, 
  Activity, 
  Radio, 
  ExternalLink 
} from 'lucide-vue-next';
import { 
  settings, 
  saveSettings, 
  triggerMockSensor,
  bleStatus
} from '../store/state';
</script>

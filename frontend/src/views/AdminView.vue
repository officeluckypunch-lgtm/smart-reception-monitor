<template>
  <div class="admin-view-wrapper">
    <!-- 管理用ヘッダー -->
    <header class="app-header">
      <div class="brand">
        <MonitorPlay class="brand-icon" />
      </div>
    </header>

    <!-- メインダッシュボード -->
    <main class="dashboard-content">
      <!-- 左ペイン: メディア管理（アップロード & プレイリストテーブル） -->
      <MediaManager style="flex: 1;" />

      <!-- 右ペイン: 動作設定 & ログ -->
      <div class="panel-section">
        <SettingsPanel />
        <LogPanel />
      </div>
    </main>
  </div>
</template>

<script setup>
import { MonitorPlay } from 'lucide-vue-next';
import { wsConnected, bleStatus } from '../store/state';
import MediaManager from '../components/MediaManager.vue';
import SettingsPanel from '../components/SettingsPanel.vue';
import LogPanel from '../components/LogPanel.vue';
</script>

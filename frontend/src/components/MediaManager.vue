<template>
  <div class="panel-section">
    <!-- メディアのアップロード -->
    <div class="glass-panel control-card">
      <h2 class="panel-title">
        <Upload class="panel-icon" />
      </h2>
      <div 
        class="dropzone"
        :class="{ dragover: isDragOver }"
        @dragover.prevent="onDragOver"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop"
        @click="triggerFileInput"
      >
        <input 
          type="file" 
          ref="fileInputRef" 
          style="display: none;" 
          accept="image/*,video/*"
          @change="onFileSelected"
        />
        <UploadCloud class="upload-icon" />
        <div>
          <p>ファイルを選択するか、ここにドラッグ＆ドロップします</p>
          <span>対応フォーマット: JPG, PNG, GIF, MP4, WebM (最大 200MB)</span>
        </div>
      </div>
    </div>

    <!-- アップロード済みファイル一覧 -->
    <div class="glass-panel control-card" style="flex: 1;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; flex-wrap: wrap; gap: 1rem;">
        <h2 class="panel-title" style="margin: 0;">
          <Database class="panel-icon" />
        </h2>
        <!-- フィルターボタン -->
        <div class="nav-tabs" style="background: rgba(255, 255, 255, 0.02); border: 1px solid var(--border-color); padding: 2px; border-radius: 8px; display: flex; gap: 2px;">
          <button 
            type="button" 
            class="tab-btn" 
            :class="{ active: activeFilter === 'all' }"
            @click="activeFilter = 'all'"
            style="font-size: 0.8rem; padding: 6px 12px; border-radius: 6px;"
          >
            すべて ({{ mediaFiles.length }})
          </button>
          <button 
            type="button" 
            class="tab-btn" 
            :class="{ active: activeFilter === 'current' }"
            @click="activeFilter = 'current'"
            style="font-size: 0.8rem; padding: 6px 12px; border-radius: 6px; display: flex; align-items: center; gap: 6px;"
          >
            <span 
              class="status-dot online" 
              style="width: 6px; height: 6px; animation: none;"
              v-if="currentPlayMediaFiles.length > 0"
            ></span>
            現在再生中 ({{ currentPlayMediaFiles.length }})
          </button>
        </div>
      </div>
      
      <div v-if="mediaFiles.length === 0" style="text-align: center; padding: 2rem; color: var(--text-muted);">
        アップロードされたファイルはありません。
      </div>
      
      <div v-else-if="filteredMediaFiles.length === 0" style="text-align: center; padding: 3rem 2rem; color: var(--text-muted);">
        現在この時間帯に再生スケジュールされているメディアはありません。
      </div>
      
      <div v-else class="media-list-container">
        <table class="media-table">
          <thead>
            <tr>
              <th style="width: 80px; text-align: center;">再生有効</th>
              <th>ファイル名</th>
              <th style="width: 180px;">再生時間帯</th>
              <th>サイズ</th>
              <th style="width: 80px; text-align: center;">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr 
              v-for="file in filteredMediaFiles" 
              :key="file.name"
              class="media-row"
            >
              <td style="text-align: center; vertical-align: middle;">
                <input 
                  type="checkbox" 
                  :checked="isEnabled(file.name)"
                  @change="toggleMediaEnabled(file.name)"
                  style="width: 18px; height: 18px; cursor: pointer; accent-color: var(--primary-color);"
                />
              </td>
              <td class="media-preview-cell">
                <div class="media-thumbnail-wrapper">
                  <img v-if="!isMediaVideo(file.name)" :src="getMediaUrl(file.name)" class="media-thumb" />
                  <video 
                    v-else 
                    :src="getMediaUrl(file.name)" 
                    class="media-thumb" 
                    preload="metadata" 
                    muted 
                    playsinline
                  ></video>
                </div>
                <div>
                  <div class="media-name" :title="file.name">{{ file.name }}</div>
                  <div class="media-meta">アップロード: {{ formatDate(file.createdAt) }}</div>
                </div>
              </td>
              <td>
                <div style="display: flex; align-items: center; gap: 4px;">
                  <select :value="getStartHour(file.name)" @change="updateStartHour(file.name, parseInt($event.target.value, 10))" class="time-select">
                    <option v-for="h in 24" :key="h-1" :value="h-1">{{ (h-1).toString().padStart(2, '0') }}:00</option>
                  </select>
                  <span style="opacity: 0.5;">〜</span>
                  <select :value="getEndHour(file.name)" @change="updateEndHour(file.name, parseInt($event.target.value, 10))" class="time-select">
                    <option v-for="h in 24" :key="h" :value="h">{{ h.toString().padStart(2, '0') }}:00</option>
                  </select>
                </div>
              </td>
              <td>{{ formatBytes(file.size) }}</td>
              <td style="text-align: center;">
                <button class="action-btn" title="このファイルを削除" @click="handleDelete(file.name)">
                  <Trash2 class="delete-icon" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { Upload, Database, UploadCloud, Video, Trash2 } from 'lucide-vue-next';
import { mediaFiles, settings, getMediaUrl, formatDate, formatBytes, isMediaVideo, savePlaylist, API_BASE, fetchMediaFiles, addLog } from '../store/state';

const activeFilter = ref('all');
const fileInputRef = ref(null);
const isDragOver = ref(false);

// プレイリストのイミュータブル更新（元オブジェクトを直接変更しないでVueのreactivityを確実に発火）
function updatePlaylistItem(fileName, patch) {
  if (!settings.value?.playlist) return;
  settings.value = {
    ...settings.value,
    playlist: settings.value.playlist.map(item =>
      item.name === fileName ? { ...item, ...patch } : item
    )
  };
  savePlaylist();
}

// playlistMap computed 経由でリアクティブ追跡
const playlistMap = computed(() => {
  const map = {};
  settings.value?.playlist?.forEach(item => { map[item.name] = item; });
  return map;
});

function isEnabled(fileName) {
  return playlistMap.value[fileName]?.enabled ?? false;
}
function getStartHour(fileName) {
  return playlistMap.value[fileName]?.startHour ?? 0;
}
function getEndHour(fileName) {
  return playlistMap.value[fileName]?.endHour ?? 24;
}

// 現在再生中フィルター
const currentPlayMediaFiles = computed(() => {
  if (!settings.value?.playlist) return [];
  const currentHour = new Date().getHours();
  let activeNames = settings.value.playlist
    .filter(item => {
      if (!item.enabled) return false;
      const start = item.startHour ?? 0;
      const end = item.endHour ?? 24;
      return start < end ? currentHour >= start && currentHour < end : currentHour >= start || currentHour < end;
    })
    .map(item => item.name);
  if (activeNames.length === 0) {
    activeNames = settings.value.playlist.filter(item => item.enabled).map(item => item.name);
  }
  return mediaFiles.value.filter(file => activeNames.includes(file.name));
});

const filteredMediaFiles = computed(() => {
  const list = activeFilter.value === 'all' ? [...mediaFiles.value] : [...currentPlayMediaFiles.value];
  return list.sort((a, b) => {
    const startA = playlistMap.value[a.name]?.startHour ?? 0;
    const startB = playlistMap.value[b.name]?.startHour ?? 0;
    return startA - startB;
  });
});

// アクション
function toggleMediaEnabled(fileName) {
  const current = playlistMap.value[fileName];
  if (current !== undefined) updatePlaylistItem(fileName, { enabled: !current.enabled });
}
function updateStartHour(fileName, hour) { updatePlaylistItem(fileName, { startHour: hour }); }
function updateEndHour(fileName, hour) { updatePlaylistItem(fileName, { endHour: hour }); }

async function handleDelete(fileName) {
  if (!confirm(`本当に「${fileName}」を削除しますか？`)) return;
  try {
    const res = await fetch(`${API_BASE}/media-files/${encodeURIComponent(fileName)}`, { method: 'DELETE' });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || 'ファイル削除に失敗しました');
    }
    addLog(`ファイルを削除しました: ${fileName}`);
    await fetchMediaFiles();
  } catch (error) {
    addLog(`ファイル削除エラー: ${error.message}`, 'error');
    alert(error.message);
  }
}

const triggerFileInput = () => { fileInputRef.value?.click(); };
const onFileSelected = (e) => {
  if (e.target.files.length > 0) uploadFile(e.target.files[0]);
  e.target.value = '';
};
const onDragOver = () => { isDragOver.value = true; };
const onDragLeave = () => { isDragOver.value = false; };
const onDrop = (e) => {
  isDragOver.value = false;
  if (e.dataTransfer.files.length > 0) uploadFile(e.dataTransfer.files[0]);
};

async function uploadFile(file) {
  addLog(`アップロード開始: ${file.name} (${formatBytes(file.size)})`);
  const formData = new FormData();
  formData.append('file', file);
  try {
    const res = await fetch(`${API_BASE}/media-upload`, { method: 'POST', body: formData });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || 'アップロードに失敗しました');
    }
    addLog(`アップロード完了: ${file.name}`, 'highlight');
    await fetchMediaFiles();
  } catch (error) {
    addLog(`アップロード失敗: ${error.message}`, 'error');
    alert(error.message);
  }
}
</script>

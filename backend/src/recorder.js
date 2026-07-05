const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const RECORDING_ENABLED = process.env.RECORDING_ENABLED === 'true';
const RECORDING_DIR = process.env.RECORDING_DIR || path.join(__dirname, '../../volumes/recordings');
const RECORDING_DURATION = parseInt(process.env.RECORDING_DURATION_SECONDS || '60', 10);
const RECORDING_MAX_SIZE_GB = parseFloat(process.env.RECORDING_MAX_SIZE_GB || '50');
const CAMERA_RTSP_URL = process.env.CAMERA_RTSP_URL;

let isRecording = false;
let currentRecordProcess = null;
let hasFfmpeg = false;

function init() {
  if (!RECORDING_ENABLED) {
    console.log('[Recorder] 録画機能は無効化されています。(.env の RECORDING_ENABLED=true で有効化可能)');
    return;
  }

  // ffmpeg がインストールされているか確認
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' });
    hasFfmpeg = true;
    console.log('[Recorder] ffmpeg の検出に成功しました。');
  } catch (error) {
    console.warn('[Recorder] 警告: システムに ffmpeg がインストールされていないか、パスが通っていません。録画機能は無効化されます。');
    hasFfmpeg = false;
    return;
  }

  // 保存先ディレクトリの作成
  try {
    if (!fs.existsSync(RECORDING_DIR)) {
      fs.mkdirSync(RECORDING_DIR, { recursive: true });
    }
    console.log(`[Recorder] 録画ディレクトリ準備完了: ${RECORDING_DIR}`);
    console.log(`[Recorder] 設定 - 録画時間: ${RECORDING_DURATION}秒, 上限容量: ${RECORDING_MAX_SIZE_GB}GB`);
  } catch (error) {
    console.error('[Recorder] ディレクトリ作成エラー:', error);
  }
}

function startRecording() {
  if (!RECORDING_ENABLED || !hasFfmpeg) {
    return;
  }

  if (isRecording) {
    console.log('[Recorder] 既に録画が実行中のため、今回の録画トリガーは無視します。');
    return;
  }

  if (!CAMERA_RTSP_URL) {
    console.warn('[Recorder] CAMERA_RTSP_URL が設定されていないため、録画を開始できません。');
    return;
  }

  isRecording = true;

  // ファイル名用のタイムスタンプ (JSTを考慮して日時をフォーマット)
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const filename = `rec_${timestamp}.mp4`;
  const outputPath = path.join(RECORDING_DIR, filename);

  console.log(`[Recorder] 録画を開始します: ${filename} (RTSP ➔ ${outputPath})`);

  // ffmpeg コマンドの起動
  // -y: 上書き
  // -rtsp_transport tcp: TCP通信を強制（パケット落ちを防ぎ、安定して受信するため）
  // -i: 入力URL
  // -t: 録画時間（秒）
  // -c copy: エンコードなし（ストリームデータをそのままコピーするため超軽量）
  const args = [
    '-y',
    '-rtsp_transport', 'tcp',
    '-stimeout', '5000000', // RTSP接続のタイムアウトを5秒に設定 (マイクロ秒単位)
    '-i', CAMERA_RTSP_URL,
    '-t', RECORDING_DURATION.toString(),
    '-c', 'copy',
    outputPath
  ];

  currentRecordProcess = spawn('ffmpeg', args);

  currentRecordProcess.on('close', (code) => {
    // 通常、正常終了の終了コードは0
    if (code === 0) {
      console.log(`[Recorder] 録画が正常に完了しました: ${filename}`);
    } else {
      console.warn(`[Recorder] 録画がコード ${code} で終了しました (カメラ未接続、または録画中断)`);
      // 失敗時、ファイルサイズが0バイトなら削除する
      try {
        if (fs.existsSync(outputPath)) {
          const stat = fs.statSync(outputPath);
          if (stat.size === 0) {
            fs.unlinkSync(outputPath);
            console.log(`[Recorder] 空のファイル(0 bytes)を削除しました: ${filename}`);
          }
        }
      } catch (err) {
        // ignore
      }
    }

    isRecording = false;
    currentRecordProcess = null;

    // 容量制限（ローテーション）のチェック
    cleanUpOldRecordings();
  });

  currentRecordProcess.on('error', (err) => {
    console.error('[Recorder] ffmpegプロセスの起動に失敗しました:', err.message);
    isRecording = false;
    currentRecordProcess = null;
  });
}

function cleanUpOldRecordings() {
  try {
    if (!fs.existsSync(RECORDING_DIR)) return;

    // 録画ファイルを読み込んで古い順にソート
    const files = fs.readdirSync(RECORDING_DIR)
      .filter(f => f.startsWith('rec_') && f.endsWith('.mp4'))
      .map(f => {
        const filePath = path.join(RECORDING_DIR, f);
        const stat = fs.statSync(filePath);
        return {
          name: f,
          path: filePath,
          size: stat.size,
          mtimeMs: stat.mtimeMs
        };
      })
      .sort((a, b) => a.mtimeMs - b.mtimeMs); // 古い順

    let totalSize = files.reduce((sum, f) => sum + f.size, 0);
    const maxSizeLimitBytes = RECORDING_MAX_SIZE_GB * 1024 * 1024 * 1024;

    if (totalSize > maxSizeLimitBytes) {
      const sizeGB = (totalSize / (1024 * 1024 * 1024)).toFixed(3);
      console.log(`[Recorder] 総容量チェック: 現在 ${sizeGB} GB / 上限 ${RECORDING_MAX_SIZE_GB} GB (容量超過のためクリーンアップを開始します)`);

      for (const file of files) {
        if (totalSize <= maxSizeLimitBytes) break;

        try {
          fs.unlinkSync(file.path);
          totalSize -= file.size;
          console.log(`[Recorder] 容量制限のため、古い録画ファイルを削除しました: ${file.name} (サイズ: ${(file.size / (1024 * 1024)).toFixed(2)} MB)`);
        } catch (e) {
          console.error(`[Recorder] ファイル削除失敗: ${file.name}`, e.message);
        }
      }
    }
  } catch (error) {
    console.error('[Recorder] クリーンアップ処理中にエラーが発生しました:', error);
  }
}

module.exports = {
  init,
  startRecording
};

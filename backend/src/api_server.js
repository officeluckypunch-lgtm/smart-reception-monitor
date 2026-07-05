const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const websocket = require('./websocket');
const bleScanner = require('./ble_scanner');

const router = express.Router();

// ディレクトリパスの設定
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../volumes/data');
const MEDIA_DIR = process.env.MEDIA_DIR || path.join(__dirname, '../../volumes/media');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

// 必要なディレクトリを作成
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(MEDIA_DIR)) {
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
}

// 初期設定の定義
const defaultSettings = {
  playlist: [], // 再生プレイリスト { name: string, enabled: boolean, startHour: number, endHour: number }
  timeoutSeconds: parseInt(process.env.DEFAULT_TIMEOUT_SECONDS || '30', 10)
};

// 設定の保存関数
function writeSettings(settings) {
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('[API] 設定ファイルの書き込みエラー:', error);
    return false;
  }
}

// 設定の読込関数（ディスク上のファイルと自動同期）
function readSettings() {
  let settings = { ...defaultSettings };
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const data = fs.readFileSync(SETTINGS_FILE, 'utf8');
      settings = { ...defaultSettings, ...JSON.parse(data) };
    }
  } catch (error) {
    console.error('[API] 設定ファイルの読み込みエラー、デフォルト設定を使用します:', error);
  }

  // プレイリスト配列の初期化
  if (!settings.playlist) {
    settings.playlist = [];
  }

  // ディスク上の物理ファイル一覧を取得
  let files = [];
  try {
    if (fs.existsSync(MEDIA_DIR)) {
      files = fs.readdirSync(MEDIA_DIR).filter(file => {
        const ext = path.extname(file).toLowerCase();
        return ['.jpg', '.jpeg', '.png', '.gif', '.mp4', '.webm', '.ogg'].includes(ext);
      });
    }
  } catch (err) {
    console.error('[API] メディアフォルダ読込エラー:', err);
  }

  let modified = false;

  // 1. ディスク上から削除されたファイルをプレイリストから削除
  const initialLength = settings.playlist.length;
  settings.playlist = settings.playlist.filter(item => files.includes(item.name));
  if (settings.playlist.length !== initialLength) {
    modified = true;
  }

  // 2. ディスク上の新規ファイルをプレイリストに追加 (デフォルトは有効・営業時間 9:00〜19:00)
  files.forEach(file => {
    if (!settings.playlist.some(item => item.name === file)) {
      settings.playlist.push({
        name: file,
        enabled: true,
        startHour: 9,
        endHour: 19
      });
      modified = true;
    }
  });

  // 同期による変更があった場合は設定ファイルを保存
  if (modified) {
    writeSettings(settings);
  }

  return settings;
}

// multer設定: ファイルアップロードハンドラー
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, MEDIA_DIR);
  },
  filename: (req, file, cb) => {
    // 日本語名のファイルを安全にするため、タイムスタンプを付与
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_');
    const ext = path.extname(cleanName);
    const base = path.basename(cleanName, ext);
    cb(null, `${base}_${Date.now()}${ext}`);
  }
});

const upload = multer({
  storage: storage,
  fileFilter: (req, file, cb) => {
    // 動画と画像のみ許可する
    const allowedTypes = /jpeg|jpg|png|gif|mp4|webm|ogg/;
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = file.mimetype;
    
    if (allowedTypes.test(ext) || allowedTypes.test(mime)) {
      cb(null, true);
    } else {
      cb(new Error('画像または動画ファイルのみアップロード可能です。'));
    }
  },
  limits: {
    fileSize: 1024 * 1024 * 1024 // 最大1GBに制限 (動画用)
  }
});

// JSONミドルウェアやCORSの適用
router.use(cors());
router.use(express.json());

// 静的メディアファイルの配信 (フロントエンドから直接アクセス可能にするため、ローカル動作時に使用)
router.use('/media', express.static(MEDIA_DIR));

// 1. 設定情報の取得
router.get('/settings', (req, res) => {
  res.json(readSettings());
});

// 2. 設定情報の更新
router.post('/settings', (req, res) => {
  const current = readSettings();
  const updated = {
    ...current,
    playlist: req.body.playlist !== undefined ? req.body.playlist : current.playlist,
    timeoutSeconds: req.body.timeoutSeconds !== undefined ? parseInt(req.body.timeoutSeconds, 10) : current.timeoutSeconds
  };

  if (writeSettings(updated)) {
    // 接続中の全クライアントへ設定変更をブロードキャスト
    websocket.broadcast('config-updated', updated);
    res.json({ success: true, settings: updated });
  } else {
    res.status(500).json({ success: false, message: '設定の保存に失敗しました。' });
  }
});

// 3. メディアファイル一覧の取得
router.get('/media-files', (req, res) => {
  try {
    const files = fs.readdirSync(MEDIA_DIR);
    const mediaFiles = files
      .filter(file => {
        const ext = path.extname(file).toLowerCase();
        return ['.jpg', '.jpeg', '.png', '.gif', '.mp4', '.webm', '.ogg'].includes(ext);
      })
      .map(file => {
        const stat = fs.statSync(path.join(MEDIA_DIR, file));
        return {
          name: file,
          size: stat.size,
          createdAt: stat.birthtime
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt); // 新しい順

    res.json(mediaFiles);
  } catch (error) {
    console.error('[API] ファイル一覧取得エラー:', error);
    res.status(500).json({ message: 'ファイル一覧の取得に失敗しました。' });
  }
});

// 4. メディアファイルのアップロード
router.post('/media-upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'ファイルがアップロードされていません。' });
  }

  console.log(`[API] ファイルアップロード完了: ${req.file.filename}`);
  res.json({
    success: true,
    file: {
      name: req.file.filename,
      size: req.file.size
    }
  });
});

// 5. メディアファイルの削除
router.delete('/media-files/:name', (req, res) => {
  const fileName = req.params.name;
  
  // ディレクトリトラバーサル防止対策
  if (fileName.includes('..') || path.isAbsolute(fileName)) {
    return res.status(400).json({ success: false, message: '無効なファイル名です。' });
  }

  const filePath = path.join(MEDIA_DIR, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'ファイルが見つかりません。' });
  }

  try {
    fs.unlinkSync(filePath);
    console.log(`[API] ファイル削除完了: ${fileName}`);

    // 設定情報を読み直すことで、自動同期処理が走りプレイリストから削除されます。
    const settings = readSettings();
    websocket.broadcast('config-updated', settings);

    res.json({ success: true });
  } catch (error) {
    console.error('[API] ファイル削除エラー:', error);
    res.status(500).json({ success: false, message: 'ファイルの削除に失敗しました。' });
  }
});

// 6. デバッグ・動作テスト用: 擬似センサー検知のトリガー
router.post('/mock/trigger', (req, res) => {
  if (process.env.ENABLE_MOCK_TRIGGER !== 'true') {
    return res.status(403).json({ success: false, message: '模擬トリガーは無効化されています。' });
  }
  bleScanner.triggerMotionDetected('Admin Dashboard Button');
  res.json({ success: true, message: '擬似センサー信号を送信しました。' });
});

// 7. BLEスキャンがモック動作中かどうかの状態取得
router.get('/ble-status', (req, res) => {
  res.json({
    isMock: bleScanner.isMockMode(),
    targetMac: process.env.SENSOR_MAC_ADDRESS || '未設定',
    testVideoUrl: process.env.TEST_VIDEO_URL || 'https://www.pexels.com/ja-jp/search/videos/'
  });
});

module.exports = router;

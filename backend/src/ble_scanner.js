let noble;
try {
  noble = require('@abandonware/noble');
} catch (e) {
  console.warn('[BLE] nobleライブラリの読み込み、またはBluetoothソケットの初期化に失敗しました。実機BLE機能は無効化されます。');
  console.warn('[BLE] エラー詳細:', e.message);
}

let isMockMode = !noble;
let onMotionCallback = null;

// 環境変数からセンサーのMACアドレスを取得し、比較用に正規化（小文字、コロン削除）
const targetMac = (process.env.SENSOR_MAC_ADDRESS || '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '');

function start(onMotionDetected) {
  onMotionCallback = onMotionDetected;

  if (!noble) {
    console.warn('[BLE] nobleが利用できないため、模擬（モック）モードで動作します。');
    isMockMode = true;
    return;
  }

  if (!targetMac) {
    console.warn('[BLE] SENSOR_MAC_ADDRESS が設定されていません。モックモードで動作します。');
    isMockMode = true;
    return;
  }

  console.log(`[BLE] 監視対象センサー MAC: ${process.env.SENSOR_MAC_ADDRESS} (正規化: ${targetMac})`);

  // nobleの動作状態変化を監視
  noble.on('stateChange', (state) => {
    console.log(`[BLE] Noble 状態変更: ${state}`);
    if (state === 'poweredOn') {
      console.log('[BLE] スキャンを開始します...');
      // 重複デバイスの検知を許可（アドバタイズ情報をリアルタイムで受け取るため）
      noble.startScanning([], true, (err) => {
        if (err) {
          console.error('[BLE] スキャン開始エラー:', err);
          fallbackToMockMode();
        }
      });
    } else {
      console.warn(`[BLE] Bluetoothが利用できません (状態: ${state})。スキャンを停止します。`);
      noble.stopScanning();
      if (state === 'unsupported' || state === 'unauthorized') {
        fallbackToMockMode();
      }
    }
  });

  noble.on('discover', (peripheral) => {
    const peripheralMac = peripheral.address.toLowerCase().replace(/[^a-z0-9]/g, '');

    // 対象のMACアドレスと一致するか確認
    if (peripheralMac === targetMac) {
      console.log(`[BLE] 対象センサーのアドバタイズを受信: RSSI=${peripheral.rssi}`);
      
      const advertisement = peripheral.advertisement;
      let motionDetected = false;

      // SwitchBotのサービスデータ UUID: 0xfd3d
      const serviceData = advertisement.serviceData && advertisement.serviceData.find(sd => sd.uuid === 'fd3d');
      
      if (serviceData && serviceData.data && serviceData.data.length > 1) {
        const data = serviceData.data;
        // SwitchBot人感センサー (WOOS) の仕様:
        // Service Dataの byte 1 (0始まりで2番目のバイト) の bit 6 (0x40) が1の時、動体検知状態を示す。
        const byte1 = data[1];
        motionDetected = (byte1 & 0x40) !== 0;

        console.log(`[BLE] センサーデータ解析: Raw=[${[...data].map(b => '0x' + b.toString(16).padStart(2, '0')).join(', ')}], MotionBit=${motionDetected ? 1 : 0}`);
      } else {
        // サービスデータが解析できない場合、電波を受信したこと自体を検知（トリガー）とするフォールバック
        console.warn('[BLE] SwitchBot サービスデータ(fd3d)が見つかりません。電波受信をトリガーとします。');
        motionDetected = true;
      }

      if (motionDetected) {
        triggerMotionDetected('BLE Sensor');
      }
    }
  });

  // エラーハンドリング
  noble.on('warning', (message) => {
    console.warn('[BLE] Noble 警告:', message);
  });
}

function fallbackToMockMode() {
  if (!isMockMode) {
    console.warn('[BLE] Bluetoothデバイスの取得に失敗したか、サポートされていない環境です。模擬（モック）モードで動作します。管理画面からテスト検知を実行してください。');
    isMockMode = true;
  }
}

// 外部から（モックAPIなどから）動体検知をシミュレートしてトリガーする関数
function triggerMotionDetected(source = 'Mock Trigger') {
  console.log(`[Sensor] 動体検知イベント発生! トリガー元: ${source}`);
  if (onMotionCallback) {
    onMotionCallback({
      timestamp: new Date().toISOString(),
      source: source
    });
  }
}

module.exports = {
  start,
  triggerMotionDetected,
  isMockMode: () => isMockMode
};

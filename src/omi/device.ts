// Finds the Omi pendant, keeps the connection alive and hands audio frames to a callback.
import { BleManager, Device, Subscription, State } from 'react-native-ble-plx';
import { File, Paths } from 'expo-file-system';
import {
  AUDIO_CODEC,
  AUDIO_DATA,
  AUDIO_SERVICE,
  BATTERY_LEVEL,
  BATTERY_SERVICE,
  BUTTON_SERVICE,
  BUTTON_STATE,
  CODEC_OPUS_10MS,
  CODEC_OPUS_20MS,
  FrameAssembler,
  HAPTIC,
  HAPTIC_SERVICE,
  TIME_SERVICE,
  TIME_SET,
  fromBase64,
  toBase64,
} from './protocol';

export type DeviceStatus = 'idle' | 'bluetooth-off' | 'scanning' | 'connecting' | 'connected' | 'reconnecting';

export type DeviceEvents = {
  onStatus: (status: DeviceStatus, detail?: string) => void;
  onBattery: (percent: number) => void;
  onFrame: (frame: Uint8Array) => void;
  onStreamEnd: () => void;
  onButton: (event: number) => void; // 1 single tap, 2 double tap
  onConnected: () => void;
};

const savedDeviceFile = new File(Paths.document, 'device.json');

function loadSavedId(): string | null {
  try {
    return savedDeviceFile.exists ? JSON.parse(savedDeviceFile.textSync()).id : null;
  } catch {
    return null;
  }
}

export class OmiDevice {
  private manager = new BleManager({ restoreStateIdentifier: 'appa-ble', restoreStateFunction: () => {} });
  private device: Device | null = null;
  private subscriptions: Subscription[] = [];
  private assembler: FrameAssembler;
  private wantConnection = false;
  private everConnected = false;
  codec: number | null = null;

  constructor(private readonly events: DeviceEvents) {
    this.assembler = new FrameAssembler(events.onFrame);
  }

  get lostPackets() {
    return this.assembler.lost;
  }

  get connected(): Device | null {
    return this.device;
  }

  get name(): string | null {
    try {
      return savedDeviceFile.exists ? JSON.parse(savedDeviceFile.textSync()).name ?? null : null;
    } catch {
      return null;
    }
  }

  // 1 = 100 ms, 2 = 300 ms, 3 = 500 ms buzz on the pendant.
  async buzz(level: 1 | 2 | 3) {
    await this.device?.writeCharacteristicWithResponseForService(HAPTIC_SERVICE, HAPTIC, toBase64(Uint8Array.of(level))).catch(() => {});
  }

  async start() {
    this.wantConnection = true;
    await this.waitForBluetooth();
    const savedId = loadSavedId();
    if (savedId) await this.connect(savedId);
    else this.scan();
  }

  async forget() {
    this.wantConnection = false;
    if (savedDeviceFile.exists) savedDeviceFile.delete();
    if (this.device) await this.manager.cancelDeviceConnection(this.device.id).catch(() => {});
    this.events.onStatus('idle');
  }

  private waitForBluetooth() {
    return new Promise<void>((resolve) => {
      const sub = this.manager.onStateChange((state) => {
        if (state === State.PoweredOn) {
          sub.remove();
          resolve();
        } else if (state === State.PoweredOff || state === State.Unauthorized) {
          this.events.onStatus('bluetooth-off');
        }
      }, true);
    });
  }

  private scan() {
    this.events.onStatus('scanning');
    this.manager.startDeviceScan([AUDIO_SERVICE], null, (error, found) => {
      if (error) {
        this.events.onStatus('idle', error.message);
        return;
      }
      if (!found) return;
      this.manager.stopDeviceScan();
      savedDeviceFile.write(JSON.stringify({ id: found.id, name: found.name }));
      this.connect(found.id);
    });
  }

  private async connect(id: string) {
    this.events.onStatus(this.everConnected ? 'reconnecting' : 'connecting');
    try {
      // No timeout: on iOS a pending connect completes whenever the pendant comes back in range.
      const device = await this.manager.connectToDevice(id, { requestMTU: 512 });
      await device.discoverAllServicesAndCharacteristics();
      this.device = device;
      this.everConnected = true;
      await this.syncTime(device);
      await this.watchBattery(device);
      await this.watchAudio(device);
      this.watchButton(device);
      this.subscriptions.push(device.onDisconnected(() => this.handleDisconnect(id)));
      this.events.onStatus('connected', device.name ?? undefined);
      this.events.onConnected();
    } catch (e) {
      this.events.onStatus('reconnecting', e instanceof Error ? e.message : String(e));
      this.subscriptions.forEach((s) => s.remove());
      this.subscriptions = [];
      await this.manager.cancelDeviceConnection(id).catch(() => {});
      if (this.wantConnection) setTimeout(() => this.connect(id), 3000);
    }
  }

  private watchButton(device: Device) {
    this.subscriptions.push(
      device.monitorCharacteristicForService(BUTTON_SERVICE, BUTTON_STATE, (_e, c) => {
        if (c?.value) this.events.onButton(fromBase64(c.value)[0]);
      }),
    );
  }

  private handleDisconnect(id: string) {
    this.device = null;
    this.subscriptions.forEach((s) => s.remove());
    this.subscriptions = [];
    this.assembler.end();
    this.events.onStreamEnd();
    if (this.wantConnection) this.connect(id);
  }

  private async syncTime(device: Device) {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, Math.floor(Date.now() / 1000), true);
    await device.writeCharacteristicWithResponseForService(TIME_SERVICE, TIME_SET, toBase64(bytes)).catch(() => {});
  }

  private async watchBattery(device: Device) {
    const first = await device.readCharacteristicForService(BATTERY_SERVICE, BATTERY_LEVEL).catch(() => null);
    if (first?.value) this.events.onBattery(fromBase64(first.value)[0]);
    this.subscriptions.push(
      device.monitorCharacteristicForService(BATTERY_SERVICE, BATTERY_LEVEL, (_e, c) => {
        if (c?.value) this.events.onBattery(fromBase64(c.value)[0]);
      }),
    );
  }

  private async watchAudio(device: Device) {
    const codec = await device.readCharacteristicForService(AUDIO_SERVICE, AUDIO_CODEC);
    this.codec = codec.value ? fromBase64(codec.value)[0] : null;
    if (this.codec !== CODEC_OPUS_20MS && this.codec !== CODEC_OPUS_10MS) {
      throw new Error(`Desteklenmeyen ses kodeği: ${this.codec}`);
    }
    this.subscriptions.push(
      device.monitorCharacteristicForService(AUDIO_SERVICE, AUDIO_DATA, (_e, c) => {
        if (c?.value) this.assembler.push(fromBase64(c.value));
      }),
    );
  }
}

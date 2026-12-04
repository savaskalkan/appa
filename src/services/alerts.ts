// Local notifications for the two ways recordings get lost: an empty pendant battery, and a pendant that
// stays away from the phone until its storage fills. No server: the "not connected" alert is a notification
// scheduled 3 hours ahead and pushed forward while audio keeps arriving, so it fires even if the app is killed.
import * as Notifications from 'expo-notifications';
import { getKv, setKv } from '../db/db';

const WATCHDOG_ID = 'appa-pendant-silent';
const SILENT_HOURS = 3;
const LOW_BATTERY = 20;
const BATTERY_RESET = 40;
const HEARTBEAT_MS = 10 * 60_000;

let permitted = false;
let lastHeartbeat = 0;

export async function initAlerts() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  permitted = (await Notifications.getPermissionsAsync()).granted;
}

export async function requestAlertPermission(): Promise<boolean> {
  permitted = (await Notifications.requestPermissionsAsync()).granted;
  return permitted;
}

export function alertsAllowed() {
  return permitted;
}

// Called for every audio frame; reschedules the "pendant silent" alert at most every 10 minutes.
export function pendantHeartbeat(now = Date.now()) {
  if (!permitted || now - lastHeartbeat < HEARTBEAT_MS) return;
  lastHeartbeat = now;
  Notifications.scheduleNotificationAsync({
    identifier: WATCHDOG_ID,
    content: {
      title: 'Kolye 3 saattir bağlanmadı',
      body: 'Kayıt kolyenin kendi hafızasında sürüyor. appa’yı açınca aktarılır; pili bitmeden şarj et.',
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: SILENT_HOURS * 3600 },
  }).catch(() => {});
}

export function pendantBattery(percent: number) {
  if (percent >= BATTERY_RESET) {
    if (getKv('alerts.lowBattery')) setKv('alerts.lowBattery', '');
    return;
  }
  if (percent > LOW_BATTERY || getKv('alerts.lowBattery') || !permitted) return;
  setKv('alerts.lowBattery', '1');
  Notifications.scheduleNotificationAsync({
    content: { title: `Kolyenin pili %${percent}`, body: 'Kayıt durmasın diye kolyeyi şarja tak.' },
    trigger: null,
  }).catch(() => {});
}

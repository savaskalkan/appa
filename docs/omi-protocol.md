# Omi consumer pendant (CV1) BLE protocol

Extracted from BasedHardware/omi firmware 3.0.25 and the Flutter app (2026-12-02). The official React Native SDK (`@omiai/omi-react-native` 1.0.2) is out of date: it does not know codec 21 and does not reassemble frames, so appa talks to the device directly.

## Discovery
- Advertises the audio service `19b10000-e8f2-537e-4f6c-d104768a1214`; scan filtered on it, not on the name ("Omi" / "Omi XXXX").
- One connection and one bond at a time. No pairing needed (plain READ/WRITE permissions).

## Audio (service 19b10000-...)
- Audio data `19b10001-e8f2-537e-4f6c-d104768a1214` (notify), codec `19b10002-...` (read, 1 byte).
- Codec ids: 1 = pcm8, 20 = opus 10 ms, 21 = opus 20 ms (320 samples). Current firmware always reports 21.
- Opus: 16 kHz mono, CELT restricted-lowdelay, 32 kbps VBR, frames up to 160 bytes, 50 frames/s.
- Notification: `[idx_lo, idx_hi, sub_index, opus bytes...]`. idx (u16) increases per notification, sub_index restarts at 0 per frame. With MTU >= 166 one frame = one notification.
- Device sends nothing until ATT MTU >= 100 and the app is subscribed.
- While subscribed, frames are NOT stored on the device (unless CUSTODY_ENABLE with LIVE_PERSIST).

## Battery and state
- Battery: standard 0x180F / 0x2A19, 1 byte percent, notify.
- Charging: `19b10013-...` read/notify, 1 = charging.
- Time sync: write LE u32 epoch seconds to `19b10031-...` (service `19b10030-...`), write with response. Do it on every connect; otherwise stored timestamps fall back to uptime.

## Button
- Service `23ba7924-0000-1000-7450-346eac492e92`, char `23ba7925-0000-1000-7450-346eac492e92`, notify.
- Byte 0: 1 single tap, 2 double tap, 5 release. Holding 3 s powers off (no event).

## Haptic, LED, mute
- Haptic service `cab1ab95-2ea5-4f4d-bb56-874b72cfc984`, char `cab1ab96-...`: write 1/2/3 = 100/300/500 ms.
- LED dim `19b10011-...` (0-100), mute `19b10015-...` (1 byte).

## Offline storage (ring protocol, firmware >= 3.0.20)
- 512 MB SD NAND as a raw ring. Records audio when not connected or not subscribed to audio.
- Service `30295780-4301-eabd-2904-2849adfeae43`: `...81` commands (write with response) + notifications (subscribe first); `...82` status read = 4 x LE u32 `[used_bytes, unread_records, free_bytes, rtc_valid]`.
- Commands (big-endian): `0x10` INFO, `0x11` READ `[start_seq u64][count u32 optional]`, `0x12` ADVANCE `[new_read_seq u64]` (frees storage), `0x15` ADVANCE_ID `[ring_id u64][seq u64]`, `0x13` CLEAR, `0x14` CUSTODY_ENABLE `[1][caps]`, `0x03` STOP.
- Notifications: `01` ACK `[status]` (0 ok, 6 invalid, 9 not ready, 10 seq out of range, 11 ring id mismatch); `02` INFO (read_seq u64 @1, write_seq u64 @9, capacity u32 @17, dropped u64 @21, record_size u16 @29 = 444, caps @31, version @32, ring_id u64 @33); `05` READ_BEGIN `[start u64][count u32]`; `03` DATA (chunks of MTU-4, not aligned to records: concatenate, split into 444-byte records); `04` DONE `[status][next_seq u64]`; `06` LIVE_MARK.
- INFO needs ATT MTU >= 44.
- Record: `[timestamp u32 BE][440 bytes of [len][opus frame]..., 0 = padding]`. Timestamp = UTC seconds; bit 31 set means seconds since boot (RTC not set).
- Flow: subscribe ...81 -> INFO -> READ(read_seq) -> collect DATA until DONE -> ADVANCE(next_seq). Reading does not free storage; ADVANCE does.

## Firmware update
MCUboot + MCUmgr SMP over BLE, image `dfu_application.zip`. Not implemented in appa.

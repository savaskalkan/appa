import { NativeModule, requireNativeModule } from 'expo';

declare class OpusPcmModule extends NativeModule {
  // packed: [u16 BE length][opus packet]...; returns mono 16-bit little-endian PCM.
  decode(packed: Uint8Array, sampleRate: number): Promise<Uint8Array>;
}

export default requireNativeModule<OpusPcmModule>('OpusPcm');

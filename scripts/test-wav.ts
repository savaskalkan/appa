// WAV header and packet packing: a decoded PCM file wrapped by pcmToWav must read back with ffprobe.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { packPackets, pcmToWav } from '../src/audio/wav';

const fail = (m: string, v?: unknown) => { console.error('FAIL', m, JSON.stringify(v)); process.exit(1); };
const packed = packPackets([Uint8Array.of(1, 2, 3), new Uint8Array(300).fill(7)]);
if (packed.length !== 2 + 3 + 2 + 300 || packed[0] !== 0 || packed[1] !== 3 || packed[5] !== 1 || packed[6] !== 44) fail('pack', [...packed.slice(0, 8)]);
execSync('ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=440:duration=2" -ar 16000 -ac 1 -f s16le /tmp/appa-pcm.raw');
writeFileSync('/tmp/appa-test.wav', pcmToWav(new Uint8Array(readFileSync('/tmp/appa-pcm.raw'))));
const info = execSync('ffprobe -v error -show_entries stream=sample_rate,channels,codec_name:format=duration -of csv=p=0 /tmp/appa-test.wav').toString().trim();
if (!info.includes('pcm_s16le,16000,1') || !info.includes('2.000000')) fail('wav header', info);
console.log('wav ok');

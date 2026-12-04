// Cuts two ranges out of an ffmpeg-made Ogg Opus file and checks the result decodes with the right length.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { clipOgg, readOggPackets } from '../src/audio/ogg-read';

execSync('ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=300:duration=10" -ar 16000 -ac 1 -c:a libopus -b:a 32k -frame_duration 20 /tmp/appa-clip-src.ogg');
const src = new Uint8Array(readFileSync('/tmp/appa-clip-src.ogg'));
const packets = readOggPackets(src);
if (Math.abs(packets.length - 500) > 2) { console.error('FAIL packet count', packets.length); process.exit(1); }
writeFileSync('/tmp/appa-clip.ogg', clipOgg(src, [{ fromMs: 1000, toMs: 3000 }, { fromMs: 6000, toMs: 7500 }]));
const dur = Number(execSync('ffprobe -v error -show_entries format=duration -of csv=p=0 /tmp/appa-clip.ogg').toString());
if (Math.abs(dur - 3.5) > 0.1) { console.error('FAIL clip duration', dur); process.exit(1); }
execSync('ffmpeg -v error -i /tmp/appa-clip.ogg -f null -');
console.log('ogg-read ok:', packets.length, 'packets, clip', dur, 's');

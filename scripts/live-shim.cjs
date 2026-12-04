// For manual live scripts: real network through Node's fetch, and the native Opus decoder replaced by ffmpeg.
const Module = require('module');
const { execFileSync } = require('child_process');

// packed: [u16 BE length][opus packet]...; rebuilt as raw 20 ms packets is not possible for ffmpeg, so the
// script passes the source Ogg path in APPA_DECODE_SRC and ffmpeg decodes that file instead.
const decode = async () => new Uint8Array(execFileSync('ffmpeg', ['-loglevel', 'error', '-i', process.env.APPA_DECODE_SRC, '-f', 's16le', '-ac', '1', '-ar', '16000', '-']));

const original = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'expo/fetch') return { fetch: globalThis.fetch };
  if (request === 'expo-file-system') return { File: class {}, Directory: class {}, Paths: {} };
  if (request === 'expo') return { NativeModule: class {}, requireNativeModule: () => ({ decode }) };
  return original.call(this, request, parent, isMain);
};

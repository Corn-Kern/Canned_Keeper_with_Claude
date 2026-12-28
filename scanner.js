// Live barcode scanning. Safari on iPhone has no dependable built-in barcode
// reader, so every phone uses the same bundled one (ZXing), which also works offline.
import { normalize } from './barcode.js';

const FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE'];
let loading;

export function loadReader() {
  return (loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/zxing-reader.js', import.meta.url).href;
    s.onload = () => {
      const wasm = new URL('../vendor/zxing_reader.wasm', import.meta.url).href;
      globalThis.ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p) => (p.endsWith('.wasm') ? wasm : p) }, fireImmediately: true })
        .then(() => resolve(globalThis.ZXingWASM), reject);
    };
    s.onerror = () => reject(new Error('The barcode reader could not load.'));
    document.head.append(s);
  }).catch((e) => { loading = null; throw e; }));
}

async function read(image) {
  const zx = await loadReader();
  const found = await zx.readBarcodes(image, { formats: FORMATS, tryHarder: true, maxNumberOfSymbols: 1 });
  for (const r of found) {
    const code = normalize(r.text, r.format);
    if (code) return code;
  }
  return null;
}

export function cameraProblem(e) {
  if (!globalThis.isSecureContext) return 'The camera only works when the app is opened from an https address.';
  if (e?.name === 'NotAllowedError') return 'Camera access is off for this app. Turn it on in your phone\'s settings, or type the barcode below.';
  if (e?.name === 'NotFoundError') return 'No camera was found. Type the barcode below.';
  if (e?.name === 'NotReadableError') return 'Another app is using the camera. Close it and try again, or type the barcode below.';
  return 'The camera could not start. Type the barcode below.';
}

/** Start scanning into `video`. Calls onCode once with a barcode, then stops. */
export async function startScan(video, onCode, onError) {
  let live = true, stream, timer;
  const stop = () => {
    live = false;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  const ctl = { stop, torch: null };
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    if (!live) { stream.getTracks().forEach((t) => t.stop()); return ctl; }
    video.srcObject = stream;
    await video.play();
    await loadReader();
  } catch (e) {
    if (live) { stop(); onError(e); }
    return ctl;
  }
  if (!live) return ctl;

  const track = stream.getVideoTracks()[0];
  if (track.getCapabilities?.().torch) ctl.torch = (on) => track.applyConstraints({ advanced: [{ torch: on }] });
  track.addEventListener('ended', () => { if (live) { stop(); onError(new Error('camera stopped')); } });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let last = null;
  const tick = async () => {
    if (!live) return;
    const vw = video.videoWidth, vh = video.videoHeight;
    if (vw && vh) {
      // Look at the middle of the picture, scaled so older phones keep up.
      const sw = vw * 0.9, sh = vh * 0.6, k = Math.min(1, 1100 / sw);
      canvas.width = Math.round(sw * k);
      canvas.height = Math.round(sh * k);
      ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
      try {
        const code = await read(ctx.getImageData(0, 0, canvas.width, canvas.height));
        if (!live) return;
        // Two matching reads in a row, so one blurry frame can't log the wrong can.
        if (code && code === last) { stop(); onCode(code); return; }
        if (code) last = code;
      } catch (e) {
        if (live) { stop(); onError(e); }
        return;
      }
    }
    timer = setTimeout(tick, 90);
  };
  tick();
  return ctl;
}

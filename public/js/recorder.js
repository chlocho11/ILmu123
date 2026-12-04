// Voice recording that works on Android, iPhone and desktop browsers.
export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const pick = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
const extOf = t => /mp4|m4a|aac/.test(t) ? 'm4a' : /ogg/.test(t) ? 'ogg' : /wav/.test(t) ? 'wav' : 'webm';

export async function startRecording(onLevel) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  const type = pick();
  const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48000 } : undefined);
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  let ctx, raf;
  if (onLevel) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser(); an.fftSize = 256; ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); onLevel(m / 128); raf = requestAnimationFrame(tick); };
      tick();
    } catch {}
  }
  const t0 = Date.now(); rec.start(1000);
  return {
    stop: () => new Promise(res => {
      rec.onstop = () => {
        cancelAnimationFrame(raf); try { ctx?.close(); } catch {}
        stream.getTracks().forEach(t => t.stop());
        const mime = rec.mimeType || type || 'audio/webm';
        res({ blob: new Blob(chunks, { type: mime }), ext: extOf(mime), ms: Date.now() - t0 });
      };
      rec.stop();
    }),
    cancel: () => { try { rec.stop(); } catch {} stream.getTracks().forEach(t => t.stop()); cancelAnimationFrame(raf); },
  };
}

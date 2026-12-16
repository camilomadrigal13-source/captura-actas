// Corre Whisper en el celular, aparte de la pantalla para que no se congele.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
env.allowLocalModels = false;
env.useBrowserCache = true;

const SR = 16000;
let asr = null, actual = '';

const post = m => self.postMessage(m);

// Corta el audio en trozos de hasta 30 s, buscando un silencio entre los 22 y 30 s para no partir palabras.
function trozos(a){
  const WIN = 30 * SR, MIN = 22 * SR, F = SR / 4, out = [];
  let s = 0;
  while (s < a.length){
    let e = Math.min(s + WIN, a.length);
    if (e < a.length){
      let mejor = e, menor = Infinity;
      for (let p = s + MIN; p + F <= e; p += F / 2){
        let suma = 0; for (let i = p; i < p + F; i += 4) suma += a[i] * a[i];
        if (suma < menor){ menor = suma; mejor = p + F / 2; }
      }
      e = Math.round(mejor);
    }
    out.push([s, e]); s = e;
  }
  return out;
}
function rms(a, s, e){ let t = 0, n = 0; for (let i = s; i < e; i += 8){ t += a[i] * a[i]; n++; } return Math.sqrt(t / Math.max(n, 1)); }
// Frases que Whisper inventa cuando hay silencio.
const INVENTO = /amara\.org|subt[ií]tulos (realizados|por)|suscr[ií]bete|gracias por ver/i;

self.onmessage = async ({data: m}) => {
  try {
    if (m.type === 'load'){
      if (asr && actual === m.key){ post({type: 'ready', key: m.key}); return; }
      if (asr){ try { await asr.dispose(); } catch {} asr = null; }
      asr = await pipeline('automatic-speech-recognition', m.model, {
        device: m.device, dtype: m.dtype,
        progress_callback: p => post({type: 'progress', status: p.status, file: p.file, loaded: p.loaded, total: p.total, progress: p.progress}),
      });
      actual = m.key;
      post({type: 'ready', key: m.key});
    } else if (m.type === 'run'){
      const a = m.audio, partes = trozos(a), t0 = performance.now();
      for (let i = 0; i < partes.length; i++){
        const [s, e] = partes[i];
        let lineas = [];
        if (rms(a, s, e) > 0.002){
          const r = await asr(a.subarray(s, e), {language: 'spanish', task: 'transcribe', return_timestamps: true});
          const ch = Array.isArray(r.chunks) && r.chunks.length ? r.chunks : [{timestamp: [0, (e - s) / SR], text: r.text || ''}];
          lineas = ch.map(c => ({t: s / SR + (c.timestamp?.[0] ?? 0), texto: (c.text || '').trim()}))
                     .filter(l => l.texto && !INVENTO.test(l.texto));
        }
        post({type: 'part', i: i + 1, n: partes.length, lineas, seg: e / SR});
      }
      post({type: 'done', ms: performance.now() - t0, dur: a.length / SR});
    }
  } catch (err){
    post({type: 'error', msg: String(err?.message || err)});
  }
};

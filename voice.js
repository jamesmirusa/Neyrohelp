// Голосовой помощник клиники. Два движка:
//  • gemini — Gemini Live (разговор голосом напрямую, ~2 цента за минуту), когда в app/config.js voice: 'gemini' и задан адрес сервера;
//  • elevenlabs — прежний виджет ElevenLabs, пока Gemini не подключён.
const C = window.NH_CONFIG || {};
const GEMINI = C.voice === 'gemini' && C.supabaseUrl;

if (!GEMINI) {
  if (C.elevenlabsAgentId) {
    const el = document.createElement('elevenlabs-convai');
    el.setAttribute('agent-id', C.elevenlabsAgentId);
    Object.entries({ 'action-text': 'Спросить голосом', 'start-call-text': 'Начать разговор', 'end-call-text': 'Завершить', 'expand-text': 'Голосовой помощник', 'listening-text': 'Слушаю', 'speaking-text': 'Отвечаю' }).forEach(([k, v]) => el.setAttribute(k, v));
    document.body.append(el);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/@elevenlabs/convai-widget-embed'; s.async = true; document.body.append(s);
  }
} else {
  const css = `.vx{position:fixed;right:18px;bottom:18px;z-index:50;font-family:Inter,system-ui,sans-serif}
  .vx-b{display:flex;align-items:center;gap:10px;min-height:56px;padding:0 20px 0 14px;border:0;border-radius:999px;background:#233C72;color:#fff;font:700 15px Montserrat,sans-serif;box-shadow:0 14px 30px -12px rgba(26,46,89,.7);cursor:pointer}
  .vx-b svg{width:28px;height:28px}
  .vx-p{position:absolute;right:0;bottom:70px;width:min(340px,calc(100vw - 36px));padding:16px 18px;border-radius:16px;background:#fff;color:#1B2236;box-shadow:0 20px 50px -20px rgba(26,46,89,.6)}
  .vx-p[hidden]{display:none}.vx-s{font:700 15px Montserrat,sans-serif;color:#233C72;margin:0 0 6px}
  .vx-t{min-height:42px;margin:0 0 12px;font-size:15px;line-height:1.45;color:#3A4560}
  .vx-n{font-size:12.5px;color:#56607A;margin:10px 0 0}
  .vx-e{min-height:44px;padding:0 18px;border-radius:999px;border:1.5px solid #D5DAE3;background:#fff;color:#233C72;font:700 14px Montserrat,sans-serif;cursor:pointer}
  .vx.on .vx-b{background:#C8323C}
  @media(prefers-reduced-motion:no-preference){.vx.talk .vx-b svg{animation:vxp 1s ease-in-out infinite}}@keyframes vxp{50%{transform:scale(1.12)}}`;
  document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
  const mic = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  const box = document.createElement('div'); box.className = 'vx';
  box.innerHTML = `<div class="vx-p" hidden role="dialog" aria-label="Голосовой помощник"><p class="vx-s" aria-live="polite"></p><p class="vx-t" aria-live="polite"></p><button class="vx-e" type="button">Завершить разговор</button>
    <p class="vx-n">Вы говорите с ИИ-помощником клиники. Он не ставит диагнозы. При признаках инсульта сразу звоните 103.</p></div>
    <button class="vx-b" type="button">${mic}<span>Спросить голосом</span></button>`;
  document.body.append(box);
  const [panel, status, text, endBtn, btn] = [box.querySelector('.vx-p'), box.querySelector('.vx-s'), box.querySelector('.vx-t'), box.querySelector('.vx-e'), box.querySelector('.vx-b')];

  let ws, inCtx, outCtx, stream, node, nextAt = 0, sources = [], timer, said = '';
  const setStatus = s => { status.textContent = s; };
  const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

  function play(data) {     // PCM 16 бит, 24 кГц
    const pcm = new Int16Array(unb64(data).buffer), f = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
    const buf = outCtx.createBuffer(1, f.length, 24000); buf.copyToChannel(f, 0);
    const src = outCtx.createBufferSource(); src.buffer = buf; src.connect(outCtx.destination);
    nextAt = Math.max(nextAt, outCtx.currentTime + .05); src.start(nextAt); nextAt += buf.duration;
    sources.push(src); src.onended = () => { sources = sources.filter(x => x !== src); if (!sources.length) box.classList.remove('talk'); };
    box.classList.add('talk'); setStatus('Отвечаю');
  }
  const hush = () => { sources.forEach(s => { try { s.stop(); } catch { } }); sources = []; nextAt = 0; box.classList.remove('talk'); };

  async function start() {
    box.classList.add('on'); panel.hidden = false; btn.querySelector('span').textContent = 'Идёт разговор'; text.textContent = ''; said = '';
    setStatus('Подключаюсь…');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      const r = await fetch(`${C.supabaseUrl}/functions/v1/gemini-live-token`, { method: 'POST', headers: { apikey: C.supabaseAnonKey || '' } });
      if (!r.ok) throw new Error(r.status === 429 ? 'Слишком много разговоров подряд. Попробуйте через час или позвоните в клинику.' : 'Помощник сейчас недоступен. Позвоните: +998 95 475 59 59.');
      const { token, model } = await r.json();
      outCtx = new AudioContext({ sampleRate: 24000 });
      inCtx = new AudioContext({ sampleRate: 16000 });
      const worklet = `registerProcessor('cap',class extends AudioWorkletProcessor{constructor(){super();this.b=new Int16Array(1600);this.n=0}process(i){const c=i[0][0];if(c){for(let k=0;k<c.length;k++){const v=Math.max(-1,Math.min(1,c[k]));this.b[this.n++]=v<0?v*32768:v*32767;if(this.n===this.b.length){this.port.postMessage(this.b.slice().buffer);this.n=0}}}return true}})`;
      await inCtx.audioWorklet.addModule(URL.createObjectURL(new Blob([worklet], { type: 'application/javascript' })));
      ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`);
      ws.onopen = () => ws.send(JSON.stringify({ setup: { model } }));
      ws.onmessage = async ev => {
        const m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text());
        if (m.setupComplete) {
          node = new AudioWorkletNode(inCtx, 'cap');
          node.port.onmessage = e => ws?.readyState === 1 && ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(e.data), mimeType: 'audio/pcm;rate=16000' } } }));
          inCtx.createMediaStreamSource(stream).connect(node);
          setStatus('Слушаю. Говорите');
          text.textContent = 'Например: «Как записаться к профессору?» или «Где находится стационар?»';
        }
        const sc = m.serverContent; if (!sc) return;
        if (sc.interrupted) { hush(); setStatus('Слушаю'); }
        sc.modelTurn?.parts?.forEach(p => p.inlineData?.data && play(p.inlineData.data));
        if (sc.outputTranscription?.text) { said += sc.outputTranscription.text; text.textContent = said; }
        if (sc.turnComplete) { said = ''; }
      };
      ws.onclose = () => stop('Разговор завершён.');
      ws.onerror = () => stop('Связь прервалась. Попробуйте ещё раз или позвоните: +998 95 475 59 59.');
      timer = setTimeout(() => stop('Разговор длится 5 минут. Чтобы продолжить, позвоните в клинику.'), 5 * 6e4);
    } catch (e) {
      stop(e.name === 'NotAllowedError' ? 'Разрешите доступ к микрофону, чтобы поговорить с помощником.' : e.message);
    }
  }

  function stop(msg) {
    clearTimeout(timer); hush();
    if (ws) { ws.onclose = ws.onerror = ws.onmessage = null; try { ws.close(); } catch { } } ws = null;
    try { node?.disconnect(); } catch { }
    stream?.getTracks().forEach(t => t.stop()); stream = null;
    inCtx?.close().catch(() => { }); outCtx?.close().catch(() => { }); inCtx = outCtx = null;
    box.classList.remove('on'); btn.querySelector('span').textContent = 'Спросить голосом';
    if (msg) { setStatus(msg); } else panel.hidden = true;
  }

  btn.addEventListener('click', () => box.classList.contains('on') ? stop() : start());
  endBtn.addEventListener('click', () => stop());
}

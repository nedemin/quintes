// Asturias original soundtrack — same master as Godot; portable Web and Quest player.
export function createAmbientMusic({button, slider, status}) {
  const key = 'asturias.ambient.v82';
  let enabled = true, volume = .65;
  try { const saved = JSON.parse(localStorage.getItem(key) || '{}');
    if (typeof saved.enabled === 'boolean') enabled = saved.enabled;
    if (Number.isFinite(saved.volume)) volume = Math.max(0, Math.min(1, saved.volume));
  } catch (_) {}
  const media = document.createElement('audio');
  media.id = 'ambientMusic'; media.preload = 'none'; media.loop = true;
  media.setAttribute('playsinline', ''); media.hidden = true;
  for (const [file, type] of [['visita.ogg','audio/ogg; codecs=vorbis'], ['visita.mp3','audio/mpeg']]) {
    const source = document.createElement('source'); source.src = new URL(file, import.meta.url).href; source.type = type; media.append(source);
  }
  document.body.append(media);
  let context = null, gain = null, requested = false, session = null, pendingXR = false;
  let lastB = false, error = '', playPending = false, token = 0;
  const save = () => { try { localStorage.setItem(key, JSON.stringify({enabled,volume})); } catch (_) {} };
  const foreground = () => session ? session.visibilityState !== 'hidden' : pendingXR || !document.hidden;
  function update() {
    button.textContent = enabled && !error ? 'Silenciar música' : 'Activar música';
    button.setAttribute('aria-pressed', String(!enabled)); slider.value = Math.round(volume*100);
    if (!status) return;
    if (error) status.textContent = error;
    else if (!enabled || volume === 0) status.textContent = 'Música silenciada';
    else if (!requested) status.textContent = 'Música preparada';
    else if (!foreground()) status.textContent = 'Música en pausa';
    else if (!media.paused && (!context || context.state === 'running')) {
      const sec = Math.floor(media.currentTime || 0);
      status.textContent = `Reproduciendo · ${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;
    } else status.textContent = 'Pulsa Activar música o el control de volumen';
  }
  function setGain() {
    if (gain && context) { gain.gain.cancelScheduledValues(context.currentTime); gain.gain.setTargetAtTime(enabled ? volume : 0, context.currentTime, .07); }
    else { try { media.volume = enabled ? volume : 0; } catch (_) {} }
  }
  function prepareContext() {
    // Safari's playback audio session, where supported, treats this as media.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
    if (!context) {
      const AudioClass = window.AudioContext || window.webkitAudioContext;
      if (AudioClass) {
        let c;
        try {
          c = new AudioClass();
          const g = c.createGain();
          g.gain.value = enabled ? volume : 0; g.connect(c.destination);
          c.createMediaElementSource(media).connect(g);
          context = c; gain = g;
          media.volume = 1;
          c.addEventListener('statechange', update);
        } catch (_) { try { c?.close(); } catch (_) {} }
      }
    }
    setGain();
    // Resume and media.play must both be invoked while the user activation is live.
    if (context && context.state !== 'running') context.resume().then(update).catch(update);
  }
  function sync(gesture = false) {
    if (gesture) { error = ''; prepareContext(); }
    setGain();
    if (!requested || !enabled || !foreground()) {
      token++; playPending = false; media.pause(); update(); return;
    }
    if (!gesture && context && context.state !== 'running') context.resume().then(update).catch(update);
    if (media.paused && !playPending) {
      const current = ++token; playPending = true;
      try {
        const result = media.play();
        Promise.resolve(result).then(() => {
          if (current !== token) return;
          playPending = false; error = '';
          if (!requested || !enabled || !foreground()) media.pause(); update();
        }).catch(e => {
          if (current !== token) return;
          playPending = false;
          if (e?.name !== 'AbortError') error = 'Pulsa el botón de música para activar el audio';
          update();
        });
      } catch (_) { playPending = false; error = 'Audio no disponible'; }
    }
    update();
  }
  function start(gesture = true) { requested = true; sync(gesture); }
  function toggle() {
    if (enabled && error) { requested = true; sync(true); return; }
    enabled = !enabled; if (enabled) requested = true; error = ''; save(); sync(enabled);
  }
  function setVolume(v) { volume = Math.max(0,Math.min(1,v)); save(); sync(true); }
  function beginVRGesture() { pendingXR = true; start(true); setTimeout(() => { pendingXR = false; sync(); }, 5000); }
  function setXRSession(next) {
    if (session) session.removeEventListener('visibilitychange', onVisibility);
    session = next; pendingXR = false; lastB = false;
    if (session) { requested = true; session.addEventListener('visibilitychange', onVisibility); }
    sync();
  }
  function onVisibility() { sync(); }
  function handleXRButtons() {
    if (!session) return;
    let b = false;
    for (const source of session.inputSources || []) {
      // Standard xr-standard mapping: index 5 is B (right hand), not trigger or stick.
      if (source.handedness === 'right' && source.gamepad?.buttons?.[5]?.pressed) b = true;
    }
    if (b && !lastB) toggle(); lastB = b;
  }
  button.addEventListener('click', toggle);
  slider.addEventListener('input', () => setVolume(Number(slider.value)/100));
  media.addEventListener('timeupdate', update); media.addEventListener('playing', () => {error=''; update();});
  media.addEventListener('pause', update); media.addEventListener('error', () => {error='No se pudo cargar la música'; update();});
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', () => {token++; playPending=false; media.pause();});
  window.addEventListener('pageshow', () => sync());
  update();
  return {start, toggle, setVolume, beginVRGesture, setXRSession, handleXRButtons};
}

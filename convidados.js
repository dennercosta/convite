(() => {
  'use strict';
  const endpoint = window.MEMORIAS_CASAMENTO && window.MEMORIAS_CASAMENTO.guestAppUrl;
  const section = document.getElementById('memorias-convidados');
  const iframe = document.getElementById('convidados-frame');
  if (!section || !iframe || typeof endpoint !== 'string' ||
      !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint) ||
      !window.crypto || !window.crypto.getRandomValues) return;

  const nonce = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
  let source = null, sourceOrigin = null, connected = false;
  const status = document.getElementById('convidados-status');
  const allowedOrigin = origin => origin === 'https://script.google.com' ||
    origin === 'https://script.googleusercontent.com' ||
    /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(origin);

  window.addEventListener('message', event => {
    const data = event.data;
    if (!allowedOrigin(event.origin) || !event.source || !data ||
        data.scope !== 'wedding-memories' || data.nonce !== nonce) return;
    if (data.type === 'ready') {
      if (connected && source !== event.source) return;
      source = event.source; sourceOrigin = event.origin; connected = true;
      source.postMessage({ type: 'connect', nonce }, sourceOrigin);
      if (status) status.hidden = true;
      return;
    }
    if (!connected || source !== event.source) return;
    if (data.type === 'height' && Number.isFinite(data.height)) {
      iframe.style.height = Math.max(350, Math.min(2400, Math.ceil(data.height))) + 'px';
    }
    if (data.type === 'media' && typeof data.playing === 'boolean') {
      window.dispatchEvent(new CustomEvent('guest-memory-playback', { detail: { playing: data.playing } }));
    }
  });
  window.addEventListener('guest-memory-pause', () => {
    if (source && sourceOrigin) source.postMessage({ type: 'pause', nonce }, sourceOrigin);
  });
  iframe.addEventListener('load', () => {
    window.dispatchEvent(new CustomEvent('guest-memory-playback', { detail: { playing: false } }));
  });
  iframe.src = endpoint + '?nonce=' + nonce;
  section.hidden = false;
})();

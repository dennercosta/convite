(() => {
  'use strict';

  // Fotos e vídeo ficam independentes da trilha e das animações.
  const config = window.MEMORIAS_CASAMENTO || {};
  const cards = [
    { key: 'album', url: config.albumUrl },
    { key: 'reception', url: config.receptionUrl },
    { key: 'video', url: config.videoUrl }
  ];
  let published = 0;
  const availableMedia = new Set();
  for (const card of cards) {
    if (typeof card.url !== 'string' || !card.url.trim()) continue;
    let url;
    try { url = new URL(card.url.trim()); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password) continue;
    const links = document.querySelectorAll('[data-media-link="' + card.key + '"]');
    const status = document.querySelector('[data-media-status="' + card.key + '"]');
    if (!links.length || !status) continue;
    for (const link of links) {
      link.href = url.href;
      link.hidden = false;
    }
    status.textContent = card.key === 'video' ? 'Já disponível' : 'Álbum completo disponível';
    availableMedia.add(card.key);
    published += 1;
  }
  const photoAlbumsReady = availableMedia.has('album') && availableMedia.has('reception');
  const note = document.querySelector('[data-media-note]');
  if (note && photoAlbumsReady) {
    note.textContent = 'Os álbuns definitivos da cerimônia e da festa já estão disponíveis. Obrigado por reviverem esse dia com a gente.';
  } else if (note && published > 0) {
    note.textContent = 'Acesse os registros disponíveis nos links acima. Obrigado por fazerem parte desse dia.';
  }
  const intro = document.querySelector('[data-media-intro]');
  if (intro && published > 0) {
    intro.textContent = photoAlbumsReady
      ? 'Os álbuns definitivos da cerimônia e da festa já estão disponíveis. Escolha o álbum para reviver os abraços, os sorrisos e a alegria desse dia.'
      : 'Reviva conosco os abraços, os sorrisos e a alegria desse dia. Os registros disponíveis estão nos links abaixo.';
  }

  function createTypingSound() {
    const button = document.getElementById('efeitos-agradecimento');
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    let context, master, buffer, lastTick = -1;
    let enabled = true;
    let mediaActive = false;

    function syncButton() {
      if (!button) return;
      button.hidden = !AudioContext;
      const label = enabled ? 'Desativar som de digitação' : 'Ativar som de digitação';
      button.setAttribute('aria-pressed', String(enabled));
      button.setAttribute('aria-label', label);
      button.title = label;
      const text = button.querySelector('[data-effects-label]');
      if (text) text.textContent = label;
    }
    function unlock() {
      if (!enabled || !AudioContext) return;
      try {
        if (!context) {
          context = new AudioContext();
          master = context.createGain();
          master.gain.value = 0.65;
          master.connect(context.destination);
          buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.038), context.sampleRate);
          const samples = buffer.getChannelData(0);
          for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        }
        context.resume().catch(() => {});
      } catch {
        // O texto continua mesmo se o navegador não oferecer áudio.
      }
    }
    function tick() {
      if (!enabled || mediaActive || !context || context.state !== 'running' || document.hidden) return;
      const now = context.currentTime;
      if (now - lastTick < 0.09) return;
      try {
        const source = context.createBufferSource();
        const filter = context.createBiquadFilter();
        const gain = context.createGain();
        source.buffer = buffer;
        filter.type = 'bandpass';
        filter.frequency.value = 1600;
        filter.Q.value = 0.6;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
        source.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        source.onended = () => {
          source.disconnect();
          filter.disconnect();
          gain.disconnect();
        };
        source.start(now);
        source.stop(now + 0.038);
        lastTick = now;
      } catch {
        // Uma falha de áudio nunca interrompe a mensagem.
      }
    }
    if (button) {
      button.addEventListener('click', () => {
        enabled = !enabled;
        if (enabled) unlock();
        syncButton();
      });
      syncButton();
    }
    return { unlock, tick, setMediaActive(value) { mediaActive = value; } };
  }

  const typingSound = createTypingSound();

  function initMusic() {
    const audio = document.getElementById('trilha-casamento');
    const button = document.getElementById('musica-agradecimento');
    const memoryVideos = Array.from(document.querySelectorAll('video[data-memory-video], #memoria-breno'));
    if (!audio || !button) return;

    const originalVolume = 0.161;
    let wanted = true;
    let started = false;
    let pending = false;
    let videoActive = false;
    let activeVideo = null;
    let galleryPlaying = false;
    let fade;
    audio.volume = originalVolume;
    button.hidden = false;

    function syncButton() {
      const playing = !audio.paused && !audio.ended;
      const label = wanted ? 'Desativar música' : 'Ativar música';
      button.classList.toggle('is-playing', playing);
      button.setAttribute('aria-pressed', String(wanted));
      button.setAttribute('aria-label', label);
      button.title = label;
      const text = button.querySelector('[data-music-label]');
      if (text) text.textContent = label;
    }
    function stopFade() { window.clearInterval(fade); }

    async function play() {
      if (pending || !wanted || videoActive || galleryPlaying || document.hidden) return;
      pending = true;
      try {
        await audio.play();
        if (!wanted || videoActive || galleryPlaying || document.hidden) {
          audio.pause();
          return;
        }
        started = true;
        stopFade();
        fade = window.setInterval(() => {
          audio.volume = Math.min(originalVolume, audio.volume + 0.005);
          if (audio.volume >= originalVolume) stopFade();
        }, 100);
      } catch {
        // Continua habilitada e tenta novamente na primeira interação.
        if (!started) audio.volume = 0;
      } finally {
        pending = false;
        syncButton();
      }
    }
    function removeGestureListeners() {
      document.removeEventListener('pointerup', firstGesture);
      document.removeEventListener('touchend', firstGesture);
      document.removeEventListener('keydown', firstGesture);
    }
    function firstGesture(event) {
      if (event.target instanceof Element && event.target.closest('#musica-agradecimento')) return;
      if (event.type === 'keydown' && (event.ctrlKey || event.metaKey || event.altKey)) return;
      removeGestureListeners();
      typingSound.unlock();
      if (event.target instanceof Element && event.target.closest('video')) return;
      play();
    }

    document.addEventListener('pointerup', firstGesture, { passive: true });
    document.addEventListener('touchend', firstGesture, { passive: true });
    document.addEventListener('keydown', firstGesture);
    button.addEventListener('click', () => {
      removeGestureListeners();
      typingSound.unlock();
      wanted = !wanted;
      if (!wanted) {
        stopFade();
        audio.pause();
        syncButton();
      } else {
        play();
        syncButton();
      }
    });
    audio.addEventListener('play', syncButton);
    audio.addEventListener('pause', syncButton);
    audio.addEventListener('error', syncButton);
    for (const video of memoryVideos) {
      video.addEventListener('play', () => {
        activeVideo = video;
        videoActive = true;
        for (const other of memoryVideos) {
          if (other !== video && !other.paused) other.pause();
        }
        window.dispatchEvent(new Event('guest-memory-pause'));
        typingSound.setMediaActive(true);
        stopFade();
        audio.pause();
      });
      const releaseVideo = () => {
        if (activeVideo !== video) return;
        activeVideo = null;
        videoActive = false;
        typingSound.setMediaActive(galleryPlaying);
        if (wanted && !document.hidden) play();
      };
      video.addEventListener('pause', releaseVideo);
      video.addEventListener('ended', releaseVideo);
      video.addEventListener('error', releaseVideo);
    }
    window.addEventListener('guest-memory-playback', event => {
      galleryPlaying = !!(event.detail && event.detail.playing);
      typingSound.setMediaActive(videoActive || galleryPlaying);
      if (galleryPlaying) {
        stopFade();
        audio.pause();
        for (const video of memoryVideos) if (!video.paused) video.pause();
      } else if (wanted && !videoActive && !document.hidden) {
        play();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopFade();
        audio.pause();
      } else if (started && wanted) {
        play();
      }
    });
    // Tenta já na abertura. Se houver bloqueio, o primeiro toque libera o som.
    typingSound.unlock();
    syncButton();
    play();
  }

  function initTextAndReveal() {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduceMotion.matches || !('IntersectionObserver' in window)) return;

    const targets = Array.from(document.querySelectorAll('[data-reveal]'));
    const records = Array.from(document.querySelectorAll('[data-typewriter]')).map(element => ({
      element, text: element.textContent.trim(), ink: null, timer: null, index: 0, state: 'pending'
    })).filter(record => record.text);
    const header = document.querySelector('.site-header');
    let active = null;
    let frame = null;
    let followTimer = null;
    let settleTimer = null;
    let scrolling = false;
    let disposed = false;
    let revealObserver, readingObserver;

    function visibility(record) {
      const rect = record.element.getBoundingClientRect();
      const top = (header ? header.getBoundingClientRect().bottom : 80) + 12;
      const bottom = window.innerHeight - 24;
      const height = rect.height || rect.bottom - rect.top;
      const visible = Math.max(0, Math.min(rect.bottom, bottom) - Math.max(rect.top, top));
      return {
        ratio: height > 0 ? visible / Math.min(height, Math.max(1, bottom - top)) : 0,
        passed: height > 0 && rect.bottom <= top
      };
    }
    function finish(record) {
      window.clearTimeout(record.timer);
      record.timer = null;
      record.ink.textContent = record.text;
      record.ink.classList.remove('is-typing');
      record.state = 'done';
      record.element.dataset.typewriterState = 'done';
      if (active === record) active = null;
    }
    function schedulePump() {
      if (disposed || frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        pump();
      });
    }
    function queueNext() {
      window.clearTimeout(followTimer);
      followTimer = window.setTimeout(schedulePump, 250);
    }
    function tick(record) {
      record.timer = null;
      if (disposed || active !== record) return;
      if (document.hidden) return;
      if (reduceMotion.matches) { showEverything(); return; }
      if (visibility(record).ratio < 0.15) {
        finish(record);
        queueNext();
        return;
      }
      record.index += 1;
      const character = record.letters[record.index - 1];
      record.ink.textContent = record.letters.slice(0, record.index).join('');
      if (record.index % 3 === 0 && character.trim()) typingSound.tick();
      if (record.index >= record.letters.length) {
        finish(record);
        queueNext();
        return;
      }
      const delay = character === '\n' ? 240 : /[.!?]/.test(character) ? 180 : /[,;]/.test(character) ? 85 : 24;
      record.timer = window.setTimeout(() => tick(record), delay);
    }
    function start(record) {
      active = record;
      record.state = 'typing';
      record.element.dataset.typewriterState = 'typing';
      record.ink.classList.add('is-typing');
      record.timer = window.setTimeout(() => tick(record), 400);
    }
    function pump() {
      if (disposed || document.hidden) return;
      // Completa sem som o que já passou pela tela; não acumula uma fila invisível.
      for (const record of records) {
        if (record.state === 'pending' && visibility(record).passed) finish(record);
      }
      if (active) {
        if (visibility(active).ratio >= 0.15) {
          if (active.timer === null) active.timer = window.setTimeout(() => tick(active), 24);
          return;
        }
        finish(active);
      }
      if (scrolling) return;
      // A ordem é a do documento. Só existe uma mensagem ativa.
      const next = records.find(record => record.state === 'pending' && visibility(record).ratio >= 0.35);
      if (next) start(next);
    }
    function onScroll() {
      scrolling = true;
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        scrolling = false;
        schedulePump();
      }, 110);
      schedulePump();
    }
    function showEverything() {
      if (disposed) return;
      disposed = true;
      window.clearTimeout(followTimer);
      window.clearTimeout(settleTimer);
      if (frame !== null) window.cancelAnimationFrame(frame);
      revealObserver?.disconnect();
      readingObserver?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', schedulePump);
      document.removeEventListener('visibilitychange', schedulePump);
      document.documentElement.classList.remove('motion-ready');
      for (const record of records) {
        if (record.ink) finish(record);
        else record.element.textContent = record.text;
      }
    }

    try {
      revealObserver = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      }, { threshold: 0.06, rootMargin: '0px 0px 45px 0px' });

      readingObserver = new IntersectionObserver(schedulePump, {
        threshold: [0, 0.15, 0.35, 0.6, 1],
        rootMargin: '0px 0px -24px 0px'
      });
      for (const record of records) {
        const accessible = document.createElement('span');
        accessible.className = 'sr-only';
        accessible.textContent = record.text;
        const space = document.createElement('span');
        space.className = 'typing-space';
        space.setAttribute('aria-hidden', 'true');
        space.textContent = record.text;
        record.ink = document.createElement('span');
        record.ink.className = 'typing-ink';
        record.ink.setAttribute('aria-hidden', 'true');
        record.letters = Array.from(record.text);
        record.element.replaceChildren(accessible, space, record.ink);
        record.element.classList.add('typewriter');
        record.element.dataset.typewriterState = 'pending';
        readingObserver.observe(record.element);
      }
      for (const target of targets) {
        const bounds = target.getBoundingClientRect();
        if (bounds.top < window.innerHeight && bounds.bottom > 80) target.classList.add('is-visible');
        revealObserver.observe(target);
      }
      document.documentElement.classList.add('motion-ready');
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', schedulePump);
      document.addEventListener('visibilitychange', schedulePump);
      window.addEventListener('beforeprint', showEverything);
      reduceMotion.addEventListener('change', event => {
        if (event.matches) showEverything();
      });
      schedulePump();
    } catch {
      showEverything();
    }
  }


  function initTributePhoto() {
    const button = document.querySelector('[data-open-hosana-photo]');
    const dialog = document.getElementById('hosana-photo-dialog');
    if (!button || !dialog) return;
    button.addEventListener('click', () => {
      if (typeof dialog.showModal !== 'function') {
        window.open('./assets/hosana-equipe.webp', '_blank', 'noopener,noreferrer');
        return;
      }
      if (!dialog.open) dialog.showModal();
    });
    dialog.querySelector('[data-close-hosana-photo]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => button.focus({ preventScroll: true }));
  }

  function initHonoreePhotos() {
    const dialog = document.getElementById('honoree-photo-dialog');
    if (!dialog || typeof dialog.showModal !== 'function') return;
    const image = dialog.querySelector('[data-honoree-dialog-image]');
    const title = document.getElementById('honoree-photo-title');
    const close = dialog.querySelector('[data-close-honoree-photo]');
    if (!image || !title || !close) return;
    let opener;
    document.querySelectorAll('[data-open-honoree-photo]').forEach(link => {
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        opener = link;
        image.src = link.href;
        image.alt = link.querySelector('img').alt;
        title.textContent = link.dataset.photoCaption;
        if (!dialog.open) dialog.showModal();
      });
    });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      image.removeAttribute('src');
      if (opener) opener.focus({ preventScroll: true });
    });
  }

  initHonoreePhotos();
  initMusic();
  initTextAndReveal();
  initTributePhoto();
})();





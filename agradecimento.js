(() => {
  'use strict';

  // Fotos e vídeo ficam independentes da trilha e das animações.
  const config = window.MEMORIAS_CASAMENTO || {};
  const cards = [
    { key: 'album', url: config.albumUrl },
    { key: 'video', url: config.videoUrl }
  ];
  let published = 0;
  for (const card of cards) {
    if (typeof card.url !== 'string' || !card.url.trim()) continue;
    let url;
    try { url = new URL(card.url.trim()); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password) continue;
    const link = document.querySelector('[data-media-link="' + card.key + '"]');
    const status = document.querySelector('[data-media-status="' + card.key + '"]');
    if (!link || !status) continue;
    link.href = url.href;
    link.hidden = false;
    status.textContent = 'Já disponível';
    published += 1;
  }
  const note = document.querySelector('[data-media-note]');
  if (note && published === 1) {
    note.textContent = 'Uma parte das nossas lembranças já está disponível. Os demais registros serão compartilhados por aqui em breve.';
  } else if (note && published === 2) {
    note.textContent = 'Nossas lembranças estão prontas para serem compartilhadas. Obrigado por fazerem parte de cada uma delas.';
  }
  const intro = document.querySelector('[data-media-intro]');
  if (intro && published > 0) {
    intro.textContent = 'Reviva conosco os abraços, os sorrisos e a alegria desse dia. Os registros disponíveis estão nos links abaixo.';
  }

  function initMusic() {
    const audio = document.getElementById('trilha-casamento');
    const button = document.getElementById('musica-agradecimento');
    if (!audio || !button) return;

    const originalVolume = 0.161;
    let wanted = true;
    let started = false;
    let pending = false;
    let fade;
    audio.volume = 0;
    button.hidden = false;

    function syncButton() {
      const playing = !audio.paused && !audio.ended;
      const label = playing ? 'Pausar música' : 'Tocar música';
      button.classList.toggle('is-playing', playing);
      button.setAttribute('aria-pressed', String(playing));
      button.setAttribute('aria-label', label);
      button.title = label;
      const text = button.querySelector('[data-music-label]');
      if (text) text.textContent = label;
    }
    function stopFade() { window.clearInterval(fade); }

    async function play() {
      if (pending || !wanted || document.hidden) return;
      pending = true;
      try {
        await audio.play();
        if (!wanted || document.hidden) {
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
        // O botão continua disponível se o navegador exigir um novo toque.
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
      play();
    }

    document.addEventListener('pointerup', firstGesture, { passive: true });
    document.addEventListener('touchend', firstGesture, { passive: true });
    document.addEventListener('keydown', firstGesture);
    button.addEventListener('click', () => {
      removeGestureListeners();
      if (!audio.paused || pending) {
        wanted = false;
        stopFade();
        audio.pause();
        syncButton();
      } else {
        wanted = true;
        play();
      }
    });
    audio.addEventListener('play', syncButton);
    audio.addEventListener('pause', syncButton);
    audio.addEventListener('error', syncButton);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopFade();
        audio.pause();
      } else if (started && wanted) {
        play();
      }
    });
  }

  function initTextAndReveal() {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduceMotion.matches || !('IntersectionObserver' in window)) return;
    const jobs = new Map();
    const targets = Array.from(document.querySelectorAll('[data-reveal]'));

    function finish(job) {
      window.clearTimeout(job.timer);
      job.ink.textContent = job.text;
      job.ink.classList.remove('is-typing');
      job.element.dataset.typewriterState = 'done';
      jobs.delete(job.element);
    }
    function typeText(element) {
      if (element.dataset.typewriterState) return;
      const text = element.textContent.trim();
      if (!text) return;

      const accessible = document.createElement('span');
      accessible.className = 'sr-only';
      accessible.textContent = text;
      const space = document.createElement('span');
      space.className = 'typing-space';
      space.setAttribute('aria-hidden', 'true');
      space.textContent = text;
      const ink = document.createElement('span');
      ink.className = 'typing-ink is-typing';
      ink.setAttribute('aria-hidden', 'true');

      // Reserva a altura completa e mantém uma única leitura para leitores de tela.
      element.replaceChildren(accessible, space, ink);
      element.classList.add('typewriter');
      element.dataset.typewriterState = 'typing';
      const letters = Array.from(text);
      const job = { element, ink, text, timer: null, index: 0 };
      jobs.set(element, job);

      function tick() {
        if (reduceMotion.matches) { finish(job); return; }
        if (document.hidden) {
          job.timer = window.setTimeout(tick, 250);
          return;
        }
        job.index += 1;
        ink.textContent = letters.slice(0, job.index).join('');
        if (job.index >= letters.length) { finish(job); return; }
        const character = letters[job.index - 1];
        const delay = character === '\n' ? 240 : /[.!?]/.test(character) ? 180 : /[,;]/.test(character) ? 85 : 24;
        job.timer = window.setTimeout(tick, delay);
      }
      job.timer = window.setTimeout(tick, 400);
    }
    function reveal(element) {
      element.classList.add('is-visible');
      element.querySelectorAll('[data-typewriter]').forEach(typeText);
    }

    let observer;
    try {
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          reveal(entry.target);
          observer.unobserve(entry.target);
        }
      }, { threshold: 0.06, rootMargin: '0px 0px 45px 0px' });

      for (const target of targets) {
        const bounds = target.getBoundingClientRect();
        if (bounds.top < window.innerHeight && bounds.bottom > 80) reveal(target);
        observer.observe(target);
      }
      document.documentElement.classList.add('motion-ready');

      function showEverything() {
        document.documentElement.classList.remove('motion-ready');
        observer.disconnect();
        for (const job of Array.from(jobs.values())) finish(job);
      }
      reduceMotion.addEventListener('change', (event) => {
        if (event.matches) showEverything();
      });
      window.addEventListener('beforeprint', showEverything);
    } catch {
      document.documentElement.classList.remove('motion-ready');
      if (observer) observer.disconnect();
      for (const job of Array.from(jobs.values())) finish(job);
    }
  }

  initMusic();
  initTextAndReveal();
})();

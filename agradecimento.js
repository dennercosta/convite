(() => {
  'use strict';

  const config = window.MEMORIAS_CASAMENTO || {};
  const cards = [
    { key: 'album', url: config.albumUrl },
    { key: 'video', url: config.videoUrl }
  ];
  let published = 0;

  for (const card of cards) {
    if (typeof card.url !== 'string' || !card.url.trim()) continue;
    let url;
    try {
      url = new URL(card.url.trim());
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' || url.username || url.password) continue;
    const link = document.querySelector(`[data-media-link="${card.key}"]`);
    const status = document.querySelector(`[data-media-status="${card.key}"]`);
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

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduceMotion.matches || !('IntersectionObserver' in window)) return;

  try {
    const targets = document.querySelectorAll('[data-reveal]');
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.06, rootMargin: '0px 0px 45px 0px' });

    // Hide only below-the-fold items; content remains readable if animation fails.
    for (const target of targets) {
      if (target.getBoundingClientRect().top < window.innerHeight) {
        target.classList.add('is-visible');
      }
      observer.observe(target);
    }
    document.documentElement.classList.add('motion-ready');

    reduceMotion.addEventListener('change', (event) => {
      if (!event.matches) return;
      document.documentElement.classList.remove('motion-ready');
      observer.disconnect();
    }, { once: true });
  } catch {
    document.documentElement.classList.remove('motion-ready');
  }
})();

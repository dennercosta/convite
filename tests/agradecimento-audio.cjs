const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'agradecimento.js'), 'utf8');

class Events {
  constructor() { this.events = new Map(); }
  addEventListener(type, cb) { if (!this.events.has(type)) this.events.set(type, new Set()); this.events.get(type).add(cb); }
  removeEventListener(type, cb) { this.events.get(type)?.delete(cb); }
  emit(type, event = {}) { for (const cb of [...(this.events.get(type) || [])]) cb({ type, ...event }); }
}
class Node extends Events {
  constructor(text = '') {
    super(); this.text = text; this.children = []; this.dataset = {}; this.attrs = {}; this.hidden = false;
    const values = new Set();
    this.classList = { add: x => values.add(x), remove: x => values.delete(x), contains: x => values.has(x), toggle: (x, on) => on ? values.add(x) : values.delete(x) };
    this.rect = { top: 200, bottom: 280, height: 80 };
  }
  get textContent() { return this.children.length ? this.children.map(x => x.textContent).join('') : this.text; }
  set textContent(value) { this.text = value; this.children = []; }
  setAttribute(key, value) { this.attrs[key] = value; }
  replaceChildren(...children) { this.children = children; }
  getBoundingClientRect() { return this.rect; }
  querySelector() { return new Node(); }
  closest(selector) { return (selector === '#musica-agradecimento' && this.music || selector === '.audio-control' && this.control || selector === 'video' && this.video) ? this : null; }
}

function harness({ reduce = false, soundSupported = true, observerSupported = true, allowAutoplay = false } = {}) {
  let now = 0, nextId = 0, activated = false;
  const tasks = new Map();
  const addTask = (cb, delay, interval = null) => { const id = ++nextId; tasks.set(id, { cb, at: now + delay, interval }); return id; };
  const paragraphs = [new Node('Obrigado por estarem aqui.'), new Node('Foi muito bom celebrar com todos vocês.'), new Node('Guardaremos esse dia com carinho.')];
  paragraphs[1].rect = { top: 400, bottom: 480, height: 80 };
  paragraphs[2].rect = { top: 1200, bottom: 1280, height: 80 };
  const original = paragraphs.map(p => p.textContent);
  const header = new Node(); header.rect = { top: 0, bottom: 80, height: 80 };
  const musicButton = new Node(); musicButton.control = true; musicButton.music = true;
  const effectsButton = new Node(); effectsButton.control = true;
  const audio = new Node(); audio.paused = true; audio.ended = false; audio.volume = 0; audio.plays = 0;
  audio.play = () => { audio.plays++; if (!allowAutoplay && !activated) return Promise.reject(new Error('NotAllowedError')); audio.paused = false; audio.emit('play'); return Promise.resolve(); };
  audio.pause = () => { audio.paused = true; audio.emit('pause'); };
  const video = new Node(); video.video = true; video.paused = true; video.ended = false;
  video.play = () => { video.paused = false; video.emit('play'); };
  video.pause = () => { video.paused = true; video.emit('pause'); };
  const hosanaVideo = new Node(); hosanaVideo.video = true; hosanaVideo.paused = true; hosanaVideo.ended = false;
  hosanaVideo.play = () => { hosanaVideo.paused = false; hosanaVideo.emit('play'); };
  hosanaVideo.pause = () => { hosanaVideo.paused = true; hosanaVideo.emit('pause'); };
  const preference = new Events(); preference.matches = reduce;
  const document = new Events(); document.hidden = false; document.documentElement = new Node();
  document.getElementById = id => ({ 'memoria-breno': video, 'trilha-casamento': audio, 'musica-agradecimento': musicButton, 'efeitos-agradecimento': effectsButton }[id] || null);
  document.querySelector = selector => selector === '.site-header' ? header : null;
  document.querySelectorAll = selector => selector === 'video[data-memory-video], #memoria-breno' ? [video,hosanaVideo] : paragraphs;
  document.createElement = () => new Node();
  for (const node of [document, musicButton, effectsButton]) { const emit = node.emit.bind(node); node.emit = (type, event = {}) => { if (['pointerup','touchend','keydown','click'].includes(type)) activated = true; return emit(type,event); }; }
  const window = new Events();
  Object.assign(window, {
    innerHeight: 900, MEMORIAS_CASAMENTO: {}, matchMedia: () => preference,
    setTimeout: (cb, delay) => addTask(cb, delay), clearTimeout: id => tasks.delete(id),
    setInterval: (cb, delay) => addTask(cb, delay, delay), clearInterval: id => tasks.delete(id),
    requestAnimationFrame: cb => addTask(cb, 16), cancelAnimationFrame: id => tasks.delete(id)
  });
  class Observer { observe() {} unobserve() {} disconnect() {} }
  if (observerSupported) window.IntersectionObserver = Observer;
  const soundStarts = [], peaks = [];
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime(v) { peaks.push(v); }, exponentialRampToValueAtTime() {} });
  class AudioContext {
    constructor() { this.state = allowAutoplay ? 'running' : 'suspended'; this.sampleRate = 48000; this.destination = {}; }
    get currentTime() { return now / 1000; }
    resume() { if (allowAutoplay || activated) this.state = 'running'; return Promise.resolve(); }
    createGain() { return { gain: param(), connect() {}, disconnect() {} }; }
    createBuffer(channels, size) { return { getChannelData: () => new Float32Array(size) }; }
    createBufferSource() { return { connect() {}, disconnect() {}, start() { soundStarts.push(now); }, stop() {} }; }
    createBiquadFilter() { return { frequency: param(), Q: param(), connect() {}, disconnect() {} }; }
  }
  if (soundSupported) window.AudioContext = AudioContext;
  window.dispatchEvent = event => window.emit(event.type,event);
  class Event { constructor(type,options={}) {this.type=type;this.detail=options.detail;} }
  vm.runInNewContext(source, { window, document, Element: Node, URL, Event, IntersectionObserver: Observer });
  function activeCount() { return paragraphs.filter(p => p.dataset.typewriterState === 'typing').length; }
  function advance(ms) {
    const until = now + ms;
    let guard = 0;
    for (;;) {
      let id, job;
      for (const [key, value] of tasks) if (value.at <= until && (!job || value.at < job.at)) { id = key; job = value; }
      if (!job) break;
      assert.ok(++guard < 10000, 'timer loop');
      now = job.at; tasks.delete(id);
      if (job.interval) tasks.set(id, { ...job, at: now + job.interval });
      job.cb();
      assert.ok(activeCount() <= 1, 'two messages must never type simultaneously');
    }
    now = until;
  }
  return { advance, paragraphs, original, document, window, preference, audio, video, hosanaVideo, musicButton, effectsButton, soundStarts, peaks, activeCount };
}

(async () => {
  const first = harness();
  for (let i=0;i<12;i++) await Promise.resolve();
  first.advance(500);
  assert.equal(first.paragraphs[0].dataset.typewriterState, 'typing');
  assert.equal(first.paragraphs[1].dataset.typewriterState, 'pending');
  assert.equal(first.paragraphs[1].children[2].textContent, '');
  assert.equal(first.soundStarts.length, 0, 'audio must await a gesture');
  first.document.emit('pointerup', { target: new Node() });
  for (let i=0;i<12;i++) await Promise.resolve();
  first.advance(220);
  assert.ok(first.soundStarts.length > 0, 'typing must produce quiet ticks after unlock');
  assert.ok(first.peaks.includes(0.045), 'use the original typing sound envelope');
  const heard = first.soundStarts.length;
  first.effectsButton.emit('click');
  assert.equal(first.effectsButton.attrs['aria-pressed'], 'false');
  first.advance(5000);
  assert.equal(first.soundStarts.length, heard, 'typing sound control must mute ticks');
  assert.equal(first.audio.paused, false, 'muting ticks must preserve music');
  assert.equal(first.paragraphs[0].dataset.typewriterState, 'done');
  assert.equal(first.paragraphs[1].dataset.typewriterState, 'done');
  assert.equal(first.paragraphs[2].dataset.typewriterState, 'pending', 'offscreen content must not start');
  assert.equal(first.audio.volume, 0.161);

  const fast = harness();
  fast.advance(500);
  fast.paragraphs[0].rect = { top: -500, bottom: -420, height: 80 };
  fast.paragraphs[1].rect = { top: -300, bottom: -220, height: 80 };
  fast.paragraphs[2].rect = { top: 220, bottom: 300, height: 80 };
  fast.window.emit('scroll');
  fast.advance(80);
  assert.equal(fast.paragraphs[0].dataset.typewriterState, 'done');
  assert.equal(fast.paragraphs[1].dataset.typewriterState, 'done', 'skip unseen backlog silently');
  assert.equal(fast.paragraphs[2].dataset.typewriterState, 'pending', 'wait until scrolling settles');
  fast.advance(80);
  assert.equal(fast.paragraphs[2].dataset.typewriterState, 'typing');
  assert.equal(fast.activeCount(), 1);
  fast.preference.matches = true;
  fast.preference.emit('change', { matches: true });
  fast.advance(5000);
  assert.equal(fast.activeCount(), 0);
  for (let i = 0; i < fast.paragraphs.length; i++) assert.equal(fast.paragraphs[i].children[2].textContent, fast.original[i]);

  const staticPage = harness({ reduce: true });
  assert.deepEqual(staticPage.paragraphs.map(p => p.textContent), staticPage.original);
  const noObserver = harness({ observerSupported: false });
  assert.deepEqual(noObserver.paragraphs.map(p => p.textContent), noObserver.original);
  const noSound = harness({ soundSupported: false });
  noSound.advance(6000);
  assert.equal(noSound.paragraphs[1].dataset.typewriterState, 'done');
  assert.equal(noSound.effectsButton.hidden, true);
  const flush = async () => { for (let i=0;i<12;i++) await Promise.resolve(); await Promise.resolve(); };
  const clip = harness();
  await flush();
  clip.document.emit('pointerup', { target: new Node() });
  await flush();
  clip.advance(500);
  assert.equal(clip.audio.paused, false);
  clip.video.play();
  assert.equal(clip.audio.paused, true, 'guest video must pause background music');
  const ticksBeforeClip = clip.soundStarts.length;
  clip.advance(400);
  assert.equal(clip.soundStarts.length, ticksBeforeClip, 'guest video must suppress typing ticks');
  clip.document.hidden = true;
  clip.document.emit('visibilitychange');
  clip.document.hidden = false;
  clip.document.emit('visibilitychange');
  await flush();
  assert.equal(clip.audio.paused, true, 'returning to the tab must not overlap the video audio');
  clip.video.pause();
  await flush();
  assert.equal(clip.audio.paused, false, 'resume background music after pausing video if previously enabled');
  clip.advance(400);
  assert.ok(clip.soundStarts.length > ticksBeforeClip, 'typing ticks resume when video is paused');
  clip.musicButton.emit('click');
  assert.equal(clip.audio.paused, true);
  clip.video.play();
  clip.video.pause();
  await flush();
  assert.equal(clip.audio.paused, true, 'video must preserve an explicit music pause');

  const videoFirst = harness();
  await flush();
  assert.equal(videoFirst.musicButton.attrs['aria-pressed'], 'true', 'music starts enabled even when browser requires activation');
  assert.equal(videoFirst.effectsButton.attrs['aria-pressed'], 'true');
  assert.equal(videoFirst.audio.paused, true, 'blocked autoplay must remain silent until a gesture');
  const initialAttempts = videoFirst.audio.plays;
  videoFirst.document.emit('pointerup', { target: videoFirst.video });
  videoFirst.video.play();
  await flush();
  assert.equal(videoFirst.audio.plays, initialAttempts, 'first interaction on video must not play background music');
  videoFirst.video.pause();
  await flush();
  assert.equal(videoFirst.audio.paused, false, 'default-enabled music resumes after native video interaction');
  videoFirst.video.play();
  videoFirst.musicButton.emit('click');
  await flush();
  assert.equal(videoFirst.musicButton.attrs['aria-pressed'], 'false');
  assert.equal(videoFirst.video.paused, false, 'disabling music must not interrupt guest video');
  videoFirst.video.pause();
  await flush();
  assert.equal(videoFirst.audio.paused, true, 'video pause must preserve user music opt-out');

  const offBeforeGesture = harness();
  await flush();
  offBeforeGesture.musicButton.emit('click');
  await flush();
  assert.equal(offBeforeGesture.musicButton.attrs['aria-pressed'], 'false');
  offBeforeGesture.document.emit('pointerup', {target: new Node()});
  await flush();
  assert.equal(offBeforeGesture.audio.paused, true, 'first music button click disables instead of enabling playback');
  offBeforeGesture.musicButton.emit('click');
  await flush();
  assert.equal(offBeforeGesture.audio.paused, false, 'visitor can re-enable music');

  const autoplay = harness({allowAutoplay: true});
  await flush();
  assert.equal(autoplay.audio.paused, false, 'play immediately if browser allows audible autoplay');
  assert.equal(autoplay.musicButton.attrs['aria-pressed'], 'true');
  assert.equal(autoplay.effectsButton.attrs['aria-pressed'], 'true');
  autoplay.advance(700);
  assert.ok(autoplay.soundStarts.length > 0, 'typing sound starts without activation when policy allows it');

  const ended = harness();
  await flush();
  ended.document.emit('pointerup', {target: new Node()});
  await flush();
  ended.effectsButton.emit('click');
  ended.video.play();
  ended.video.emit('ended');
  await flush();
  assert.equal(ended.audio.paused, false, 'music returns after the clip ends');
  ended.advance(1200);
  assert.equal(ended.soundStarts.length, 0, 'video must preserve an explicit typing mute');

  const gallery = harness({allowAutoplay:true});
  await flush();
  gallery.window.emit('guest-memory-playback',{detail:{playing:true}});
  assert.equal(gallery.audio.paused,true,'guest gallery video must pause the music');
  gallery.window.emit('guest-memory-playback',{detail:{playing:false}});
  await flush();
  assert.equal(gallery.audio.paused,false,'music returns when guest gallery video pauses');
  gallery.musicButton.emit('click');
  gallery.window.emit('guest-memory-playback',{detail:{playing:true}});
  gallery.window.emit('guest-memory-playback',{detail:{playing:false}});
  await flush();
  assert.equal(gallery.audio.paused,true,'gallery must preserve music opt-out');
  const multiple = harness({allowAutoplay:true});
  await flush();
  multiple.video.play();
  multiple.hosanaVideo.play();
  await flush();
  assert.equal(multiple.video.paused,true,'playing Hosana must pause Breno');
  assert.equal(multiple.hosanaVideo.paused,false,'new tribute stays playing');
  assert.equal(multiple.audio.paused,true,'a stale pause event must not restart music over the tribute');
  multiple.video.emit('ended');
  await flush();
  assert.equal(multiple.audio.paused,true,'old end events must not release a different active video');
  multiple.hosanaVideo.pause();
  await flush();
  assert.equal(multiple.audio.paused,false,'music returns after the tribute pauses');
  multiple.hosanaVideo.play();
  multiple.window.emit('guest-memory-playback',{detail:{playing:true}});
  await flush();
  assert.equal(multiple.hosanaVideo.paused,true,'guest gallery takes over from tribute');
  assert.equal(multiple.audio.paused,true,'gallery takeover must stay silent');
  multiple.window.emit('guest-memory-playback',{detail:{playing:false}});
  await flush();
  assert.equal(multiple.audio.paused,false,'music returns after guest gallery releases');
  multiple.musicButton.emit('click');
  multiple.hosanaVideo.play();
  multiple.hosanaVideo.pause();
  await flush();
  assert.equal(multiple.audio.paused,true,'tribute must respect explicit music opt-out');
  console.log('PASS: exclusive playback across tribute, Breno and guest gallery; stale events; independent visitor preferences.');
  console.log('PASS: video sound isolation, music preference restoration, native video-first gesture, explicit music handoff, end-of-clip and effects mute.');
  console.log('PASS: one visible message at a time; no offscreen backlog; quiet typing audio; independent mute; reduced-motion and unsupported-browser fallback.');
})().catch(error => { console.error(error); process.exitCode = 1; });


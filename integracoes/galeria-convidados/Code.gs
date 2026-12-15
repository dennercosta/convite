/**
 * Memórias dos convidados. Executar como proprietário.
 * Somente três funções podem ser chamadas pelo visitante:
 * submitMemory, listApproved e getApprovedMedia.
 * Aprovação acontece exclusivamente ao mover o arquivo no Drive.
 */
const MEMORIES = Object.freeze({
  root: 'ROOT_FOLDER_ID',
  pending: 'PENDING_FOLDER_ID',
  approved: 'APPROVED_FOLDER_ID',
  origin: 'https://dennerenagila.pro',
  imageLimit: 12 * 1024 * 1024,
  videoLimit: 25 * 1024 * 1024,
  totalLimit: 1536 * 1024 * 1024,
  dailyLimit: 350 * 1024 * 1024,
  dailyFiles: 100
});

function doGet(e) {
  const nonce = String(e && e.parameter && e.parameter.nonce || '');
  if (!/^[a-f0-9]{32}$/.test(nonce)) {
    return HtmlService.createHtmlOutput('Abra a galeria pelo site do casamento.');
  }
  const page = HtmlService.createTemplateFromFile('App');
  page.nonce = JSON.stringify(nonce);
  page.origin = JSON.stringify(MEMORIES.origin);
  page.ticket = JSON.stringify(ticket_());
  return page.evaluate().setTitle('Memórias dos convidados')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function submitMemory(form) {
  try {
    if (!form || form.website || String(form.consent) !== 'yes') fail_('Confirme a autorização para enviar.');
    const name = clean_(form.guestName, 70);
    const caption = clean_(form.caption, 180);
    if (name.length < 2) fail_('Informe seu nome.');
    const ticketId = checkTicket_(String(form.ticket || ''));
    if (!form.media || typeof form.media.getBytes !== 'function') fail_('Escolha uma foto ou um vídeo.');
    const bytes = form.media.getBytes();
    const mime = detectMime_(bytes);
    const limit = mime.indexOf('video/') === 0 ? MEMORIES.videoLimit : MEMORIES.imageLimit;
    if (!mime || !bytes.length || bytes.length > limit) fail_('Use uma foto de até 12 MB ou um vídeo de até 25 MB.');
    const folders = folders_();
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) fail_('Há outro envio em andamento. Tente novamente em alguns segundos.');
    try {
      const props = PropertiesService.getScriptProperties();
      const cache = CacheService.getScriptCache();
      if (cache.get('receipt:' + ticketId)) return { ok: true, ticket: ticket_() };
      const today = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
      const quota = JSON.parse(props.getProperty('UPLOAD_QUOTA') || '{}');
      const daily = quota.day === today ? Number(quota.daily || 0) : 0;
      const count = quota.day === today ? Number(quota.count || 0) : 0;
      const total = Number(quota.total || 0);
      if (daily + bytes.length > MEMORIES.dailyLimit || count >= MEMORIES.dailyFiles ||
          total + bytes.length > MEMORIES.totalLimit) fail_('Os envios estão pausados por enquanto. Tente outro dia ou fale com o casal.');
      const ext = extension_(mime);
      const fileName = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd-HHmmss') +
        '-' + Utilities.getUuid().slice(0, 8) + '.' + ext;
      const metadata = JSON.stringify({ version: 1, guestName: name, caption: caption, consent: true });
      // A cota é reservada antes da gravação e permanece conservadora em caso de falha.
      props.setProperty('UPLOAD_QUOTA', JSON.stringify({
        day: today, daily: daily + bytes.length, count: count + 1, total: total + bytes.length
      }));
      const file = folders.pending.createFile(Utilities.newBlob(bytes, mime, fileName));
      file.setDescription(metadata);
      cache.put('receipt:' + ticketId, 'received', 21600);
      return { ok: true, ticket: ticket_() };
    } finally { lock.releaseLock(); }
  } catch (error) { return errorResult_(error); }
}

function listApproved(page) {
  try {
    page = Number(page || 0);
    if (!Number.isInteger(page) || page < 0 || page > 100) fail_('Não foi possível abrir esta página.');
    const files = approvedFiles_();
    const size = 9;
    const items = files.slice(page * size, (page + 1) * size).map(function (entry) {
      const thumbnail = entry.file.getThumbnail();
      const thumbnailMime = thumbnail && thumbnail.getContentType();
      let image = '';
      if (thumbnail && ['image/jpeg', 'image/png', 'image/webp'].indexOf(thumbnailMime) !== -1) {
        const bytes = thumbnail.getBytes();
        if (bytes.length < 400 * 1024) image = 'data:' + thumbnailMime + ';base64,' + Utilities.base64Encode(bytes);
      }
      return { id: entry.file.getId(), kind: entry.mime.indexOf('video/') === 0 ? 'video' : 'image',
        guestName: entry.meta.guestName, caption: entry.meta.caption, thumbnail: image };
    });
    return { ok: true, items: items, hasMore: (page + 1) * size < files.length };
  } catch (error) { return errorResult_(error); }
}

function getApprovedMedia(id) {
  try {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{10,100}$/.test(id)) fail_('Registro indisponível.');
    // Não consulta IDs arbitrários: procura somente dentro da pasta aprovada.
    const entry = approvedFiles_().find(function (item) { return item.file.getId() === id; });
    if (!entry) fail_('Registro indisponível.');
    let blob = entry.file.getBlob();
    if (entry.mime === 'image/heic' || entry.mime === 'image/heif') {
      blob = entry.file.getThumbnail();
      if (!blob) fail_('Esta imagem ainda está sendo preparada.');
    }
    const mime = blob.getContentType();
    const bytes = blob.getBytes();
    const limit = mime.indexOf('video/') === 0 ? MEMORIES.videoLimit : MEMORIES.imageLimit;
    if (!extension_(mime) || bytes.length > limit) fail_('Este registro não está disponível para reprodução.');
    return { ok: true, mime: mime, base64: Utilities.base64Encode(bytes) };
  } catch (error) { return errorResult_(error); }
}

function folders_() {
  const root = DriveApp.getFolderById(MEMORIES.root);
  const pending = DriveApp.getFolderById(MEMORIES.pending);
  const approved = DriveApp.getFolderById(MEMORIES.approved);
  [root, pending, approved].forEach(function (folder) {
    if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) fail_('A galeria está em manutenção. Fale com o casal.');
  });
  [pending, approved].forEach(function (folder) {
    const parents = folder.getParents();
    let belongs = false;
    while (parents.hasNext()) if (parents.next().getId() === MEMORIES.root) belongs = true;
    if (!belongs) fail_('A galeria está em manutenção. Fale com o casal.');
  });
  return { pending: pending, approved: approved };
}

function approvedFiles_() {
  const iterator = folders_().approved.getFiles();
  const entries = [];
  while (iterator.hasNext() && entries.length < 500) {
    const file = iterator.next();
    if (file.isTrashed()) continue;
    const mime = file.getMimeType();
    if (!extension_(mime)) continue;
    let meta;
    try { meta = JSON.parse(file.getDescription() || '{}'); } catch (error) { continue; }
    if (meta.version !== 1 || meta.consent !== true || typeof meta.guestName !== 'string') continue;
    const limit = mime.indexOf('video/') === 0 ? MEMORIES.videoLimit : MEMORIES.imageLimit;
    if (file.getSize() > limit) continue;
    entries.push({ file: file, mime: mime, meta: {
      guestName: clean_(meta.guestName, 70), caption: clean_(meta.caption, 180)
    }, date: file.getDateCreated().getTime() });
  }
  entries.sort(function (a, b) { return b.date - a.date; });
  return entries;
}

function detectMime_(bytes) {
  const b = bytes.slice(0, 64).map(function (n) { return n & 255; });
  const text = function (start, end) { return String.fromCharCode.apply(null, b.slice(start, end)); };
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg';
  if (b.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10') return 'image/png';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
  if (b.slice(0, 4).join(',') === '26,69,223,163') return 'video/webm';
  if (text(4, 8) === 'ftyp') {
    const brand = text(8, 12);
    if (['heic', 'heix', 'hevc', 'hevx'].indexOf(brand) !== -1) return 'image/heic';
    if (['mif1', 'msf1'].indexOf(brand) !== -1) return 'image/heif';
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (brand === 'qt  ') return 'video/quicktime';
    if (/^(isom|iso[2-9]|mp4[12]|M4V |avc1|dash|MSNV)$/.test(brand)) return 'video/mp4';
  }
  return '';
}

function extension_(mime) {
  return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif',
    'image/heic': 'heic', 'image/heif': 'heif', 'video/mp4': 'mp4',
    'video/quicktime': 'mov', 'video/webm': 'webm' })[mime] || '';
}
function clean_(value, max) { return String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max); }
function fail_(message) { const error = new Error(message); error.guestSafe = true; throw error; }
function errorResult_(error) { return { ok: false, message: error && error.guestSafe ? error.message : 'Não foi possível concluir agora. Tente novamente em alguns instantes.' }; }
function ticketKey_() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('UPLOAD_TICKET_KEY');
  if (!key) {
    const lock = LockService.getScriptLock(); lock.waitLock(5000);
    try {
      key = props.getProperty('UPLOAD_TICKET_KEY');
      if (!key) { key = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('UPLOAD_TICKET_KEY', key); }
    } finally { lock.releaseLock(); }
  }
  return key;
}
function ticket_() {
  const value = Date.now() + '.' + Utilities.getUuid();
  return value + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(value, ticketKey_()));
}
function checkTicket_(token) {
  const parts = token.split('.');
  if (parts.length !== 3 || !/^\d{13}$/.test(parts[0]) || !/^[a-f0-9-]{36}$/.test(parts[1])) fail_('Atualize a página antes de enviar.');
  const age = Date.now() - Number(parts[0]);
  if (age < 2000 || age > 3600000) fail_('Atualize a página e aguarde alguns segundos antes de enviar.');
  const expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0] + '.' + parts[1], ticketKey_()));
  if (expected.length !== parts[2].length) fail_('Atualize a página antes de enviar.');
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ parts[2].charCodeAt(i);
  if (difference) fail_('Atualize a página antes de enviar.');
  return parts[1];
}

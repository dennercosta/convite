/**
 * Memórias dos convidados. Executar como proprietário.
 * Funções públicas: submitMemory, listApproved, getApprovedMedia,
 * startVideoUpload, uploadVideoChunk e getApprovedMediaChunk.
 * Aprovação acontece exclusivamente ao mover o arquivo no Drive.
 */
const MEMORIES = Object.freeze({
  root: 'ROOT_FOLDER_ID',
  pending: 'PENDING_FOLDER_ID',
  approved: 'APPROVED_FOLDER_ID',
  origin: 'https://dennerenagila.pro',
  imageLimit: 12 * 1024 * 1024,
  videoLimit: 100 * 1024 * 1024,
  chunkSize: 4 * 1024 * 1024,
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
    if (!mime || !bytes.length || bytes.length > limit) fail_('Use uma foto de até 12 MB ou um vídeo de até 100 MB.');
    if (mime.indexOf('video/') === 0 && bytes.length > 25 * 1024 * 1024) fail_('Atualize a página para usar o envio de vídeos maiores.');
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
    if (entry.mime.indexOf('video/') === 0) {
      return { ok: true, chunked: true, mime: entry.mime, size: entry.file.getSize(),
        readTicket: signState_({ id: id, size: entry.file.getSize(), expires: Date.now() + 3600000 }) };
    }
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

// Arquivos grandes nunca atravessam o serviço como um único Blob.
function startVideoUpload(data) {
  try {
    if (!data || data.website || data.consent !== true) fail_('Confirme a autorização para enviar.');
    const guestName = clean_(data.guestName, 70);
    if (guestName.length < 2) fail_('Informe seu nome.');
    const ticketId = checkTicket_(String(data.ticket || ''));
    const size = Number(data.size);
    if (!Number.isInteger(size) || size < 12 || size > MEMORIES.videoLimit) fail_('Escolha um vídeo de até 100 MB.');
    if (typeof data.header !== 'string' || data.header.length > 96) fail_('Formato de vídeo inválido.');
    const mime = detectMime_(Utilities.base64Decode(data.header));
    if (mime.indexOf('video/') !== 0) fail_('Envie um vídeo MP4, MOV ou WebM.');
    folders_();
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) fail_('Há outro envio em andamento. Tente novamente em alguns segundos.');
    try {
      const props = PropertiesService.getScriptProperties();
      const key = 'VIDEO_UPLOAD_' + ticketId;
      const previous = props.getProperty(key);
      if (previous) {
        const state = JSON.parse(previous);
        if (state.size !== size || state.mime !== mime) fail_('Atualize a página antes de iniciar outro envio.');
        if (state.expires < Date.now()) fail_('Este envio expirou. Atualize a página.');
        return { ok: true, uploadId: ticketId, offset: state.offset, complete: !!state.complete, ticket: state.complete ? ticket_() : '' };
      }
      const today = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
      const quota = JSON.parse(props.getProperty('UPLOAD_QUOTA') || '{}');
      const daily = quota.day === today ? Number(quota.daily || 0) : 0;
      const count = quota.day === today ? Number(quota.count || 0) : 0;
      const total = Number(quota.total || 0);
      if (daily + size > MEMORIES.dailyLimit || count >= MEMORIES.dailyFiles || total + size > MEMORIES.totalLimit)
        fail_('Os envios estão pausados por enquanto. Tente outro dia ou fale com o casal.');
      const metadata = { version: 0, guestName: guestName, caption: clean_(data.caption, 180), consent: true };
      const name = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd-HHmmss') + '-' + ticketId.slice(0,8) + '.' + extension_(mime);
      const response = driveFetch_('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,mimeType,parents', {
        method: 'post', contentType: 'application/json', headers: {
          'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size)
        }, payload: JSON.stringify({ name: name, mimeType: mime, parents: [MEMORIES.pending], description: JSON.stringify(metadata) })
      });
      const code = response.getResponseCode(), headers = response.getAllHeaders();
      const locationKey = Object.keys(headers).find(function (key) { return key.toLowerCase() === 'location'; });
      const uri = locationKey && String(headers[locationKey]);
      if (code !== 200 || !uri || !/^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\?/.test(uri)) fail_('Não foi possível iniciar o envio. Tente novamente.');
      props.setProperty('UPLOAD_QUOTA', JSON.stringify({ day: today, daily: daily + size, count: count + 1, total: total + size }));
      props.setProperty(key, JSON.stringify({ uri: uri, size: size, mime: mime, offset: 0, metadata: metadata, expires: Date.now() + 3600000 }));
      const all = props.getProperties();
      Object.keys(all).filter(function (name) { return name.indexOf('VIDEO_UPLOAD_') === 0; }).forEach(function (name) {
        try { if (JSON.parse(all[name]).expires < Date.now()) props.deleteProperty(name); } catch (error) {}
      });
      return { ok: true, uploadId: ticketId, offset: 0, complete: false };
    } finally { lock.releaseLock(); }
  } catch (error) { return errorResult_(error); }
}

function uploadVideoChunk(uploadId, offset, base64) {
  try {
    if (typeof uploadId !== 'string' || !/^[a-f0-9-]{36}$/.test(uploadId)) fail_('Envio indisponível.');
    if (!Number.isInteger(offset) || offset < 0 || typeof base64 !== 'string' ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length > Math.ceil(MEMORIES.chunkSize / 3) * 4)
      fail_('Parte de vídeo inválida.');
    const bytes = Utilities.base64Decode(base64);
    if (!bytes.length || bytes.length > MEMORIES.chunkSize) fail_('Parte de vídeo inválida.');
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return { ok: false, retryable: true, message: 'Aguarde um instante e tente novamente.' };
    try {
      const props = PropertiesService.getScriptProperties(), key = 'VIDEO_UPLOAD_' + uploadId;
      const raw = props.getProperty(key);
      if (!raw) fail_('Este envio expirou. Atualize a página.');
      const state = JSON.parse(raw);
      if (state.expires < Date.now()) fail_('Este envio expirou. Atualize a página.');
      if (state.complete) return { ok: true, offset: state.size, complete: true, ticket: ticket_() };
      if (offset < state.offset) return { ok: true, offset: state.offset, complete: false };
      if (offset !== state.offset || offset + bytes.length > state.size ||
          (offset + bytes.length < state.size && bytes.length % (256 * 1024) !== 0))
        fail_('Parte de vídeo inválida. Tente enviar novamente.');
      if (offset === 0 && detectMime_(bytes) !== state.mime) fail_('O arquivo não corresponde ao formato informado.');
      folders_();
      // Consulta o progresso antes de repetir um bloco cuja resposta se perdeu.
      const status = driveFetch_(state.uri, { method: 'put', headers: { 'Content-Range': 'bytes */' + state.size }, payload: '' });
      const current = status.getResponseCode();
      if (current === 200 || current === 201) return completeVideo_(state, key, status);
      if (current !== 308) fail_('Este envio expirou. Atualize a página.');
      const serverOffset = receivedOffset_(status);
      if (serverOffset !== state.offset) {
        if (serverOffset < state.offset || serverOffset > state.size) fail_('Não foi possível confirmar o envio.');
        state.offset = serverOffset; props.setProperty(key, JSON.stringify(state));
        return { ok: true, offset: serverOffset, complete: false };
      }
      const response = driveFetch_(state.uri, { method: 'put', contentType: state.mime,
        headers: { 'Content-Range': 'bytes ' + offset + '-' + (offset + bytes.length - 1) + '/' + state.size }, payload: bytes });
      const code = response.getResponseCode();
      if (code === 200 || code === 201) return completeVideo_(state, key, response);
      if (code !== 308) return { ok: false, retryable: true, message: 'A conexão foi interrompida. Tentando novamente…' };
      const next = receivedOffset_(response);
      if (next < offset || next > offset + bytes.length) fail_('Não foi possível confirmar o envio.');
      state.offset = next; props.setProperty(key, JSON.stringify(state));
      return { ok: true, offset: next, complete: false };
    } finally { lock.releaseLock(); }
  } catch (error) { return errorResult_(error); }
}

function getApprovedMediaChunk(readTicket, offset) {
  try {
    const signed = verifyState_(readTicket);
    if (!Number.isInteger(offset) || offset < 0 || offset >= signed.size) fail_('Parte de vídeo indisponível.');
    folders_();
    const file = DriveApp.getFileById(signed.id);
    const parents = file.getParents(); let approved = false;
    while (parents.hasNext()) if (parents.next().getId() === MEMORIES.approved) approved = true;
    if (!approved || file.isTrashed() || file.getSize() !== signed.size || file.getSize() > MEMORIES.videoLimit)
      fail_('Registro indisponível.');
    const meta = JSON.parse(file.getDescription() || '{}');
    const mime = file.getMimeType();
    if (meta.version !== 1 || meta.consent !== true || mime.indexOf('video/') !== 0) fail_('Registro indisponível.');
    const end = Math.min(signed.size - 1, offset + MEMORIES.chunkSize - 1);
    const response = driveFetch_('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(signed.id) + '?alt=media',
      { method: 'get', headers: { Range: 'bytes=' + offset + '-' + end } });
    if (response.getResponseCode() !== 206 && !(response.getResponseCode() === 200 && offset === 0 && end + 1 === signed.size))
      fail_('Não foi possível abrir este vídeo agora.');
    const bytes = response.getBlob().getBytes();
    if (bytes.length !== end - offset + 1) fail_('Não foi possível confirmar esta parte do vídeo.');
    return { ok: true, base64: Utilities.base64Encode(bytes), next: end + 1, done: end + 1 === signed.size, mime: mime };
  } catch (error) { return errorResult_(error); }
}

function completeVideo_(state, key, response) {
  const data = JSON.parse(response.getContentText());
  if (!data.id) fail_('Não foi possível confirmar o envio.');
  const file = DriveApp.getFileById(data.id), parents = file.getParents(); let pending = false;
  while (parents.hasNext()) if (parents.next().getId() === MEMORIES.pending) pending = true;
  if (!pending || file.getSize() !== state.size || file.getMimeType() !== state.mime) fail_('Não foi possível confirmar o envio.');
  state.metadata.version = 1; file.setDescription(JSON.stringify(state.metadata));
  state.complete = true; state.offset = state.size; delete state.uri;
  PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(state));
  return { ok: true, offset: state.size, complete: true, ticket: ticket_() };
}
function receivedOffset_(response) {
  const headers = response.getAllHeaders(), key = Object.keys(headers).find(function (name) { return name.toLowerCase() === 'range'; });
  if (!key) return 0;
  const match = /^bytes=0-(\d+)$/.exec(String(headers[key]));
  if (!match) fail_('Não foi possível confirmar o progresso.');
  return Number(match[1]) + 1;
}
function driveFetch_(url, options) {
  if (!/^https:\/\/www\.googleapis\.com\/(upload\/)?drive\/v3\//.test(url)) fail_('Serviço indisponível.');
  options.headers = Object.assign({}, options.headers || {}, { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() });
  options.muteHttpExceptions = true; options.followRedirects = false;
  return UrlFetchApp.fetch(url, options);
}
function signState_(value) {
  const raw = Utilities.base64EncodeWebSafe(JSON.stringify(value));
  return raw + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(raw, ticketKey_()));
}
function verifyState_(ticket) {
  if (typeof ticket !== 'string' || ticket.length > 800) fail_('Registro indisponível.');
  const parts = ticket.split('.');
  if (parts.length !== 2) fail_('Registro indisponível.');
  const expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], ticketKey_()));
  if (expected.length !== parts[1].length) fail_('Registro indisponível.');
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ parts[1].charCodeAt(i);
  if (difference) fail_('Registro indisponível.');
  const value = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  if (!value || !/^[a-zA-Z0-9_-]{10,100}$/.test(value.id) || !Number.isInteger(value.size) ||
      value.size < 1 || value.size > MEMORIES.videoLimit || value.expires < Date.now()) fail_('Registro indisponível.');
  return value;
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

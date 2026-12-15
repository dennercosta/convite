const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
let now=Date.now(), counter=0, access='private';
const properties=new Map(),cache=new Map(),pending=new Map(),approved=new Map();
const iterator=items=>{let i=0;return{hasNext:()=>i<items.length,next:()=>items[i++]};};
const blob=(bytes,mime)=>({getBytes:()=>bytes,getContentType:()=>mime});
const jpeg=Array.from(Buffer.from([255,216,255,224,0,0,0,0,0,0]));
const root='ROOT_FOLDER_ID',pendingId='PENDING_FOLDER_ID',approvedId='APPROVED_FOLDER_ID';
const file=(bytes,mime)=>{let description='';const id='private-file-'+(++counter);return{
 getId:()=>id,setDescription:v=>description=v,getDescription:()=>description,isTrashed:()=>false,getMimeType:()=>mime,
 getSize:()=>bytes.length,getDateCreated:()=>new Date(now),getBlob:()=>blob(bytes,mime),getThumbnail:()=>blob(jpeg,'image/jpeg')
};};
const props={getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,v)};
const sandbox={
 Date:class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}},
 PropertiesService:{getScriptProperties:()=>props},
 CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},
 LockService:{getScriptLock:()=>({tryLock:()=>true,waitLock(){},releaseLock(){}})},
 Utilities:{getUuid:()=>crypto.randomUUID(),formatDate:()=>new Date(now).toISOString().slice(0,10),newBlob:(bytes,mime)=>blob(bytes,mime),
  computeHmacSha256Signature:(v,k)=>Array.from(crypto.createHmac('sha256',k).update(v).digest()),
  base64Encode:bytes=>Buffer.from(bytes).toString('base64'),
  base64EncodeWebSafe:bytes=>Buffer.from(bytes).toString('base64url')},
 DriveApp:{Access:{PRIVATE:'private'},getFileById(){throw Error('Arbitrary file lookup forbidden');},getFolderById:id=>({
  getId:()=>id,getSharingAccess:()=>access,getParents:()=>iterator([{getId:()=>root}]),
  getFiles:()=>iterator(Array.from(id===approvedId?approved.values():pending.values())),
  createFile:b=>{assert.equal(id,pendingId,'visitor writes must target pending');const f=file(b.getBytes(),b.getContentType());pending.set(f.getId(),f);return f;}
 })},
 HtmlService:{createHtmlOutput:text=>({text})}
};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync('integracoes/galeria-convidados/Code.gs','utf8'),sandbox);
const run=code=>vm.runInContext(code,sandbox);
const ticket=()=>{const t=run('ticket_()');now+=3000;return t;};
const form=()=>({guestName:'Convidado de teste',caption:'Um momento especial',consent:'yes',ticket:ticket(),media:blob(jpeg,'image/jpeg')});
assert.equal(sandbox.doGet({parameter:{}}).text,'Abra a galeria pelo site do casamento.');
const valid=form();assert.equal(sandbox.submitMemory(valid).ok,true);assert.equal(pending.size,1);
assert.equal(sandbox.submitMemory(valid).ok,true);assert.equal(pending.size,1,'retry must not create a duplicate');
assert.equal(sandbox.listApproved(0).items.length,0,'pending photos must not appear in gallery');
const entry=Array.from(pending.values())[0];assert.equal(sandbox.getApprovedMedia(entry.getId()).ok,false,'pending photo must not be retrievable');
assert.equal(sandbox.getApprovedMedia('any-other-private-file').ok,false,'arbitrary Drive file must not be retrievable');
approved.set(entry.getId(),entry);pending.delete(entry.getId());
assert.equal(sandbox.listApproved(0).items.length,1);assert.equal(sandbox.getApprovedMedia(entry.getId()).mime,'image/jpeg');
approved.delete(entry.getId());assert.equal(sandbox.getApprovedMedia(entry.getId()).ok,false,'removal from approved folder must immediately revoke server retrieval');
const html=form();html.media=blob(Array.from(Buffer.from('<html><script>alert(1)</script></html>')),'image/jpeg');
assert.equal(sandbox.submitMemory(html).ok,false,'claimed MIME must not allow HTML uploads');
const noConsent=form();noConsent.consent='';assert.equal(sandbox.submitMemory(noConsent).ok,false);
const forged=form();forged.ticket=forged.ticket.replace(/.$/,'x');assert.equal(sandbox.submitMemory(forged).ok,false);
access='anyone';assert.equal(sandbox.submitMemory(form()).ok,false,'public folder must fail closed');assert.equal(sandbox.listApproved(0).ok,false);access='private';
const overQuota=form();properties.set('UPLOAD_QUOTA',JSON.stringify({total:1536*1024*1024}));assert.equal(sandbox.submitMemory(overQuota).ok,false);
const publicFunctions=Array.from(fs.readFileSync('integracoes/galeria-convidados/Code.gs','utf8').matchAll(/^function ([A-Za-z0-9_]+)/gm)).map(m=>m[1]).filter(name=>!name.endsWith('_'));
assert.deepEqual(publicFunctions,['doGet','submitMemory','listApproved','getApprovedMedia']);
console.log('PASS: pending files remain private; no arbitrary Drive reads; approval and withdrawal enforced server-side; consent, file signatures, signed tickets, retries and quota limits validated.');

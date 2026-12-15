const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
let now=Date.now(), counter=0, access='private';
const properties=new Map(),cache=new Map(),pending=new Map(),approved=new Map();
const iterator=items=>{let i=0;return{hasNext:()=>i<items.length,next:()=>items[i++]};};
const blob=(bytes,mime)=>({getBytes:()=>bytes,getContentType:()=>mime,getDataAsString:()=>Buffer.from(bytes).toString('utf8')});
const jpeg=Array.from(Buffer.from([255,216,255,224,0,0,0,0,0,0]));
const root='ROOT_FOLDER_ID',pendingId='PENDING_FOLDER_ID',approvedId='APPROVED_FOLDER_ID';
const file=(bytes,mime)=>{let description='';const id='private-file-'+(++counter);return{
 getParents:()=>iterator([{getId:()=>approved.has(id)?approvedId:pendingId}]), getId:()=>id,setDescription:v=>description=v,getDescription:()=>description,isTrashed:()=>false,getMimeType:()=>mime,
 getSize:()=>bytes.length,getDateCreated:()=>new Date(now),getBlob:()=>blob(bytes,mime),getThumbnail:()=>blob(jpeg,'image/jpeg')
};};
const props={getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,v),deleteProperty:k=>properties.delete(k),getProperties:()=>Object.fromEntries(properties)};
const sandbox={
 Date:class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}},
 PropertiesService:{getScriptProperties:()=>props},
 CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},
 LockService:{getScriptLock:()=>({tryLock:()=>true,waitLock(){},releaseLock(){}})},
 Utilities:{getUuid:()=>crypto.randomUUID(),formatDate:()=>new Date(now).toISOString().slice(0,10),newBlob:(bytes,mime)=>blob(bytes,mime),
  computeHmacSha256Signature:(v,k)=>Array.from(crypto.createHmac('sha256',k).update(v).digest()),
  base64Encode:bytes=>Buffer.from(bytes).toString('base64'),
  base64EncodeWebSafe:bytes=>Buffer.from(bytes).toString('base64url'),base64Decode:raw=>Array.from(Buffer.from(raw,'base64')),base64DecodeWebSafe:raw=>Array.from(Buffer.from(raw,'base64url'))},
 DriveApp:{Access:{PRIVATE:'private'},getFileById(id){const f=pending.get(id)||approved.get(id);if(!f)throw Error('No file');return f;},getFolderById:id=>({
  getId:()=>id,getSharingAccess:()=>access,getParents:()=>iterator([{getId:()=>root}]),
  getFiles:()=>iterator(Array.from(id===approvedId?approved.values():pending.values())),
  createFile:b=>{assert.equal(id,pendingId,'visitor writes must target pending');const f=file(b.getBytes(),b.getContentType());pending.set(f.getId(),f);return f;}
 })},
 HtmlService:{createHtmlOutput:text=>({text})}
};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'Code.gs'),'utf8'),sandbox);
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
const publicFunctions=Array.from(fs.readFileSync(require('node:path').join(__dirname,'Code.gs'),'utf8').matchAll(/^function ([A-Za-z0-9_]+)/gm)).map(m=>m[1]).filter(name=>!name.endsWith('_'));
assert.deepEqual(publicFunctions,['doGet','submitMemory','listApproved','getApprovedMedia','startVideoUpload','uploadVideoChunk','getApprovedMediaChunk']);
console.log('PASS: pending files remain private; no arbitrary Drive reads; approval and withdrawal enforced server-side; consent, file signatures, signed tickets, retries and quota limits validated.');

properties.delete('UPLOAD_QUOTA');
let apiCalls=0;
const sessions=new Map();
const response=(code,headers={},body='')=>({getResponseCode:()=>code,getAllHeaders:()=>headers,getContentText:()=>body,getBlob:()=>blob(body,'video/mp4')});
sandbox.ScriptApp={getOAuthToken:()=> 'test-token-never-returned'};
sandbox.UrlFetchApp={fetch(url,options){
  apiCalls++; assert.equal(options.headers.Authorization,'Bearer test-token-never-returned');
  if(url.includes('uploadType=resumable')) {
    const meta=JSON.parse(options.payload);assert.deepEqual(meta.parents,[pendingId]);assert.equal(JSON.parse(meta.description).version,0);
    const uri='https://www.googleapis.com/upload/drive/v3/files?upload_id='+sessions.size;
    sessions.set(uri,{size:Number(options.headers['X-Upload-Content-Length']),received:0,meta});
    return response(200,{Location:uri});
  }
  if(url.includes('?alt=media')) {
    const m=/bytes=(\d+)-(\d+)/.exec(options.headers.Range);
    return response(206,{},Array.from(Buffer.alloc(Number(m[2])-Number(m[1])+1)));
  }
  const state=sessions.get(url);assert.ok(state);
  if(options.headers['Content-Range'].startsWith('bytes */')) {
    if(state.file)return response(200,{},JSON.stringify({id:state.file.getId()}));
    return response(308,state.received?{Range:'bytes=0-'+(state.received-1)}:{});
  }
  const match=/bytes (\d+)-(\d+)\/(\d+)/.exec(options.headers['Content-Range']);
  assert.equal(Number(match[1]),state.received);assert.equal(Number(match[3]),state.size);
  assert.equal(options.payload.length,Number(match[2])-Number(match[1])+1);
  assert.ok(options.payload.length<=4*1024*1024,'HTTP body remains below service limit');
  state.received+=options.payload.length;
  if(state.received<state.size)return response(308,{Range:'bytes=0-'+(state.received-1)});
  const f=file({length:state.size},state.meta.mimeType);f.setDescription(state.meta.description);pending.set(f.getId(),f);state.file=f;
  return response(200,{},JSON.stringify({id:f.getId()}));
}};
const header=Buffer.alloc(64);header.write('ftyp',4);header.write('isom',8);
const makeVideo=bytes=>({guestName:'Teste de vídeo',caption:'Teste',consent:true,ticket:ticket(),size:bytes,header:header.toString('base64')});
const invalid=makeVideo(100*1024*1024+1);assert.equal(sandbox.startVideoUpload(invalid).ok,false);assert.equal(apiCalls,0,'over 100 MB must fail before opening an upload');
const data=makeVideo(100*1024*1024);const start=sandbox.startVideoUpload(data);assert.equal(start.ok,true,JSON.stringify(start));
assert.ok(!JSON.stringify(start).includes('googleapis'),'session URLs remain server-side');
const callsBeforeRetry=apiCalls;assert.equal(sandbox.startVideoUpload(data).uploadId,start.uploadId);assert.equal(apiCalls,callsBeforeRetry,'retry does not allocate a duplicate session');
const chunk=Buffer.alloc(4*1024*1024);header.copy(chunk);const first=chunk.toString('base64');
let progress=sandbox.uploadVideoChunk(start.uploadId,0,first);assert.equal(progress.ok,true,JSON.stringify(progress));assert.equal(progress.offset,chunk.length);
const beforeDuplicate=apiCalls;const duplicate=sandbox.uploadVideoChunk(start.uploadId,0,first);assert.equal(duplicate.offset,chunk.length);assert.equal(apiCalls,beforeDuplicate);
const rest=Buffer.alloc(4*1024*1024).toString('base64');
while(!progress.complete){progress=sandbox.uploadVideoChunk(start.uploadId,progress.offset,rest);assert.equal(progress.ok,true,JSON.stringify(progress));}
assert.equal(progress.offset,100*1024*1024,'exact 100 MB is accepted');
const uploaded=Array.from(pending.values()).find(f=>f.getMimeType()==='video/mp4');assert.ok(uploaded);assert.equal(JSON.parse(uploaded.getDescription()).version,1);
assert.equal(sandbox.getApprovedMedia(uploaded.getId()).ok,false,'completed upload is still private pending approval');
approved.set(uploaded.getId(),uploaded);pending.delete(uploaded.getId());
const descriptor=sandbox.getApprovedMedia(uploaded.getId());assert.equal(descriptor.chunked,true);assert.equal(descriptor.size,100*1024*1024);
const read=sandbox.getApprovedMediaChunk(descriptor.readTicket,0);assert.equal(read.ok,true,JSON.stringify(read));assert.equal(Buffer.from(read.base64,'base64').length,4*1024*1024);
const beforeForged=apiCalls;assert.equal(sandbox.getApprovedMediaChunk(descriptor.readTicket.replace(/.$/,'!'),0).ok,false);assert.equal(apiCalls,beforeForged);
approved.delete(uploaded.getId());const beforeWithdrawal=apiCalls;assert.equal(sandbox.getApprovedMediaChunk(descriptor.readTicket,0).ok,false);assert.equal(apiCalls,beforeWithdrawal,'withdrawal revokes access before fetching media');
console.log('PASS: exact 100 MB accepted in bounded chunks; larger files rejected; upload retries idempotent; pending content protected; signed video reads and withdrawal enforced.');

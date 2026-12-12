(() => {
'use strict';
const URL='https://arfsggndgyezukwuvmad.supabase.co';
const KEY='sb_publishable_Wso8pBQlyjISd5Qqv-FqyQ_J0fQSHor';
const $=id=>document.getElementById(id);
const authStorage={getItem:k=>{const pref=localStorage.getItem('shamloko_remember');if(pref==='0')return sessionStorage.getItem(k);return localStorage.getItem(k)||sessionStorage.getItem(k);},setItem:(k,v)=>(localStorage.getItem('shamloko_remember')==='0'?sessionStorage:localStorage).setItem(k,v),removeItem:k=>{localStorage.removeItem(k);sessionStorage.removeItem(k);}};
const sb=window.supabase.createClient(URL,KEY,{auth:{storage:authStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let user=null,isAdmin=false,savedRows=[],view='cv';
let consonantRecorder=null,consonantStream=null,consonantBlob=null,consonantPreviewUrl=null;
const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const vowels=['A','E','I','O','U'];
const soundGroups=['MB','BY','BW','CH','DY','FY','KW','LW','MW','MY','NW','NY','NG','PY','PL','MP','TW','VY','ZY'];
function status(msg){$('status').textContent=msg;}
function parseNotation(raw){const value=String(raw||'').trim().toUpperCase();if(!value)return null;const m=value.match(/^([^()]+)\(([^()]+)\)$/);if(m){const spoken=m[1].trim(),remainder=m[2].trim();return {spoken,reference:spoken+remainder,raw:value};}return {spoken:value,reference:value,raw:value};}
function toNotation(spoken,ref){if(!ref)return spoken||'';if(ref.startsWith(spoken))return spoken+'('+ref.slice(spoken.length)+')';return ref;}
function keyForCell(row,col){
  if(view==='single')return col;
  if(view==='cv')return row+col;
  if(view==='pairs')return row+col;
  return row+col;
}
function cell(key){
 const td=document.createElement('td');
 const label=document.createElement('div');label.className='cell-key';label.textContent=key;td.append(label);
 const existing=savedRows.find(x=>x.matrix_key===key&&x.dialect===$('dialect').value);
 const refs=Array.isArray(existing?.english_word_examples)?existing.english_word_examples:[];
 const spoken=existing?.spoken_form||existing?.sound_guide||'';
 for(let i=0;i<3;i++){
  const input=document.createElement('input');input.className='entry-input';input.type='text';input.maxLength=100;input.autocomplete='off';input.spellcheck=false;input.dataset.key=key;input.dataset.slot=String(i);
  input.placeholder='Sound reference '+(i+1);input.value=refs[i]?toNotation(spoken,refs[i]):(i===0&&!refs.length&&spoken?spoken:'');td.append(input);
 }
 if(view==='groups'){
  const prefix=key[0],suffix=key.slice(1);
  const pair=savedRows.find(x=>x.matrix_key===suffix&&(x.dialect===$('dialect').value||x.dialect==='both')&&x.unit_type==='matrix_pair'&&x.source_note==='Bemba sound groups')||savedRows.find(x=>x.matrix_key===suffix&&(x.dialect===$('dialect').value||x.dialect==='both')&&x.unit_type==='matrix_pair'&&String(x.notes||'').includes('Pair sound entered from the Bemba sound groups table'));
  const pairInput=document.createElement('input');pairInput.className='pair-sound-input';pairInput.type='text';pairInput.maxLength=100;pairInput.autocomplete='off';pairInput.spellcheck=false;
  pairInput.placeholder='English approximation for '+suffix+' (e.g. BA)';pairInput.value=pair?.spoken_form||pair?.sound_guide||'';pairInput.dataset.suffix=suffix;td.append(pairInput);
  const guide=document.createElement('small');guide.className='pair-audio-state';guide.textContent='This is text only — no '+suffix+' recording needed.';td.append(guide);
  const rec=document.createElement('button');rec.type='button';rec.className='row-record cell-record';rec.dataset.prefix=prefix;rec.textContent=rowRecordings[prefix]?.recorder?.state==='recording'?'■ Stop '+prefix:'● Record '+prefix;
  rec.addEventListener('click',()=>toggleRowRecording(prefix,rec));td.append(rec);
  const preview=document.createElement('button');preview.type='button';preview.className='preview-consonant';preview.textContent='▶ Play '+prefix;preview.addEventListener('click',()=>previewConsonant(prefix));td.append(preview);
  const saveC=document.createElement('button');saveC.type='button';saveC.className='row-save-consonant';saveC.dataset.prefix=prefix;saveC.textContent='Save '+prefix;saveC.addEventListener('click',()=>saveRowConsonant(prefix,saveC));td.append(saveC);
  const consonantState=document.createElement('small');consonantState.className='consonant-state';consonantState.dataset.prefix=prefix;
  const savedConsonant=savedRows.find(x=>x.matrix_key==='@C:'+prefix&&(x.dialect===$('dialect').value||x.dialect==='both')&&x.prefixAudioUrl);
  consonantState.textContent=rowRecordings[prefix]?.blob?'Recording ready':savedConsonant?'Saved shared '+prefix+' recording':'No '+prefix+' recording saved yet';td.append(consonantState);
 }
 const test=document.createElement('button');test.type='button';test.className='test-cell';test.textContent='▶ Test '+key;test.addEventListener('click',()=>testCombination(key,td));td.append(test);
 return td;
}
function render(){
 const wrap=$('tableWrap');wrap.innerHTML='';const scroller=document.createElement('div');scroller.className='table-scroll';const table=document.createElement('table');table.className='pron-table';
 const cols=view==='single'?vowels:view==='groups'?vowels:letters;
 const rows=view==='single'?['VOWELS']:view==='groups'?soundGroups:letters;
 const thead=document.createElement('thead'),hr=document.createElement('tr');const corner=document.createElement('th');corner.className='row-head';corner.textContent=view==='single'?'Individual vowels':view==='groups'?'Bemba sound group':'First letter';hr.append(corner);cols.forEach(c=>{const th=document.createElement('th');th.textContent=c;hr.append(th);});const saveHead=document.createElement('th');saveHead.textContent='Save';hr.append(saveHead);thead.append(hr);table.append(thead);
 const tbody=document.createElement('tbody');rows.forEach(row=>{const tr=document.createElement('tr');const rowHead=document.createElement('th');rowHead.className='row-head';rowHead.textContent=view==='single'?'Individual vowels':row;tr.append(rowHead);cols.forEach(col=>tr.append(cell(view==='single'?col:row+col)));const saveTd=document.createElement('td');saveTd.className='row-save';
 if(view==='groups'){const mode=document.createElement('select');mode.className='group-mode';mode.dataset.group=row;mode.innerHTML='<option value="split">First consonant + final two letters</option><option value="whole">One complete taught sound</option>';const prior=savedRows.find(x=>x.matrix_key===row+'A'&&(x.dialect===$('dialect').value||x.dialect==='both'));if(prior?.unit_type==='matrix_bemba_group_whole')mode.value='whole';saveTd.append(mode);}
 const btn=document.createElement('button');btn.className='save-row';btn.type='button';btn.textContent=view==='single'?'Save vowels':'Save '+row;btn.addEventListener('click',()=>saveRow(row,cols));saveTd.append(btn);tr.append(saveTd);tbody.append(tr);});table.append(tbody);scroller.append(table);wrap.append(scroller);
 const note=document.createElement('p');note.className='empty-note';note.textContent=view==='single'?'Teach A, E, I, O and U as individual vowel sounds.':view==='cv'?'Your original A–Z vowel-combination table is retained: A–Z down the side and A, E, I, O, U across the top.':view==='pairs'?'Your original full A–Z pair table is retained: every first letter A–Z and every second letter A–Z.':'Choose how each row is constructed. Split mode plays a recorded first-consonant sound followed by the saved sound for the final two-letter pair. Whole mode treats the complete three-letter unit as one taught sound.';wrap.append(note);
}
async function saveRow(row,cols){if(!isAdmin||!user){status('Only the Shamloko administrator can save this table.');return;}const dialect=$('dialect').value;const tr=[...document.querySelectorAll('tbody tr')].find(x=>x.querySelector('.row-head')?.textContent===(view==='single'?'Individual vowels':row));if(!tr)return;const inputs=[...tr.querySelectorAll('input.entry-input')];const mode=tr.querySelector('.group-mode')?.value||'whole';const entries=[];const pairEntries=[];for(let i=0;i<cols.length;i++){const key=view==='single'?cols[i]:row+cols[i],pairInput=view==='groups'?tr.querySelectorAll('.pair-sound-input')[i]:null,pairText=pairInput?.value.trim()||'';if(view==='groups'&&pairText){const suffix=key.slice(1);pairEntries.push({user_id:user.id,unit_text:suffix,unit_type:'matrix_pair',dialect,phonetic_form:'',sound_guide:pairText,spoken_form:pairText,english_reference_word:'',matrix_key:suffix,english_word_examples:[],english_sound_part:pairText,syllable_breakdown:'',position:'any',example_word:'',example_meaning:'',notes:'Pair sound entered from the Bemba sound groups table.',source_type:'teacher',source_note:'Bemba sound groups',verification_status:'draft',published:false,updated_at:new Date().toISOString()});}const parsed=[0,1,2].map(n=>parseNotation(inputs[i*3+n]?.value)).filter(Boolean);if(!parsed.length&&!(view==='groups'&&mode==='split'&&pairText))continue;const main=parsed[0]||{spoken:'',reference:''};const refs=parsed.map(x=>x.reference||x.spoken).filter(Boolean);const unitType=view==='single'?'matrix_single_vowel':view==='cv'?'matrix_cv':view==='pairs'?'matrix_pair':(mode==='split'?'matrix_bemba_group_split':'matrix_bemba_group_whole');const note=view==='groups'&&mode==='split'?'composition=split_first_consonant_plus_pair;prefix='+key[0]+';suffix='+key.slice(1):view==='groups'?'composition=whole_unit':'';entries.push({user_id:user.id,unit_text:key,unit_type:unitType,dialect,phonetic_form:'',sound_guide:main.spoken,spoken_form:main.spoken,english_reference_word:refs[0]||'',matrix_key:key,english_word_examples:refs.slice(0,3),english_sound_part:main.spoken,syllable_breakdown:'',position:'any',example_word:'',example_meaning:'',notes:note+' Teacher-entered pronunciation table entry. Up to three English reference examples; bracketed remainder completes the reference word and is not part of the intended spoken sound.',source_type:'teacher',source_note:'Standalone Pronunciation Table',verification_status:'draft',published:false,updated_at:new Date().toISOString()});}
 if(!entries.length&&!pairEntries.length){status('No entries in this row to save. Empty cells are allowed.');return;}const btn=tr.querySelector('.save-row');btn.disabled=true;btn.textContent='Saving…';let error=null;if(pairEntries.length){for(const pe of pairEntries){const existing=savedRows.find(x=>x.matrix_key===pe.matrix_key&&x.dialect===dialect&&x.unit_type==='matrix_pair'&&(x.source_note==='Bemba sound groups'||String(x.notes||'').includes('Pair sound entered from the Bemba sound groups table')));let result;if(existing)result=await sb.from('bemba_sound_units').update(pe).eq('id',existing.id);else result=await sb.from('bemba_sound_units').insert(pe);if(result.error){error=result.error;break;}}}if(!error&&entries.length){for(const e of entries){const existing=savedRows.find(x=>x.matrix_key===e.matrix_key&&x.dialect===dialect&&(x.unit_type===e.unit_type||(view==='groups'&&String(x.unit_type||'').startsWith('matrix_bemba_group_'))));let result;if(existing)result=await sb.from('bemba_sound_units').update(e).eq('id',existing.id);else result=await sb.from('bemba_sound_units').insert(e);if(result.error){error=result.error;break;}}}btn.disabled=false;btn.textContent=view==='single'?'Save vowels':'Save '+row;if(error){status('Save failed: '+error.message+'.');return;}await loadRows();render();status('✓ SAVED: '+entries.length+' group entries and '+pairEntries.length+' two-letter pair sounds.');}
function cleanSpoken(value){
  const parsed=parseNotation(value);
  return (parsed?.spoken||'').replace(/[()]/g,'').trim();
}
function chooseEnglishVoice(){
  if(!('speechSynthesis' in window))return null;
  const voices=window.speechSynthesis.getVoices()||[];
  return voices.find(v=>/^en-ZM$/i.test(v.lang))||voices.find(v=>/^en-GB/i.test(v.lang))||voices.find(v=>/^en-US/i.test(v.lang))||voices.find(v=>/^en/i.test(v.lang))||null;
}
let activeSpeechQueue=[];
let speechRunId=0;
function currentRate(isSentence){return Number($(isSentence?'sentenceSpeed':'wordSpeed')?.value||1);}
function speakSound(text,label,isSentence=false){
  const output=$('testOutput');
  if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined'){
    status('This browser does not provide speech playback. Try opening Bemba AI in Chrome.');
    if(output)output.textContent='Speech playback is not supported by this browser.';
    return false;
  }
  const spoken=String(text||'').trim();
  if(!spoken){status('There is no saved sound to play yet.');return false;}
  speechRunId++;const runId=speechRunId;activeSpeechQueue=[];window.speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(spoken);
  utterance.lang='en-ZM';utterance.rate=currentRate(isSentence);utterance.pitch=1.0;
  const voice=chooseEnglishVoice();if(voice)utterance.voice=voice;
  utterance.onstart=()=>status('▶ Playing '+label+' at '+utterance.rate.toFixed(2)+'× speed.');
  utterance.onend=()=>{if(runId===speechRunId)status('Finished playing '+label+'.');};
  utterance.onerror=(event)=>{if(runId===speechRunId)status('Could not play '+label+': '+(event.error||'speech playback error')+'.');};
  window.speechSynthesis.speak(utterance);
  if(output)output.textContent='Playing '+label+': '+spoken;
  return true;
}
function speakSentenceWords(sourceText,dialect,label){
  const sourceWords=String(sourceText||'').trim().split(/\s+/).filter(Boolean);
  const gap=Number($('wordGap').value||0),rate=currentRate(true);
  if(sourceWords.length<2||gap===0){
    const whole=buildPronunciation(sourceText,dialect);
    return speakSound(whole.pronunciation,label,true);
  }
  if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined')return speakSound(buildPronunciation(sourceText,dialect).pronunciation,label,true);
  const words=sourceWords.map(w=>buildPronunciation(w,dialect).pronunciation).filter(Boolean);
  speechRunId++;const runId=speechRunId;window.speechSynthesis.cancel();let index=0;
  const playNext=()=>{
    if(runId!==speechRunId||index>=words.length){if(runId===speechRunId)status('Finished playing '+label+'.');return;}
    const utterance=new SpeechSynthesisUtterance(words[index++]);utterance.lang='en-ZM';utterance.rate=rate;utterance.pitch=1.0;
    const voice=chooseEnglishVoice();if(voice)utterance.voice=voice;
    utterance.onend=()=>{if(runId===speechRunId){if(index<words.length)setTimeout(playNext,gap);else playNext();}};
    utterance.onerror=(event)=>{if(runId===speechRunId)status('Playback stopped: '+(event.error||'speech error'));};
    window.speechSynthesis.speak(utterance);
  };
  $('testOutput').textContent='Playing sentence at '+rate.toFixed(2)+'× speed with '+gap+' ms between original words. Sounds within each word retain the previous pronunciation mapping.';
  status('▶ Playing '+label+'…');playNext();return true;
}

function applicableRows(dialect){
  return (savedRows||[]).filter(x=>x.matrix_key&&(x.dialect===dialect||x.dialect==='both')).sort((a,b)=>String(b.matrix_key).length-String(a.matrix_key).length);
}
function buildPronunciation(text,dialect){
  const source=String(text||'');
  const upper=source.toUpperCase();
  const rules=applicableRows(dialect);
  const keys=[...new Set(rules.map(x=>String(x.matrix_key).toUpperCase()))].sort((a,b)=>b.length-a.length);
  const spokenByKey=new Map();
  rules.forEach(x=>{const k=String(x.matrix_key).toUpperCase();if(!spokenByKey.has(k))spokenByKey.set(k,cleanSpoken(x.spoken_form||x.sound_guide||''));});
  let result='',used=[],i=0;
  while(i<upper.length){
    const ch=upper[i];
    if(!/[A-Z]/.test(ch)){result+=ch==='\n'?'\n':ch;i++;continue;}
    const key=keys.find(k=>upper.startsWith(k,i)&&spokenByKey.get(k));
    if(key){const sound=spokenByKey.get(key);result+=(result&&!/[\s-]$/.test(result)?' ':'')+sound;used.push(key);i+=key.length;}
    else {result+=ch;i++;}
  }
  return {pronunciation:result.replace(/\s+/g,' ').trim(),used:[...new Set(used)]};
}
function buildSegments(text,dialect){
 const source=String(text||'').toUpperCase();const rules=applicableRows(dialect);const keys=[...new Set(rules.map(x=>String(x.matrix_key).toUpperCase()))].sort((a,b)=>b.length-a.length);const byKey=new Map();rules.forEach(x=>{const k=String(x.matrix_key).toUpperCase();const old=byKey.get(k);if(!old||(x.unit_type==='matrix_bemba_group_split'&&old.unit_type!=='matrix_bemba_group_split'))byKey.set(k,x);});const segments=[],used=[];let i=0;
 while(i<source.length){if(!/[A-Z]/.test(source[i])){i++;continue;}const key=keys.find(k=>source.startsWith(k,i));if(!key){i++;continue;}const row=byKey.get(key);if(row?.unit_type==='matrix_bemba_group_split'){
   const prefix=key[0],suffix=key.slice(1),consonant=savedRows.find(x=>x.matrix_key==='@C:'+prefix&&(x.dialect===dialect||x.dialect==='both')&&x.prefixAudioUrl),pair=savedRows.find(x=>x.matrix_key===suffix&&x.unit_type==='matrix_pair'&&(x.dialect===dialect||x.dialect==='both')&&(x.source_note==='Bemba sound groups'||String(x.notes||'').includes('Pair sound entered from the Bemba sound groups table'))) || savedRows.find(x=>x.matrix_key===suffix&&x.unit_type==='matrix_pair'&&(x.dialect===dialect||x.dialect==='both'));const pairSound=cleanSpoken(pair?.spoken_form||pair?.sound_guide||'');
   if(!consonant?.prefixAudioUrl)segments.push({type:'missing',text:'Record and save the shared '+prefix+' consonant using the Record '+prefix+' button inside any '+prefix+' combination box.'});
   else segments.push({type:'audio',url:consonant.prefixAudioUrl,label:prefix+' consonant'});
   if(pairSound)segments.push({type:'speech',text:pairSound,label:suffix+' approximation'});else segments.push({type:'missing',text:'Enter the English pronunciation approximation for '+suffix+' in the '+key+' box, then save the row.'});
   used.push(key);i+=key.length;continue;
  }
  const sound=cleanSpoken(row?.spoken_form||row?.sound_guide||'');if(sound){segments.push({type:'speech',text:sound,label:key});used.push(key);}i+=key.length;
 }
 return {segments,used:[...new Set(used)]};
}
async function playSegments(segments,label){
 const missing=segments.find(x=>x.type==='missing');if(missing){status(missing.text);$('testOutput').textContent=missing.text;return false;}
 window.speechSynthesis?.cancel();
 status('Playing '+label+' as two sound components.');$('testOutput').textContent='Playing '+label+': starting consonant + final sound.';
 for(const part of segments){
  if(part.type==='audio'){
   try{const audio=new Audio(part.url);audio.preload='auto';await new Promise((resolve,reject)=>{audio.onended=resolve;audio.onerror=()=>reject(new Error('The saved '+part.label+' recording could not be loaded. Check that its audio file is still in the bemba-voice bucket.'));audio.play().catch(reject);});}
   catch(e){status('Cannot play '+part.label+': '+(e.message||'audio playback failed'));$('testOutput').textContent=e.message||'Audio playback failed.';return false;}
  }else if(part.type==='speech'){
   if(!('speechSynthesis'in window)){status('This browser does not support speech synthesis for the typed approximation. Try Chrome on Android or another browser with text-to-speech enabled.');return false;}
   const ok=await new Promise(resolve=>{const u=new SpeechSynthesisUtterance(part.text);u.lang='en-ZM';u.rate=currentRate(false);u.pitch=1;const voice=chooseEnglishVoice();if(voice)u.voice=voice;u.onend=()=>resolve(true);u.onerror=()=>resolve(false);window.speechSynthesis.speak(u);});
   if(!ok){status('Could not speak the '+part.label+' approximation. Check that browser text-to-speech is enabled.');$('testOutput').textContent='The typed approximation could not be spoken. Check browser text-to-speech settings.';return false;}
  }
 }
 status('Finished playing '+label+'.');return true;
}
const rowRecordings={};
function refreshConsonantControls(letter){
 const item=rowRecordings[letter],recording=item?.recorder?.state==='recording';
 document.querySelectorAll('.row-record[data-prefix="'+letter+'"]').forEach(b=>b.textContent=recording?'■ Stop '+letter:'● Record '+letter);
 document.querySelectorAll('.consonant-state[data-prefix="'+letter+'"]').forEach(el=>{el.textContent=recording?'Recording '+letter+'…':item?.blob?'Recording ready — play it, then save.':(savedRows.some(x=>x.matrix_key==='@C:'+letter&&(x.dialect===$('dialect').value||x.dialect==='both')&&x.prefixAudioUrl)?'Saved shared '+letter+' recording':'No '+letter+' recording saved yet');});
}
async function toggleRowRecording(letter,button){
 try{
  const current=rowRecordings[letter];
  if(current?.recorder?.state==='recording'){current.recorder.stop();button.textContent='Processing…';return;}
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined')throw new Error('This browser does not support microphone recording. Open this page in Chrome and allow microphone access.');
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});const chunks=[];const recorder=new MediaRecorder(stream);
  recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data);};
  recorder.onerror=e=>{stream.getTracks().forEach(t=>t.stop());status('Recording failed: '+(e.error?.message||'unknown microphone error'));};
  recorder.onstop=()=>{const blob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'});stream.getTracks().forEach(t=>t.stop());rowRecordings[letter]={blob,stream:null,recorder:null};refreshConsonantControls(letter);status(letter+' consonant recorded. Press Play '+letter+' to listen, then Save '+letter+'. This recording is shared by every combination starting with '+letter+'.');};
  rowRecordings[letter]={recorder,stream,blob:null};recorder.start();refreshConsonantControls(letter);status('Recording '+letter+' consonant… Press Stop '+letter+' when finished.');
 }catch(e){status('Microphone unavailable: '+e.message);}
}
async function previewConsonant(letter){
 try{
  const local=rowRecordings[letter]?.blob;
  const saved=savedRows.find(x=>x.matrix_key==='@C:'+letter&&(x.dialect===$('dialect').value||x.dialect==='both')&&x.prefixAudioUrl);
  const url=local?URL.createObjectURL(local):saved?.prefixAudioUrl;
  if(!url){status('Record '+letter+' first, then press Stop.');return;}
  const audio=new Audio(url);audio.preload='auto';await audio.play();audio.onended=()=>{if(local)URL.revokeObjectURL(url);};status('Playing '+letter+' consonant recording.');
 }catch(e){status('Could not play '+letter+' recording: '+e.message);}
}
async function saveRowConsonant(letter,button){
 const item=rowRecordings[letter];if(!item?.blob){status('Record and stop the '+letter+' consonant first.');return;}
 if(button){button.disabled=true;button.textContent='Saving…';}
 try{await persistConsonant(letter,item.blob);render();}
 catch(e){status('Could not save '+letter+' recording: '+e.message);}
 finally{if(button){button.disabled=false;button.textContent='Save '+letter;}}
}
async function persistConsonant(key,blob){
 if(!isAdmin||!user)throw new Error('Administrator sign-in required.');const dialect=$('dialect').value,matrixKey='@C:'+key;
 let q=await sb.from('bemba_sound_units').select('id').eq('matrix_key',matrixKey).eq('dialect',dialect).maybeSingle();if(q.error)throw q.error;
 const payload={user_id:user.id,unit_text:key,unit_type:'consonant_component',dialect,phonetic_form:'',sound_guide:'',spoken_form:'',matrix_key:matrixKey,english_word_examples:[],english_sound_part:'',notes:'Recorded standalone consonant component for split Bemba sound groups.',source_type:'teacher',source_note:'Consonant Sound Bank',verification_status:'draft',published:false,updated_at:new Date().toISOString()};
 let row;if(q.data){const r=await sb.from('bemba_sound_units').update(payload).eq('id',q.data.id).select().single();if(r.error)throw r.error;row=r.data;}else{const r=await sb.from('bemba_sound_units').insert(payload).select().single();if(r.error)throw r.error;row=r.data;}
 const old=await sb.from('bemba_sound_variations').select('*').eq('sound_unit_id',row.id).eq('variation_no',1).maybeSingle();if(old.data){await sb.from('bemba_sound_variations').delete().eq('id',old.data.id);await sb.storage.from('bemba-voice').remove([old.data.storage_path]);}
 const mime=(blob.type||'audio/webm').split(';')[0],ext=(mime.split('/')[1]||'webm').replace(/[^a-z0-9]/gi,'')||'webm',path=user.id+'/sound-school/'+row.id+'/variation-1.'+ext;
 const up=await sb.storage.from('bemba-voice').upload(path,blob,{contentType:mime,upsert:true});if(up.error)throw up.error;
 const ins=await sb.from('bemba_sound_variations').insert({user_id:user.id,sound_unit_id:row.id,variation_no:1,label:'Standalone '+key+' consonant',storage_path:path,mime_type:mime});if(ins.error)throw ins.error;
 if(rowRecordings[key])rowRecordings[key].blob=null;await loadRows();status('Saved '+key+' consonant recording. You can now test '+key+' plus a taught pair.');
}
function openConsonantBank(){const panel=$('consonantBank');panel.classList.toggle('hidden');}
function setConsonantPreview(blob){if(consonantPreviewUrl)URL.revokeObjectURL(consonantPreviewUrl);consonantPreviewUrl=URL.createObjectURL(blob);$('consonantPreview').src=consonantPreviewUrl;$('consonantPreview').classList.remove('hidden');}
async function saveConsonantSound(){try{if(!consonantBlob){status('Record and stop or upload the consonant first.');return;}const key=$('consonantLetter').value.trim().toUpperCase();await persistConsonant(key,consonantBlob);consonantBlob=null;$('consonantStatus').textContent='Saved '+key+' consonant recording. You can test it in the Bemba sound groups table.';}catch(e){$('consonantStatus').textContent='Could not save consonant: '+e.message;}}
function setupConsonantRecorder(){const rec=$('recordConsonant');rec.addEventListener('click',async()=>{try{if(consonantRecorder?.state==='recording'){consonantRecorder.stop();rec.textContent='Processing…';return;}consonantStream=await navigator.mediaDevices.getUserMedia({audio:true});const chunks=[];const recorder=new MediaRecorder(consonantStream);consonantRecorder=recorder;recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data);};recorder.onstop=()=>{consonantBlob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'});setConsonantPreview(consonantBlob);consonantStream?.getTracks().forEach(t=>t.stop());consonantStream=null;rec.textContent='Record again';$('consonantStatus').textContent='Recording ready. Listen, then press Save consonant recording.';};recorder.start();rec.textContent='■ Stop recording';$('consonantStatus').textContent='Recording consonant… Press Stop recording when finished.';}catch(e){$('consonantStatus').textContent='Microphone unavailable. Upload an audio file instead. '+e.message;}});$('consonantFile').addEventListener('change',e=>{const f=e.target.files?.[0];if(f){consonantBlob=f;setConsonantPreview(f);$('consonantStatus').textContent='Audio file ready. Listen before saving.';}});$('saveConsonant').addEventListener('click',saveConsonantSound);}
function testCombination(key,cellElement){const dialect=$('dialect').value;const built=buildSegments(key,dialect);if(!built.used.length){status('Save this combination first.');return;}playSegments(built.segments,key);}
function runPronunciationTest(text,dialect){
  const output=$('testOutput');
  const button=$('testPhraseButton');
  if(button){button.disabled=true;button.textContent='Preparing sound…';}
  try{
    const built=buildPronunciation(text,dialect);
    const composed=buildSegments(text,dialect);
    const used=[...new Set([...(built.used||[]),...(composed.used||[])])];
    if(!used.length){throw new Error('No saved combinations matched this word or sentence. Teach and save its letter combinations first.');}
    output.textContent='';
    const line=document.createElement('p');
    line.className='test-guide';
    line.textContent='Pronunciation being played: '+(built.pronunciation||'Recorded consonants + typed English approximations');
    output.append(line);
    const matched=document.createElement('p');
    matched.textContent='Saved combinations used: '+used.join(', ');
    output.append(matched);
    if(composed.segments.some(x=>x.type==='audio'||x.type==='missing'))playSegments(composed.segments, /\s/.test(String(text).trim())?'your sentence':'your Bemba word');else if(/\s/.test(String(text).trim()))speakSentenceWords(text,dialect,'your sentence');else speakSound(built.pronunciation,'your Bemba word',false);
  }catch(e){output.textContent=e.message;status(e.message);}
  finally{if(button){button.disabled=false;button.textContent='▶ Test taught sounds';}}
}

async function loadRows(){const {data,error}=await sb.from('bemba_sound_units').select('id,matrix_key,dialect,unit_type,notes,spoken_form,sound_guide,english_reference_word,english_word_examples,english_sound_part').not('matrix_key','is',null);if(error){status('Could not load saved entries: '+error.message);return;}savedRows=data||[];const ids=savedRows.filter(x=>String(x.matrix_key||'').startsWith('@C:')).map(x=>x.id);if(ids.length){const {data:clips}=await sb.from('bemba_sound_variations').select('*').in('sound_unit_id',ids).order('variation_no');for(const clip of (clips||[])){const row=savedRows.find(x=>x.id===clip.sound_unit_id);if(row){const signed=await sb.storage.from('bemba-voice').createSignedUrl(clip.storage_path,3600);if(!signed.error&&signed.data?.signedUrl){if(String(row.matrix_key||'').startsWith('@C:'))row.prefixAudioUrl=signed.data.signedUrl;}}}}status('Loaded '+savedRows.length+' saved pronunciation entries.');}
async function init(){try{const {data,error}=await sb.auth.getSession();if(error)throw error;user=data.session?.user||null;if(!user){$('authStatus').textContent='Please sign in to Shamloko first, then return to this page.';return;}const {data:admin,error:adminError}=await sb.rpc('bemba_is_admin');if(adminError)throw adminError;isAdmin=admin===true;if(!isAdmin){$('authStatus').textContent='This teaching table is restricted to the Shamloko administrator account.';return;}$('authPanel').classList.add('hidden');$('workspace').classList.remove('hidden');await loadRows();render();}catch(e){$('authStatus').textContent='Could not verify your Shamloko session: '+e.message;}}
setupConsonantRecorder();$('openConsonantBank').addEventListener('click',openConsonantBank);
$('loginButton').addEventListener('click',()=>{window.location.href=new URL('../',window.location.href).href;});
const viewButtons=[['singleView','single'],['cvView','cv'],['groupsView','groups']];viewButtons.forEach(([id,name])=>$(id).addEventListener('click',()=>{view=name;viewButtons.forEach(([other])=>$(other).classList.toggle('active',other===id));render();}));$('dialect').addEventListener('change',()=>{render();status('Showing '+$('dialect').selectedOptions[0].text+' entries.');});
$('testPhraseButton').addEventListener('click',()=>{const phrase=$('testPhrase').value.trim();if(!phrase){$('testOutput').textContent='Enter a Bemba word or phrase first.';return;}runPronunciationTest(phrase,$('dialect').value);});
['wordSpeed','sentenceSpeed','wordGap'].forEach(id=>$(id).addEventListener('input',()=>{const value=$(id).value;if(id==='wordSpeed')$('wordSpeedValue').textContent=Number(value).toFixed(2)+'×';if(id==='sentenceSpeed')$('sentenceSpeedValue').textContent=Number(value).toFixed(2)+'×';if(id==='wordGap')$('wordGapValue').textContent=value+' ms';}));
$('stopSpeechButton').addEventListener('click',()=>{speechRunId++;activeSpeechQueue=[];if('speechSynthesis'in window)window.speechSynthesis.cancel();status('Playback stopped.');});
sb.auth.onAuthStateChange(()=>{init();});init();
})();
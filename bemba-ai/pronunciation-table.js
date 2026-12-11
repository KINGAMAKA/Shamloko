(() => {
'use strict';
const URL='https://arfsggndgyezukwuvmad.supabase.co';
const KEY='sb_publishable_Wso8pBQlyjISd5Qqv-FqyQ_J0fQSHor';
const $=id=>document.getElementById(id);
const authStorage={getItem:k=>{const pref=localStorage.getItem('shamloko_remember');if(pref==='0')return sessionStorage.getItem(k);return localStorage.getItem(k)||sessionStorage.getItem(k);},setItem:(k,v)=>(localStorage.getItem('shamloko_remember')==='0'?sessionStorage:localStorage).setItem(k,v),removeItem:k=>{localStorage.removeItem(k);sessionStorage.removeItem(k);}};
const sb=window.supabase.createClient(URL,KEY,{auth:{storage:authStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let user=null,isAdmin=false,savedRows=[],view='vowels';
const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
function status(msg){$('status').textContent=msg;}
function parseNotation(raw){const value=String(raw||'').trim().toUpperCase();if(!value)return null;const m=value.match(/^([^()]+)\(([^()]+)\)$/);if(m){const spoken=m[1].trim(),remainder=m[2].trim();return {spoken,reference:spoken+remainder,raw:value};}return {spoken:value,reference:value,raw:value};}
function toNotation(spoken,ref){if(!ref)return spoken||'';if(ref.startsWith(spoken))return spoken+'('+ref.slice(spoken.length)+')';return ref;}
function cell(key,kind){const td=document.createElement('td');const label=document.createElement('div');label.className='cell-key';label.textContent=key;td.append(label);const existing=savedRows.find(x=>x.matrix_key===key&&x.dialect===$('dialect').value);const refs=Array.isArray(existing?.english_word_examples)?existing.english_word_examples:[];const spoken=existing?.spoken_form||existing?.sound_guide||'';for(let i=0;i<3;i++){const input=document.createElement('input');input.className='entry-input';input.type='text';input.maxLength=100;input.autocomplete='off';input.spellcheck=false;input.dataset.key=key;input.dataset.slot=String(i);input.placeholder='Sound example '+(i+1)+' · e.g. CHA(T)';input.value=refs[i]?toNotation(spoken,refs[i]):(i===0&&!refs.length&&spoken?spoken:'');td.append(input);}const test=document.createElement('button');test.type='button';test.className='test-cell';test.textContent='▶ Test '+key;test.addEventListener('click',()=>testCombination(key,td));td.append(test);return td;}
function render(){const wrap=$('tableWrap');wrap.innerHTML='';const scroller=document.createElement('div');scroller.className='table-scroll';const table=document.createElement('table');table.className='pron-table';const thead=document.createElement('thead'),hr=document.createElement('tr');const corner=document.createElement('th');corner.className='row-head';corner.textContent='A–Z';hr.append(corner);const cols=view==='vowels'?['A','E','I','O','U']:letters;cols.forEach(c=>{const th=document.createElement('th');th.textContent=c;hr.append(th);});const saveHead=document.createElement('th');saveHead.textContent='Save';hr.append(saveHead);thead.append(hr);table.append(thead);const tbody=document.createElement('tbody');letters.forEach(first=>{const tr=document.createElement('tr');const rowHead=document.createElement('th');rowHead.className='row-head';rowHead.textContent=first;tr.append(rowHead);cols.forEach(second=>tr.append(cell(first+second,view==='vowels'?'matrix_cv':'matrix_pair')));const saveTd=document.createElement('td');saveTd.className='row-save';const btn=document.createElement('button');btn.className='save-row';btn.type='button';btn.textContent='Save '+first;btn.addEventListener('click',()=>saveRow(first,cols));saveTd.append(btn);tr.append(saveTd);tbody.append(tr);});table.append(tbody);scroller.append(table);wrap.append(scroller);const note=document.createElement('p');note.className='empty-note';note.textContent=view==='vowels'?'Vowel view: A–Z down the side, with A/E/I/O/U across the top.':'Complete pair view: every second letter A–Z is available, including AB, AF, AK, KB, ND and MP. Swipe horizontally to see the full table.';wrap.append(note);}
async function saveRow(first,cols){if(!isAdmin||!user){status('Only the Shamloko administrator can save this table.');return;}const dialect=$('dialect').value;const tr=[...document.querySelectorAll('tbody tr')].find(x=>x.querySelector('.row-head')?.textContent===first);if(!tr)return;const inputs=[...tr.querySelectorAll('input.entry-input')];const entries=[];for(let i=0;i<cols.length;i++){const key=first+cols[i],parsed=[0,1,2].map(n=>parseNotation(inputs[i*3+n]?.value)).filter(Boolean);if(!parsed.length)continue;const main=parsed[0];const refs=parsed.map(x=>x.reference||x.spoken).filter(Boolean);entries.push({user_id:user.id,unit_text:key,unit_type:view==='vowels'?'matrix_cv':'matrix_pair',dialect,phonetic_form:'',sound_guide:main.spoken,spoken_form:main.spoken,english_reference_word:refs[0]||'',matrix_key:key,english_word_examples:refs.slice(0,3),english_sound_part:main.spoken,syllable_breakdown:'',position:'any',example_word:'',example_meaning:'',notes:'Teacher-entered in the standalone pronunciation table. Up to three English reference words; bracketed remainder completes the reference word and is not part of the intended spoken sound. The first example defines the main spoken form; other examples are supporting comparisons.',source_type:'teacher',source_note:'Standalone Pronunciation Table',verification_status:'draft',published:false,updated_at:new Date().toISOString()});}
if(!entries.length){status('No entries in row '+first+' to save. Empty cells are allowed.');return;}const btn=tr.querySelector('.save-row');btn.disabled=true;btn.textContent='Saving…';const {error}=await sb.from('bemba_sound_units').upsert(entries,{onConflict:'matrix_key,dialect'});btn.disabled=false;btn.textContent='Save '+first;if(error){status('Save failed for '+first+': '+error.message+'. Check that the pronunciation matrix SQL migration has been run.');return;}await loadRows();render();status('✓ SAVED: '+entries.length+' pronunciation combinations in row '+first+'. Your saved rules are now available to the Bemba AI pronunciation coach.');}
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
function testCombination(key,cellElement){
  const dialect=$('dialect').value;
  const saved=savedRows.find(x=>x.matrix_key===key&&(x.dialect===dialect||x.dialect==='both'));
  const spoken=cleanSpoken(saved?.spoken_form||saved?.sound_guide||'');
  if(!spoken){status('Save at least one reference example for '+key+' before testing.');return;}
  speakSound(spoken,key);
}
function runPronunciationTest(text,dialect){
  const output=$('testOutput');
  const button=$('testPhraseButton');
  if(button){button.disabled=true;button.textContent='Preparing sound…';}
  try{
    const built=buildPronunciation(text,dialect);
    if(!built.used.length){throw new Error('No saved combinations matched this word or sentence. Teach and save its letter combinations first.');}
    output.textContent='';
    const line=document.createElement('p');
    line.className='test-guide';
    line.textContent='Pronunciation being played: '+built.pronunciation;
    output.append(line);
    const matched=document.createElement('p');
    matched.textContent='Saved combinations used: '+built.used.join(', ');
    output.append(matched);
    if(/\s/.test(String(text).trim()))speakSentenceWords(text,dialect,'your sentence');else speakSound(built.pronunciation,'your Bemba word',false);
  }catch(e){output.textContent=e.message;status(e.message);}
  finally{if(button){button.disabled=false;button.textContent='▶ Test taught sounds';}}
}

async function loadRows(){const {data,error}=await sb.from('bemba_sound_units').select('matrix_key,dialect,spoken_form,sound_guide,english_reference_word,english_word_examples,english_sound_part').not('matrix_key','is',null);if(error){status('Could not load saved entries: '+error.message);return;}savedRows=data||[];status('Loaded '+savedRows.length+' saved pronunciation entries.');}
async function init(){try{const {data,error}=await sb.auth.getSession();if(error)throw error;user=data.session?.user||null;if(!user){$('authStatus').textContent='Please sign in to Shamloko first, then return to this page.';return;}const {data:admin,error:adminError}=await sb.rpc('bemba_is_admin');if(adminError)throw adminError;isAdmin=admin===true;if(!isAdmin){$('authStatus').textContent='This teaching table is restricted to the Shamloko administrator account.';return;}$('authPanel').classList.add('hidden');$('workspace').classList.remove('hidden');await loadRows();render();}catch(e){$('authStatus').textContent='Could not verify your Shamloko session: '+e.message;}}
$('loginButton').addEventListener('click',()=>{window.location.href=new URL('../',window.location.href).href;});$('vowelView').addEventListener('click',()=>{view='vowels';$('vowelView').classList.add('active');$('allView').classList.remove('active');render();});$('allView').addEventListener('click',()=>{view='all';$('allView').classList.add('active');$('vowelView').classList.remove('active');render();});$('dialect').addEventListener('change',()=>{render();status('Showing '+$('dialect').selectedOptions[0].text+' entries.');});
$('testPhraseButton').addEventListener('click',()=>{const phrase=$('testPhrase').value.trim();if(!phrase){$('testOutput').textContent='Enter a Bemba word or phrase first.';return;}runPronunciationTest(phrase,$('dialect').value);});
['wordSpeed','sentenceSpeed','wordGap'].forEach(id=>$(id).addEventListener('input',()=>{const value=$(id).value;if(id==='wordSpeed')$('wordSpeedValue').textContent=Number(value).toFixed(2)+'×';if(id==='sentenceSpeed')$('sentenceSpeedValue').textContent=Number(value).toFixed(2)+'×';if(id==='wordGap')$('wordGapValue').textContent=value+' ms';}));
$('stopSpeechButton').addEventListener('click',()=>{speechRunId++;activeSpeechQueue=[];if('speechSynthesis'in window)window.speechSynthesis.cancel();status('Playback stopped.');});
sb.auth.onAuthStateChange(()=>{init();});init();
})();
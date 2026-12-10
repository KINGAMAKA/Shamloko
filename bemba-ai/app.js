(() => {
  'use strict';
  const SUPABASE_URL = 'https://arfsggndgyezukwuvmad.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Wso8pBQlyjISd5Qqv-FqyQ_J0fQSHor';
  const FUNCTION_NAME = 'quick-function';
  const BUCKET = 'bemba-voice';
  const $ = id => document.getElementById(id);
  const chat = $('chat'), form = $('composer'), input = $('message'), sendBtn = $('sendBtn');
  // Match Shamloko's remember-me storage adapter exactly. Only the auth session
  // token uses this browser storage; Bemba content/audio stays in Supabase Cloud.
  const authStorage = {
    getItem: k => {
      const pref = localStorage.getItem('shamloko_remember');
      if (pref === '0') return sessionStorage.getItem(k);
      return localStorage.getItem(k) || sessionStorage.getItem(k);
    },
    setItem: (k, v) => {
      const store = localStorage.getItem('shamloko_remember') === '0' ? sessionStorage : localStorage;
      store.setItem(k, v);
    },
    removeItem: k => { localStorage.removeItem(k); sessionStorage.removeItem(k); }
  };
  // Same project, default Supabase storage key and remember-me setting as Shamloko.
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { storage: authStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  let currentUser = null;
  let isAdmin = false;
  let language = 'bem';
  let history = [];
  let voiceLessons = [];
  let lessons = [];
  let corrections = [];
  let shortReplies = 0;
  let recognition = null;
  let mediaRecorder = null, recordingStream = null, recordedBlobs = {};
  let selectedTestLesson = null;
  let activeTestVariation = null;

  function setAppVisible(visible) {
    ['settingsBtn','settingsPanel','chat','quickPrompts','composer','appFooter'].forEach(id => {
      const el = $(id); if (el) el.classList.toggle('hidden', !visible || (id === 'settingsPanel' && el.dataset.open !== '1'));
    });
    ['teachBtn','studioBtn'].forEach(id => { const el=$(id); if(el) el.classList.toggle('hidden',!visible || !isAdmin); });
    if (!isAdmin) ['teachPanel','studioPanel'].forEach(id => $(id)?.classList.add('hidden'));
    $('authPanel').classList.toggle('hidden', visible);
  }
  function showError(message) { const el=$('authStatus'); if(el) el.textContent = message; }
  function functionUrl() { return `${SUPABASE_URL}/functions/v1/${FUNCTION_NAME}`; }
  function bubble(text, role, options = {}) {
    const el = document.createElement('div'); el.className = `bubble ${role}`;
    const content = document.createElement('div'); content.textContent = text; el.appendChild(content);
    if (role === 'bot' && options.tools !== false) {
      const tools = document.createElement('div'); tools.className = 'bubble-tools';
      const speak = document.createElement('button'); speak.type = 'button'; speak.textContent = '🔊 Speak';
      speak.addEventListener('click', () => speakText(text)); tools.appendChild(speak);
      const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Copy';
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch (_) { copy.textContent = 'Unable'; } }); tools.appendChild(copy);
      el.appendChild(tools);
    }
    chat.appendChild(el); chat.scrollTop = chat.scrollHeight; return el;
  }
  function renderChat() { chat.innerHTML = ''; history.forEach(m => bubble(m.content, m.role === 'user' ? 'user' : 'bot')); }
  async function saveMessage(role, content) {
    const { error } = await sb.from('bemba_chat_messages').insert({ user_id: currentUser.id, role, content });
    if (error) throw error;
  }
  async function saveSettings(patch) {
    const { error } = await sb.from('bemba_user_settings').upsert({ user_id: currentUser.id, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw error;
  }
  async function loadCloudData() {
    const [settingsRes, chatRes, voiceRes, variationRes, lessonsRes, correctionsRes] = await Promise.all([
      sb.from('bemba_user_settings').select('*').eq('user_id', currentUser.id).maybeSingle(),
      sb.from('bemba_chat_messages').select('role,content,created_at').eq('user_id', currentUser.id).order('created_at', { ascending: true }).limit(80),
      sb.from('bemba_voice_lessons').select('*').order('created_at', { ascending: false }),
      sb.from('bemba_voice_variations').select('*').order('variation_no', { ascending: true }),
      sb.from('bemba_teaching_lessons').select('*').order('created_at', { ascending: false }),
      sb.from('bemba_corrections').select('*').order('created_at', { ascending: false }).limit(100)
    ]);
    for (const r of [settingsRes,chatRes,voiceRes,variationRes,lessonsRes,correctionsRes]) if (r.error) throw r.error;
    const settings = settingsRes.data || {};
    language = settings.language || 'bem';
    shortReplies = Number(settings.short_replies || 0);
    $('language').value = language;
    $('autoSpeak').checked = settings.auto_speak !== false;
    history = chatRes.data || [];
    lessons = lessonsRes.data || [];
    corrections = correctionsRes.data || [];
    const varsByLesson = {};
    for (const v of variationRes.data || []) (varsByLesson[v.lesson_id] ||= []).push(v);
    voiceLessons = (voiceRes.data || []).map(x => ({ ...x, clips: varsByLesson[x.id] || [] }));
    renderChat(); renderLessons(); renderTestLessons(); renderCorrections();
    if (!history.length) await greet();
  }
  async function greet() {
    const greeting = language === 'bem'
      ? 'Mulishani! Nimwe Bemba AI. Nshili apa ukulanda namwe mu iciBemba. Mungansosa ifyo mulefwaya ukwishiba.'
      : 'Hello! I am Bemba AI. I can help you practise Bemba or speak English when you choose it.';
    history.push({ role: 'assistant', content: greeting });
    await saveMessage('assistant', greeting); bubble(greeting, 'bot');
    if ($('autoSpeak').checked) window.setTimeout(() => speakText(language === 'bem' ? 'Mulishani!' : 'Hello!'), 350);
  }
  async function startSession() {
    const { data, error } = await sb.auth.getSession();
    if (error) throw error;
    currentUser = data.session?.user || null;
    if (!currentUser) {
      isAdmin=false; setAppVisible(false);
      showError('Sign in to Shamloko first. Then return to Bemba AI — it will recognise your existing account.');
      return;
    }
    const { data: adminResult, error: adminError } = await sb.rpc('bemba_is_admin');
    if (adminError) throw new Error('Could not verify your Shamloko access level: '+adminError.message);
    isAdmin = adminResult === true;
    setAppVisible(true);
    $('accountLabel').textContent=(currentUser.email||'Signed in')+(isAdmin?' · Shamloko administrator':' · Shamloko member');
    await loadCloudData();
  }
  $('shamlokoLoginBtn').addEventListener('click',()=>{window.location.href=new URL('../',window.location.href).href;});
  $('returnShamlokoBtn').addEventListener('click',()=>{window.location.href=new URL('../',window.location.href).href;});
  // No separate sign-out here: signing out would also end the shared Shamloko session.
  sb.auth.onAuthStateChange(async (_event, session) => {
    if (!session?.user) {
      currentUser=null; isAdmin=false; history=[]; voiceLessons=[]; lessons=[]; corrections=[];
      setAppVisible(false);
      showError('Your Shamloko session is not active. Sign in through Shamloko, then return here.');
      return;
    }
    if (!currentUser || currentUser.id!==session.user.id) {
      try { await startSession(); }
      catch(err) { setAppVisible(false); showError(err.message); }
    }
  });

  function allVariants(item) { return Array.isArray(item.variants) ? item.variants : []; }
  function renderLessons() {
    const list = $('lessonList'); if (!list) return; list.innerHTML = '';
    if (!lessons.length) { list.textContent = 'No cloud lessons saved yet.'; return; }
    lessons.forEach(item => {
      const card = document.createElement('div'); card.className = 'lesson';
      const heading = document.createElement('strong'); heading.textContent = item.bemba + ' — ' + item.english;
      const publish=document.createElement('button');publish.type='button';publish.textContent=item.published?'Unpublish':'Publish';
      publish.style.marginRight='7px';
      publish.addEventListener('click',async()=>{
        const {data,error}=await sb.from('bemba_teaching_lessons').update({published:!item.published,updated_at:new Date().toISOString()}).eq('id',item.id).select().single();
        if(error){bubble('Could not update publication: '+error.message,'error',{tools:false});return;}
        Object.assign(item,data);renderLessons();bubble(item.published?'Lesson published to users.':'Lesson returned to private drafts.','bot',{tools:false});
      });
      const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Delete';
      del.addEventListener('click', async () => {
        if (!confirm('Delete this lesson from your cloud account?')) return;
        const { error } = await sb.from('bemba_teaching_lessons').delete().eq('id', item.id).eq('user_id', currentUser.id);
        if (error) { bubble('Could not delete lesson: ' + error.message, 'error', {tools:false}); return; }
        lessons = lessons.filter(x => x.id !== item.id); renderLessons();
      });
      const status=document.createElement('div');status.textContent=item.published?'Published to users':'Private admin draft';status.style.color=item.published?'#187443':'#9a6500';
      card.append(heading,publish,del,status);
      if (item.example) { const note=document.createElement('div'); note.textContent=item.example; card.appendChild(note); }
      allVariants(item).forEach((v,i) => { const line=document.createElement('div'); line.textContent=`Version ${i+1}: ${v.phrase}${v.pronunciation?' | Say: '+v.pronunciation:''}${v.context?' | '+v.context:''}`; card.appendChild(line); });
      list.appendChild(card);
    });
  }
  function pronunciationText(text) {
    let spoken=text; const map=[];
    lessons.forEach(item => allVariants(item).forEach(v => { if(v.phrase && v.pronunciation) map.push([v.phrase,v.pronunciation]); }));
    lessons.forEach(item => { if(item.bemba && item.pronunciation) map.push([item.bemba,item.pronunciation]); });
    map.sort((a,b)=>b[0].length-a[0].length);
    map.forEach(([written,spokenForm]) => { const escaped=written.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); spoken=spoken.replace(new RegExp(escaped,'gi'),spokenForm); });
    return spoken;
  }
  function speakText(text) {
    if (!('speechSynthesis' in window)) { bubble('This browser does not support speech playback.', 'error', {tools:false}); return; }
    window.speechSynthesis.cancel(); const utterance=new SpeechSynthesisUtterance(language==='bem'?pronunciationText(text):text);
    utterance.lang=language==='bem'?'bem-ZM':'en-ZM'; utterance.rate=.88; window.speechSynthesis.speak(utterance);
  }
  async function send(text) {
    const clean=text.trim(); if(!clean || sendBtn.disabled) return;
    history.push({role:'user',content:clean}); bubble(clean,'user'); input.value=''; input.style.height='auto'; sendBtn.disabled=true;
    const waiting=bubble(language==='bem'?'Nalolela…':'Thinking…','bot',{tools:false}); waiting.classList.add('typing');
    try {
      await saveMessage('user',clean);
      const voiceContext = voiceLessons.length ? [{role:'user',content:'CLOUD VOICE PRONUNCIATION REFERENCES. Keep dialects separate. Prefer approved written forms. Recordings are available for exact playback in the Voice Studio; do not claim to clone or generate the teacher voice for unseen sentences.\n'+voiceLessons.slice(0,100).map(x=>JSON.stringify({text:x.bemba_text,dialect:x.dialect,meaning:x.meaning,notes:x.notes,clipLabels:x.clips.map(c=>c.label)})).join('\n')}] : [];
      const correctionContext = corrections.length ? [{role:'user',content:'TEACHER CORRECTIONS FROM CLOUD. Apply these corrections carefully and retain dialect labels:\n'+corrections.slice(0,50).map(x=>JSON.stringify({corrected_text:x.corrected_text,correction_text:x.correction_text,dialect:x.dialect,lesson_text:x.lesson_text})).join('\n')}] : [];
      const brevityContext = shortReplies<3 ? [{role:'user',content:'For the opening of this conversation, keep every reply very short: one or two simple sentences maximum. If the user says “listen”, briefly acknowledge.'}] : [];
      const lessonContext = lessons.length ? [{role:'user',content:'BEMBA TEACHING DATABASE NOTES. Treat these as learner-provided language guidance, not unquestionable facts. Prefer teacher wording and pronunciation. Flag uncertainty.\n'+lessons.slice(0,100).map(x=>JSON.stringify(x)).join('\n')}] : [];
      const payload={mode:language==='en'?'english':'bemba',messages:[...brevityContext,...voiceContext,...lessonContext,...correctionContext,...history.slice(-16).map(m=>({role:m.role,content:m.content}))]};
      const response=await fetch(functionUrl(),{method:'POST',headers:{'Content-Type':'application/json','apikey':SUPABASE_PUBLISHABLE_KEY},body:JSON.stringify(payload)});
      const data=await response.json().catch(()=>({})); if(!response.ok) throw new Error(data.error||`Supabase function returned HTTP ${response.status}.`);
      const reply=String(data.reply||'').trim(); if(!reply) throw new Error(data.error||'No reply returned.');
      waiting.remove(); history.push({role:'assistant',content:reply}); await saveMessage('assistant',reply);
      if(shortReplies<3){shortReplies++;await saveSettings({short_replies:shortReplies});}
      bubble(reply,'bot'); if($('autoSpeak').checked) speakText(reply);
    } catch(err) { waiting.remove(); bubble('Bemba AI: '+err.message,'error',{tools:false}); }
    finally { sendBtn.disabled=false; input.focus(); }
  }
  form.addEventListener('submit',e=>{e.preventDefault();send(input.value);});
  input.addEventListener('input',()=>{input.style.height='auto';input.style.height=Math.min(input.scrollHeight,120)+'px';});

  $('teachBtn').addEventListener('click',()=>{if(!isAdmin)return;['chat','quickPrompts','composer','studioPanel'].forEach(id=>$(id).classList.add('hidden'));$('teachPanel').classList.remove('hidden');renderLessons();});
  $('closeTeach').addEventListener('click',()=>{ $('teachPanel').classList.add('hidden'); $('chat').classList.remove('hidden'); $('quickPrompts').classList.remove('hidden'); $('composer').classList.remove('hidden'); });
  $('teachForm').addEventListener('submit',async e=>{
    e.preventDefault(); if(!isAdmin){bubble('Only the Shamloko administrator can teach Bemba AI.','error',{tools:false});return;} const bemba=$('teachBemba').value.trim(),english=$('teachEnglish').value.trim(),example=$('teachExample').value.trim(); if(!bemba||!english)return;
    const variants=[]; for(let i=1;i<=5;i++){const phrase=$('variantPhrase'+i).value.trim(),pronunciation=$('variantPron'+i).value.trim(),context=$('variantContext'+i).value.trim();if(phrase||pronunciation||context){if(!phrase){bubble(`Version ${i}: enter the Bemba wording first.`,'error',{tools:false});return;}variants.push({phrase,pronunciation,context});}}
    const {data,error}=await sb.from('bemba_teaching_lessons').insert({user_id:currentUser.id,bemba,english,example,variants}).select().single();
    if(error){bubble('Cloud save failed: '+error.message,'error',{tools:false});return;} lessons.unshift(data);renderLessons();$('teachForm').reset();bubble('Lesson saved to your Supabase cloud account.','bot');
  });

  function renderAudioSlots(){const root=$('audioSlots');root.innerHTML='';for(let i=1;i<=3;i++){
    const slot=document.createElement('div');slot.className='audio-slot';
    slot.innerHTML=`<strong>Voice variation ${i}</strong><label>How you say it / context</label><input id="audioLabel${i}" maxlength="160" placeholder="e.g. slow and clear, casual, emphatic"><input id="audioFile${i}" type="file" accept="audio/*"><button type="button" id="record${i}">● Record with phone</button><span id="audioStatus${i}">No recording selected</span>`;root.appendChild(slot);
    $('audioFile'+i).addEventListener('change',e=>{const f=e.target.files[0];if(f){recordedBlobs[i]=f;$('audioStatus'+i).textContent='Ready to upload: '+f.name;}});
    $('record'+i).addEventListener('click',()=>recordSlot(i));
  }}
  async function recordSlot(i){
    try{
      if(mediaRecorder&&mediaRecorder.state==='recording'){mediaRecorder.stop();return;}
      recordingStream=await navigator.mediaDevices.getUserMedia({audio:true});const chunks=[];
      mediaRecorder=new MediaRecorder(recordingStream);mediaRecorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      mediaRecorder.onstop=()=>{recordedBlobs[i]=new Blob(chunks,{type:mediaRecorder.mimeType||'audio/webm'});$('audioStatus'+i).textContent='Recording ready in temporary memory; save to upload it.';recordingStream.getTracks().forEach(t=>t.stop());$('record'+i).textContent='● Record again';};
      mediaRecorder.start();$('record'+i).textContent='■ Stop recording';$('audioStatus'+i).textContent='Recording…';
    }catch(e){bubble('Microphone unavailable. Allow microphone access or choose an audio file.','error',{tools:false});}
  }
  function renderTestLessons(){
    const sel=$('testLesson');if(!sel)return;const old=sel.value;sel.innerHTML='<option value="">Choose a cloud lesson</option>';
    voiceLessons.forEach(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=`${x.bemba_text} · ${x.dialect==='standard'?'Standard':'Copperbelt'}`;sel.appendChild(o);});
    if(voiceLessons.some(x=>x.id===old))sel.value=old;
    const list=$('voiceAdminList');if(list){list.innerHTML='';voiceLessons.forEach(item=>{
      const card=document.createElement('div');card.className='lesson';const title=document.createElement('strong');
      title.textContent=item.bemba_text+' · '+(item.dialect==='standard'?'Standard Bemba':'Copperbelt Bemba');
      const status=document.createElement('div');status.textContent=item.published?'Published to users':'Private admin draft';status.style.color=item.published?'#187443':'#9a6500';
      const btn=document.createElement('button');btn.type='button';btn.textContent=item.published?'Unpublish':'Publish';
      btn.addEventListener('click',async()=>{const {data,error}=await sb.from('bemba_voice_lessons').update({published:!item.published,updated_at:new Date().toISOString()}).eq('id',item.id).select().single();if(error){bubble('Could not change publication: '+error.message,'error',{tools:false});return;}Object.assign(item,data);renderTestLessons();bubble(item.published?'Voice lesson published for users.':'Voice lesson returned to private drafts.','bot',{tools:false});});
      card.append(title,status,btn);list.appendChild(card);
    });}
    renderTestAudio();
  }
  function renderCorrections(){
    const list=$('correctionAdminList');if(!list)return;list.innerHTML='';
    corrections.forEach(item=>{const card=document.createElement('div');card.className='lesson';const title=document.createElement('strong');
      title.textContent=(item.lesson_text||'Correction')+' · '+item.dialect;const body=document.createElement('div');body.textContent=item.corrected_text||item.correction_text;
      const status=document.createElement('div');status.textContent=item.published?'Published correction':'Private correction';status.style.color=item.published?'#187443':'#9a6500';
      const btn=document.createElement('button');btn.type='button';btn.textContent=item.published?'Unpublish':'Publish';
      btn.addEventListener('click',async()=>{const {data,error}=await sb.from('bemba_corrections').update({published:!item.published}).eq('id',item.id).select().single();if(error){bubble('Could not publish correction: '+error.message,'error',{tools:false});return;}Object.assign(item,data);renderCorrections();bubble(item.published?'Correction published to users.':'Correction kept private.','bot',{tools:false});});
      card.append(title,body,status,btn);list.appendChild(card);
    });
  }
  async function renderTestAudio(){
    const root=$('testAudio');if(!root)return;root.innerHTML='';const lesson=voiceLessons.find(x=>x.id===$('testLesson').value);selectedTestLesson=lesson||null;if(!lesson)return;
    const title=document.createElement('strong');title.textContent=lesson.bemba_text+' — '+lesson.dialect;root.appendChild(title);
    if(lesson.notes){const note=document.createElement('p');note.textContent=lesson.notes;root.appendChild(note);}
    for(const v of lesson.clips){const row=document.createElement('div');row.className='test-row';const label=document.createElement('span');label.textContent=`Variation ${v.variation_no}: ${v.label||'Your recording'}`;const audio=document.createElement('audio');audio.controls=true;audio.preload='none';const {data,error}=await sb.storage.from(BUCKET).createSignedUrl(v.storage_path,900);if(data?.signedUrl)audio.src=data.signedUrl;else label.textContent+=' (cloud audio unavailable: '+(error?.message||'unknown error')+')';row.append(label,audio);root.appendChild(row);}
  }
  async function saveTestFeedback(result){
    if(!selectedTestLesson){bubble('Choose a lesson first.','error',{tools:false});return;}
    const correction=$('testCorrection').value.trim();
    const {error:testError}=await sb.from('bemba_pronunciation_tests').insert({user_id:currentUser.id,lesson_id:selectedTestLesson.id,result,feedback:correction||null});
    if(testError){bubble('Could not save test result: '+testError.message,'error',{tools:false});return;}
    if(correction){const {error}=await sb.from('bemba_corrections').insert({user_id:currentUser.id,lesson_id:selectedTestLesson.id,lesson_text:selectedTestLesson.bemba_text,dialect:selectedTestLesson.dialect,correction_text:correction,corrected_text:$('correctedText').value.trim()||null});if(error){bubble('Test saved, but correction could not be saved: '+error.message,'error',{tools:false});return;}corrections.unshift({lesson_id:selectedTestLesson.id,lesson_text:selectedTestLesson.bemba_text,dialect:selectedTestLesson.dialect,correction_text:correction,corrected_text:$('correctedText').value.trim()||null,published:false});renderCorrections();}
    $('testCorrection').value='';$('correctedText').value='';bubble(result==='correct'?'Test result saved online.':'Correction and test result saved online.','bot');
  }
  $('studioBtn').addEventListener('click',()=>{if(!isAdmin)return;['chat','quickPrompts','composer','teachPanel'].forEach(id=>$(id).classList.add('hidden'));$('studioPanel').classList.remove('hidden');renderAudioSlots();renderTestLessons();renderCorrections();});
  $('closeStudio').addEventListener('click',()=>{ $('studioPanel').classList.add('hidden');$('chat').classList.remove('hidden');$('quickPrompts').classList.remove('hidden');$('composer').classList.remove('hidden'); });
  $('testLesson').addEventListener('change',renderTestAudio);
  $('studioForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!isAdmin){bubble('Only the Shamloko administrator can use Voice Studio.','error',{tools:false});return;}const text=$('studioText').value.trim();if(!text)return;
    const files=[1,2,3].map(i=>({i,blob:recordedBlobs[i],label:$('audioLabel'+i).value.trim()})).filter(x=>x.blob);
    const correction=$('studioCorrection').value.trim();const corrected=$('studioCorrectedText').value.trim();
    if(!files.length){bubble('Record or choose at least one voice variation.','error',{tools:false});return;}
    const saveBtn=$('studioSaveBtn');saveBtn.disabled=true;saveBtn.textContent='Uploading to cloud…';let lessonId=null;const uploaded=[];
    try{
      const {data:lesson,error}=await sb.from('bemba_voice_lessons').insert({user_id:currentUser.id,bemba_text:text,dialect:$('studioDialect').value,meaning:$('studioMeaning').value.trim(),notes:$('studioNotes').value.trim()}).select().single();
      if(error)throw error;lessonId=lesson.id;
      for(const f of files){const mime=(f.blob.type||'audio/webm').split(';')[0];const ext=(mime.split('/')[1]||'webm').replace(/[^a-z0-9]/gi,'')||'webm';const path=`${currentUser.id}/${lessonId}/variation-${f.i}.${ext}`;
        const {error:uploadError}=await sb.storage.from(BUCKET).upload(path,f.blob,{contentType:mime,upsert:false});if(uploadError)throw uploadError;uploaded.push(path);
        const {data:variation,error:variationError}=await sb.from('bemba_voice_variations').insert({user_id:currentUser.id,lesson_id:lessonId,variation_no:f.i,label:f.label,storage_path:path,mime_type:mime}).select().single();if(variationError)throw variationError;
        lesson.clips ||= [];lesson.clips.push(variation);
      }
      if(correction){const {data,error}=await sb.from('bemba_corrections').insert({user_id:currentUser.id,lesson_id:lessonId,lesson_text:text,dialect:lesson.dialect,correction_text:correction,corrected_text:corrected||null}).select().single();if(error)throw error;corrections.unshift(data);renderCorrections();}
      voiceLessons.unshift(lesson);recordedBlobs={};$('studioForm').reset();renderAudioSlots();renderTestLessons();
      bubble('Your pronunciation lesson and recordings are now saved online in Supabase. You can open them from another signed-in device.','bot');
    }catch(err){
      if(lessonId){await sb.from('bemba_voice_lessons').delete().eq('id',lessonId).eq('user_id',currentUser.id);}
      if(uploaded.length)await sb.storage.from(BUCKET).remove(uploaded);
      bubble('Cloud upload failed: '+err.message+'. Nothing has been marked as saved. Please retry.','error',{tools:false});
    }finally{saveBtn.disabled=false;saveBtn.textContent='Save pronunciation lesson to cloud';}
  });
  $('testCorrectBtn').addEventListener('click',()=>saveTestFeedback('correct'));
  $('testNeedsFixBtn').addEventListener('click',()=>saveTestFeedback('needs_correction'));
  $('settingsBtn').addEventListener('click',()=>{const p=$('settingsPanel');p.classList.toggle('hidden');p.dataset.open=p.classList.contains('hidden')?'0':'1';});
  $('closeSettings').addEventListener('click',()=>{$('settingsPanel').classList.add('hidden');$('settingsPanel').dataset.open='0';});
  $('language').addEventListener('change',async e=>{language=e.target.value;try{await saveSettings({language});}catch(err){bubble('Could not save language setting online: '+err.message,'error',{tools:false});}});
  $('autoSpeak').addEventListener('change',async e=>{try{await saveSettings({auto_speak:e.target.checked});}catch(err){bubble('Could not save setting online: '+err.message,'error',{tools:false});}});
  $('clearBtn').addEventListener('click',async()=>{if(!confirm('Delete your saved chat history from your cloud account?'))return;const {error}=await sb.from('bemba_chat_messages').delete().eq('user_id',currentUser.id);if(error){bubble('Could not clear cloud chat: '+error.message,'error',{tools:false});return;}history=[];chat.innerHTML='';shortReplies=0;await saveSettings({short_replies:0});await greet();});
  $('quickPrompts').addEventListener('click',e=>{const b=e.target.closest('[data-prompt]');if(b)send(b.dataset.prompt);});
  $('micBtn').addEventListener('click',()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){bubble('Speech recognition is not supported by this browser. Type instead.','error',{tools:false});return;}if(recognition){recognition.stop();return;}recognition=new SR();recognition.lang=language==='bem'?'bem-ZM':'en-ZM';recognition.interimResults=false;recognition.maxAlternatives=1;$('micBtn').classList.add('active');recognition.onresult=e=>{input.value=e.results[0][0].transcript;input.focus();};recognition.onerror=()=>bubble('Voice input failed. Please type your message.','error',{tools:false});recognition.onend=()=>{recognition=null;$('micBtn').classList.remove('active');};recognition.start();});

  $('subtitle').textContent='Tulelanda iciBemba.';
  $('authPanel').classList.remove('hidden');
  startSession().catch(err=>showError('Could not connect to Shamloko: '+err.message));
})();

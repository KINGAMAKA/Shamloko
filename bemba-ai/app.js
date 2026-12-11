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
  let chatDialect = 'standard';
  let history = [];
  let voiceLessons = [];
  let soundUnits = [];
  let languageRules = [];
  let soundUnitEditingId = null;
  let lessons = [];
  let corrections = [];
  let shortReplies = 0;
  let recognition = null;
  let mediaRecorder = null, recordingStream = null, recordedBlobs = {}, previewUrls = {};
  let soundRecordedBlobs = {}, soundPreviewUrls = {}, soundMediaRecorder = null, soundRecordingStream = null;
  let selectedTestLesson = null;
  let activeTestVariation = null;

  function setAppVisible(visible) {
    ['settingsBtn','settingsPanel','chat','quickPrompts','composer','appFooter'].forEach(id => {
      const el = $(id); if (el) el.classList.toggle('hidden', !visible || (id === 'settingsPanel' && el.dataset.open !== '1'));
    });
    const teacherNav=$('teacherNav'); if(teacherNav) teacherNav.classList.toggle('hidden',!visible || !isAdmin);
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
    const [settingsRes, chatRes, voiceRes, variationRes, lessonsRes, correctionsRes, soundRes, soundVariationRes, languageRuleRes] = await Promise.all([
      sb.from('bemba_user_settings').select('*').eq('user_id', currentUser.id).maybeSingle(),
      sb.from('bemba_chat_messages').select('role,content,created_at').eq('user_id', currentUser.id).order('created_at', { ascending: true }).limit(80),
      sb.from('bemba_voice_lessons').select('*').order('created_at', { ascending: false }),
      sb.from('bemba_voice_variations').select('*').order('variation_no', { ascending: true }),
      sb.from('bemba_teaching_lessons').select('*').order('created_at', { ascending: false }),
      sb.from('bemba_corrections').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('bemba_sound_units').select('*').order('unit_text', { ascending: true }),
      sb.from('bemba_sound_variations').select('*').order('variation_no', { ascending: true }),
      sb.from('bemba_language_rules').select('*').order('title', { ascending: true })
    ]);
    for (const r of [settingsRes,chatRes,voiceRes,variationRes,lessonsRes,correctionsRes,soundRes,soundVariationRes,languageRuleRes]) if (r.error) throw r.error;
    const settings = settingsRes.data || {};
    language = settings.language || 'bem';
    chatDialect = settings.dialect || 'standard';
    shortReplies = Number(settings.short_replies || 0);
    $('language').value = language;
    $('chatDialect').value = chatDialect;
    $('autoSpeak').checked = settings.auto_speak !== false;
    history = chatRes.data || [];
    lessons = lessonsRes.data || [];
    corrections = correctionsRes.data || [];
    const varsByLesson = {};
    for (const v of variationRes.data || []) (varsByLesson[v.lesson_id] ||= []).push(v);
    voiceLessons = (voiceRes.data || []).map(x => ({ ...x, clips: varsByLesson[x.id] || [] }));
    const soundVars = {}; for (const v of soundVariationRes.data || []) (soundVars[v.sound_unit_id] ||= []).push(v);
    soundUnits = (soundRes.data || []).map(x => ({ ...x, clips: soundVars[x.id] || [] }));
    languageRules = languageRuleRes.data || [];
    renderSoundUnits();renderLanguageRules();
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
      currentUser=null; isAdmin=false; history=[]; voiceLessons=[]; soundUnits=[]; languageRules=[]; lessons=[]; corrections=[];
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
    voiceLessons.filter(item=>item.dialect===chatDialect).forEach(item=>{if(item.bemba_text&&item.english_sound_guide)map.push([item.bemba_text,item.english_sound_guide]);});
    soundUnits.filter(item=>(item.dialect==='both'||item.dialect===chatDialect)&&item.sound_guide&&(item.unit_text.length>1||normalisePhrase(text)===normalisePhrase(item.unit_text))).forEach(item=>map.push([item.unit_text,item.sound_guide]));
    map.sort((a,b)=>b[0].length-a[0].length);
    map.forEach(([written,spokenForm])=>{const escaped=written.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');spoken=spoken.replace(new RegExp(escaped,'gi'),spokenForm);});
    return spoken;
  }
  function speakText(text) {
    if (!('speechSynthesis' in window)) { bubble('This browser does not support speech playback.', 'error', {tools:false}); return; }
    window.speechSynthesis.cancel(); const utterance=new SpeechSynthesisUtterance(language==='bem'?pronunciationText(text):text);
    utterance.lang=language==='bem'?'bem-ZM':'en-ZM'; utterance.rate=getSpeechRate(); window.speechSynthesis.speak(utterance);
  }
  async function send(text) {
    const clean=text.trim(); if(!clean || sendBtn.disabled) return;
    history.push({role:'user',content:clean}); bubble(clean,'user'); input.value=''; input.style.height='auto'; sendBtn.disabled=true;
    const waiting=bubble(language==='bem'?'Nalolela…':'Thinking…','bot',{tools:false}); waiting.classList.add('typing');
    try {
      await saveMessage('user',clean);
      const languageRuleContext = languageRules.length ? [{role:'user',content:'RESEARCH-BASED BEMBA LANGUAGE PRINCIPLES. Apply only as general guidance; the source and status are included. Avoid overgeneralising or applying rules without an example.\n'+languageRules.slice(0,100).map(x=>JSON.stringify({title:x.title,term:x.technical_term,plain:x.plain_explanation,application:x.application_notes,dialect:x.dialect,source:x.source_note,status:x.verification_status,published:x.published})).join('\n')}] : [];
      const relevantSoundUnits=soundUnits.filter(x=>x.dialect==='both'||x.dialect===chatDialect);
      const soundContext = relevantSoundUnits.length ? [{role:'user',content:'BEMBA SOUND SCHOOL DATABASE. The user selected '+chatDialect+' Bemba. Use only rules for dialect both or '+chatDialect+'. Match the longest taught pattern before shorter patterns. Apply only when the dialect field is both or matches the current dialect. Do not invent missing rules. Keep draft/review status visible as uncertainty. Preserve teacher examples and source notes.\n'+relevantSoundUnits.slice(0,250).map(x=>JSON.stringify({unit:x.unit_text,type:x.unit_type,dialect:x.dialect,ipa:x.phonetic_form,englishGuide:x.sound_guide,syllables:x.syllable_breakdown,position:x.position,example:x.example_word,meaning:x.example_meaning,notes:x.notes,source:x.source_note,status:x.verification_status,published:x.published})).join('\n')}] : [];
      const relevantVoiceLessons=voiceLessons.filter(x=>x.dialect===chatDialect);
      const voiceContext = relevantVoiceLessons.length ? [{role:'user',content:'CLOUD VOICE PRONUNCIATION REFERENCES for '+chatDialect+' only. Do not mix Standard and Copperbelt examples. Prefer approved written forms. Recordings are available for exact playback in the Voice Studio; do not claim to clone or generate the teacher voice for unseen sentences.\n'+relevantVoiceLessons.slice(0,100).map(x=>JSON.stringify({text:x.bemba_text,dialect:x.dialect,meaning:x.meaning,englishSoundGuide:x.english_sound_guide,syllables:x.syllable_breakdown,notes:x.notes,clipLabels:x.clips.map(c=>c.label)})).join('\n')}] : [];
      const relevantCorrections=corrections.filter(x=>x.dialect===chatDialect);
      const correctionContext = relevantCorrections.length ? [{role:'user',content:'TEACHER CORRECTIONS FROM CLOUD for '+chatDialect+' only. Do not mix dialects:\n'+relevantCorrections.slice(0,50).map(x=>JSON.stringify({corrected_text:x.corrected_text,correction_text:x.correction_text,dialect:x.dialect,lesson_text:x.lesson_text})).join('\n')}] : [];
      const brevityContext = shortReplies<3 ? [{role:'user',content:'For the opening of this conversation, keep every reply very short: one or two simple sentences maximum. If the user says “listen”, briefly acknowledge.'}] : [];
      const lessonContext = lessons.length ? [{role:'user',content:'BEMBA TEACHING DATABASE NOTES. Treat these as learner-provided language guidance, not unquestionable facts. Prefer teacher wording and pronunciation. Flag uncertainty.\n'+lessons.slice(0,100).map(x=>JSON.stringify(x)).join('\n')}] : [];
      const payload={mode:language==='en'?'english':'bemba',messages:[...brevityContext,...languageRuleContext,...soundContext,...voiceContext,...lessonContext,...correctionContext,...history.slice(-16).map(m=>({role:m.role,content:m.content}))]};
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

  function openTeachPanel(){if(!isAdmin)return;['chat','quickPrompts','composer','studioPanel'].forEach(id=>$(id).classList.add('hidden'));$('teachPanel').classList.remove('hidden');renderLessons();}
  function openStudioPanel(){if(!isAdmin)return;['chat','quickPrompts','composer','teachPanel'].forEach(id=>$(id).classList.add('hidden'));$('studioPanel').classList.remove('hidden');renderAudioSlots();renderTestLessons();renderCorrections();renderSoundUnits();renderLanguageRules();renderAlphabetGrid();renderPronunciationMatrices();renderSoundAudioSlots();}
  $('teachNavBtn').addEventListener('click',openTeachPanel);
  $('studioNavBtn').addEventListener('click',openStudioPanel);
  $('closeTeach').addEventListener('click',()=>{ $('teachPanel').classList.add('hidden'); $('chat').classList.remove('hidden'); $('quickPrompts').classList.remove('hidden'); $('composer').classList.remove('hidden'); });
  $('teachForm').addEventListener('submit',async e=>{
    e.preventDefault(); if(!isAdmin){bubble('Only the Shamloko administrator can teach Bemba AI.','error',{tools:false});return;} const bemba=$('teachBemba').value.trim(),english=$('teachEnglish').value.trim(),example=$('teachExample').value.trim(); if(!bemba||!english)return;
    const variants=[]; for(let i=1;i<=5;i++){const phrase=$('variantPhrase'+i).value.trim(),pronunciation=$('variantPron'+i).value.trim(),context=$('variantContext'+i).value.trim();if(phrase||pronunciation||context){if(!phrase){bubble(`Version ${i}: enter the Bemba wording first.`,'error',{tools:false});return;}variants.push({phrase,pronunciation,context});}}
    const {data,error}=await sb.from('bemba_teaching_lessons').insert({user_id:currentUser.id,bemba,english,example,variants}).select().single();
    if(error){bubble('Cloud save failed: '+error.message,'error',{tools:false});return;} lessons.unshift(data);renderLessons();$('teachForm').reset();bubble('Lesson saved to your Supabase cloud account.','bot');
  });

  function setAudioPreview(i, blob) {
    if (previewUrls[i]) URL.revokeObjectURL(previewUrls[i]);
    previewUrls[i] = URL.createObjectURL(blob);
    const audio = $('audioPreview'+i);
    if (audio) { audio.src = previewUrls[i]; audio.load(); }
    const status = $('audioStatus'+i);
    if (status) status.textContent = 'Ready — press Play my recording to hear it before saving.';
  }
  function clearAudioPreviews() {
    Object.values(previewUrls).forEach(url => URL.revokeObjectURL(url));
    previewUrls = {};
  }
  function normalisePhrase(value) { return String(value||'').toLocaleLowerCase().replace(/[\s.,!?;:’'"-]+/g,' ').trim(); }
  async function testPronunciationNow() {
    const phrase = $('testPhrase').value.trim();
    if (!phrase) { $('testOutput').textContent='Enter a Bemba word or sentence first.'; return; }
    const dialect = $('testDialect').value;
    const exact = voiceLessons.find(x => normalisePhrase(x.bemba_text)===normalisePhrase(phrase) && x.dialect===dialect && x.clips?.length);
    if (exact) {
      const clip = exact.clips.slice().sort((a,b)=>a.variation_no-b.variation_no)[0];
      const {data,error} = await sb.storage.from(BUCKET).createSignedUrl(clip.storage_path,900);
      if (error || !data?.signedUrl) { $('testOutput').textContent='The saved reference recording could not be opened: '+(error?.message||'unknown error'); return; }
      const output=$('testOutput');
      const player=document.createElement('audio'); player.controls=true; player.playsInline=true; player.src=data.signedUrl;
      output.replaceChildren(document.createTextNode('Your saved reference recording · '+(dialect==='standard'?'Standard Bemba':'Copperbelt conversational Bemba')+'. This is your actual recording. '),player);
      try { await player.play(); } catch(e) { /* The visible audio controls remain available if autoplay is blocked. */ }
      return;
    }
    const exactUnit=soundUnits.find(x=>normalisePhrase(x.unit_text)===normalisePhrase(phrase) && (x.dialect==='both'||x.dialect===dialect) && x.clips?.length);
    if(exactUnit){const clip=exactUnit.clips.slice().sort((a,b)=>a.variation_no-b.variation_no)[0];const {data,error}=await sb.storage.from(BUCKET).createSignedUrl(clip.storage_path,900);if(error||!data?.signedUrl){$('testOutput').textContent='The saved sound recording could not be opened: '+(error?.message||'unknown error');return;}const output=$('testOutput');const player=document.createElement('audio');player.controls=true;player.playsInline=true;player.src=data.signedUrl;output.replaceChildren(document.createTextNode('Your saved Sound School recording for '+exactUnit.unit_text+'. This is an actual teacher recording. '),player);try{await player.play();}catch(e){}return;}
    const sameDialect = voiceLessons.filter(x=>x.dialect===dialect);
    let guided = phrase;
    const map = sameDialect.filter(x=>x.english_sound_guide).sort((a,b)=>b.bemba_text.length-a.bemba_text.length);
    for (const item of map) {
      const escaped=item.bemba_text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      guided=guided.replace(new RegExp(escaped,'gi'),item.english_sound_guide);
    }
    const applicableUnits=soundUnits.filter(x=>x.sound_guide && (x.dialect==='both'||x.dialect===dialect) && (x.unit_text.length>1||normalisePhrase(phrase)===normalisePhrase(x.unit_text))).sort((a,b)=>b.unit_text.length-a.unit_text.length);
    for(const unit of applicableUnits){const escaped=unit.unit_text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');guided=guided.replace(new RegExp(escaped,'gi'),unit.sound_guide);}
    const unitExamples=applicableUnits.map(x=>JSON.stringify({matrixKey:x.matrix_key||x.unit_text,pattern:x.unit_text,type:x.unit_type,spokenForm:x.spoken_form||x.sound_guide,englishReferenceWord:x.english_reference_word||'',guide:x.sound_guide,englishWordExamples:x.english_word_examples,matchingPart:x.english_sound_part,syllables:x.syllable_breakdown,notes:x.notes,status:x.verification_status,source:x.source_note})).join('\n');
    const teacherExamples = map.map(x=>JSON.stringify({bemba:x.bemba_text,englishSoundGuide:x.english_sound_guide,syllables:x.syllable_breakdown,notes:x.notes})).join('\n')+'\nSOUND SCHOOL PATTERNS:\n'+unitExamples;
    let aiGuide='';
    if (teacherExamples) {
      try {
        const response=await fetch(functionUrl(),{method:'POST',headers:{'Content-Type':'application/json','apikey':SUPABASE_PUBLISHABLE_KEY},body:JSON.stringify({mode:'bemba',messages:[{role:'user',content:'PRONUNCIATION COACH TASK. Do not translate. Return only a simple English-letter sound guide that a speech synthesizer can read aloud for this exact Bemba text: '+phrase+'\nDialect: '+dialect+'. Use these teacher-approved examples as clues, not as universal rules. For each matrix entry, use matrixKey as the written Bemba spelling sequence and spokenForm as the teacher\'s intended sound. If englishReferenceWord is present, it is a complete English reference word formed by joining spokenForm with the bracketed remainder; use only the matching initial sound portion and NEVER pronounce the bracketed remainder as part of the Bemba output. The matrix key is what occurs in the Bemba text; do not replace it with the English reference spelling. Apply the longest matching taught patterns first (for example, MBA or MB before M or B), then use vowel/consonant patterns. Keep Standard and Copperbelt examples separate. Preserve uncertain sounds instead of inventing rules. Teacher examples:\n'+teacherExamples}]})});
        const result=await response.json().catch(()=>({})); if(response.ok) aiGuide=String(result.reply||'').trim();
      } catch (_) { /* Use the local teacher-guide substitution below if the AI service is unavailable. */ }
    }
    const spokenGuide=aiGuide||guided;
    const output=$('testOutput');
    output.textContent = (aiGuide?'AI-generated sound guide':'Teacher-guide approximation')+' · '+(dialect==='standard'?'Standard Bemba':'Copperbelt conversational Bemba')+'. The device speech voice will read this guide; it is not your cloned voice. Compare it with your recordings and correct any mistakes.';
    const guideLine=document.createElement('div');guideLine.textContent='Sound guide: '+spokenGuide;output.appendChild(guideLine);
    if (!('speechSynthesis' in window)) { output.appendChild(document.createTextNode(' This browser does not support speech synthesis.')); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spokenGuide);
    utterance.lang='en-ZM'; utterance.rate=getSpeechRate(); utterance.pitch=1;
    window.speechSynthesis.speak(utterance);
  }
  function renderAudioSlots(){const root=$('audioSlots');root.innerHTML='';for(let i=1;i<=3;i++){
    const slot=document.createElement('div');slot.className='audio-slot';
    slot.innerHTML=`<strong>Voice variation ${i}</strong><label>Label / delivery style</label><input id="audioLabel${i}" maxlength="160" placeholder="e.g. slow and clear, natural speed, emphatic"><label>Upload a recording (optional)</label><input id="audioFile${i}" type="file" accept="audio/*"><button type="button" id="record${i}">● Record with phone</button><audio class="audio-preview" id="audioPreview${i}" controls playsinline></audio><button type="button" id="playPreview${i}">▶ Play my recording</button><span id="audioStatus${i}">No recording selected</span>`;root.appendChild(slot);
    $('audioFile'+i).addEventListener('change',e=>{const f=e.target.files[0];if(f){recordedBlobs[i]=f;setAudioPreview(i,f);}});
    $('record'+i).addEventListener('click',()=>recordSlot(i));
    $('playPreview'+i).addEventListener('click',()=>{const a=$('audioPreview'+i);if(a?.src){a.currentTime=0;a.play().catch(()=>{});}else $('audioStatus'+i).textContent='Record or upload audio first.';});
  }}
  async function recordSlot(i){
    try{
      if(mediaRecorder&&mediaRecorder.state==='recording'){mediaRecorder.stop();return;}
      recordingStream=await navigator.mediaDevices.getUserMedia({audio:true});const chunks=[];
      mediaRecorder=new MediaRecorder(recordingStream);mediaRecorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      mediaRecorder.onstop=()=>{recordedBlobs[i]=new Blob(chunks,{type:mediaRecorder.mimeType||'audio/webm'});setAudioPreview(i,recordedBlobs[i]);recordingStream.getTracks().forEach(t=>t.stop());$('record'+i).textContent='● Record again';};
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
    if(lesson.english_sound_guide){const guide=document.createElement('p');guide.textContent='English sound guide: '+lesson.english_sound_guide;root.appendChild(guide);}if(lesson.syllable_breakdown){const syl=document.createElement('p');syl.textContent='Syllables: '+lesson.syllable_breakdown;root.appendChild(syl);}if(lesson.notes){const note=document.createElement('p');note.textContent=lesson.notes;root.appendChild(note);}
    for(const v of lesson.clips){const row=document.createElement('div');row.className='test-row';const label=document.createElement('span');label.textContent=`Variation ${v.variation_no}: ${v.label||'Your recording'}`;const audio=document.createElement('audio');audio.controls=true;audio.preload='none';const {data,error}=await sb.storage.from(BUCKET).createSignedUrl(v.storage_path,900);if(data?.signedUrl)audio.src=data.signedUrl;else label.textContent+=' (cloud audio unavailable: '+(error?.message||'unknown error')+')';row.append(label,audio);root.appendChild(row);}
  }
  async function saveTestFeedback(result){
    if(!selectedTestLesson){bubble('Choose a lesson first.','error',{tools:false});return;}
    const correction=$('testCorrection').value.trim();
    const feedbackType=$('testFeedbackType').value;
    const {error:testError}=await sb.from('bemba_pronunciation_tests').insert({user_id:currentUser.id,lesson_id:selectedTestLesson.id,result,feedback_type:feedbackType,feedback:correction||null});
    if(testError){bubble('Could not save test result: '+testError.message,'error',{tools:false});return;}
    if(correction){const {error}=await sb.from('bemba_corrections').insert({user_id:currentUser.id,lesson_id:selectedTestLesson.id,lesson_text:selectedTestLesson.bemba_text,dialect:selectedTestLesson.dialect,correction_text:'['+feedbackType+'] '+correction,corrected_text:$('correctedText').value.trim()||null});if(error){bubble('Test saved, but correction could not be saved: '+error.message,'error',{tools:false});return;}corrections.unshift({lesson_id:selectedTestLesson.id,lesson_text:selectedTestLesson.bemba_text,dialect:selectedTestLesson.dialect,correction_text:'['+feedbackType+'] '+correction,corrected_text:$('correctedText').value.trim()||null,published:false});renderCorrections();}
    $('testCorrection').value='';$('correctedText').value='';$('testFeedbackType').value='general';bubble(result==='correct'?'Test result saved online.':'Correction and test result saved online.','bot');
  }
  function getSpeechRate(){const el=$('speechRate');const value=el?Number(el.value):1;return Math.max(.85,Math.min(1.3,Number.isFinite(value)?value:1));}
  const speechRateInput=$('speechRate');
  if(speechRateInput){speechRateInput.addEventListener('input',()=>{$('speechRateValue').textContent=Number(speechRateInput.value).toFixed(2)+'×';});}
  const soundGlossaryHelp = {
    letter:'A written letter. It may represent a sound, but not every English alphabet letter is necessarily a separate Bemba sound.',
    vowel_pattern:'A vowel pattern, including a doubled vowel that may represent a longer vowel.',
    consonant_vowel:'A consonant followed by a vowel, such as BA. Teach the whole combination with a real example.',
    digraph:'Two written letters used together. It may represent one sound or a sequence; record what you hear.',
    trigraph:'Three written letters together. It is a teaching pattern, not automatically one single sound.',
    nasal_consonant:'A nasal sound (made with airflow through the nose) followed by a consonant. Research describes several Bemba patterns of this kind.',
    syllable:'A spoken beat or chunk of a word, usually organised around a vowel.',
    other_pattern:'Any useful sound pattern that does not fit the other categories.'
  };
  const MATRIX_VOWELS=['A','E','I','O','U'];
  const MATRIX_CLUSTERS=['SH','SY','SW','CH','MB','MP','MW','MY','NG','NY','NK','NC','NS','NZ','ZW'];
  function makeMatrixCell(key,value=''){
    const cell=document.createElement('div');cell.className='matrix-cell';
    const label=document.createElement('label');label.textContent=key;
    const input=document.createElement('input');input.type='text';input.maxLength=100;input.dataset.matrixKey=key;input.placeholder='e.g. '+key+'(word remainder)';input.value=value;
    const hint=document.createElement('small');hint.textContent='Sound notation';cell.append(label,input,hint);return cell;
  }
  function makeMatrixRow(base,kind,root){
    const row=document.createElement('section');row.className='matrix-row';row.dataset.base=base;row.dataset.kind=kind;
    const head=document.createElement('div');head.className='matrix-row-head';const title=document.createElement('strong');title.textContent=base;const save=document.createElement('button');save.type='button';save.className='secondary';save.textContent='Save '+base+' row';save.addEventListener('click',()=>saveMatrixRow(row));head.append(title,save);row.append(head);
    const cells=document.createElement('div');cells.className='matrix-cells';MATRIX_VOWELS.forEach(v=>cells.append(makeMatrixCell(base+v)));row.append(cells);root.append(row);
  }
  function renderPronunciationMatrices(){
    const vowels=$('vowelMatrix'),letters=$('letterMatrix'),clusters=$('clusterMatrix');if(!vowels||!letters||!clusters)return;
    vowels.innerHTML='<h4>Vowel combinations · A, E, I, O, U</h4>';
    const vowelRow=makeMatrixRow('','matrix_vowel',vowels);vowelRow.querySelector('.matrix-row-head strong').textContent='Vowels';vowelRow.querySelectorAll('input[data-matrix-key]').forEach((el,i)=>{el.dataset.matrixKey='A'+MATRIX_VOWELS[i];el.placeholder='e.g. '+el.dataset.matrixKey+'(reference remainder)';});
    letters.innerHTML='<h4>Alphabet · 26 rows × 5 vowel columns</h4>';
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(letter=>makeMatrixRow(letter,'matrix_cv',letters));
    clusters.innerHTML='';MATRIX_CLUSTERS.forEach(base=>makeMatrixRow(base,'matrix_cluster',clusters));
    renderPairMatrix();
  }
  function renderPairMatrix(){
    const selector=$('pairFirstLetter'),root=$('pairMatrix');if(!selector||!root)return;
    if(!selector.options.length){'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(letter=>{const option=document.createElement('option');option.value=letter;option.textContent=letter;selector.append(option);});}
    const first=selector.value||'A';root.innerHTML='';const row=document.createElement('section');row.className='matrix-row';row.dataset.base=first;row.dataset.kind='matrix_pair';
    const head=document.createElement('div');head.className='matrix-row-head';const title=document.createElement('strong');title.textContent=first+' + every second letter';const save=document.createElement('button');save.type='button';save.className='secondary';save.textContent='Save '+first+' combinations';save.addEventListener('click',()=>saveMatrixRow(row));head.append(title,save);row.append(head);
    const scroller=document.createElement('div');scroller.className='pair-matrix-scroll';const cells=document.createElement('div');cells.className='pair-matrix-cells';'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(second=>cells.append(makeMatrixCell(first+second)));scroller.append(cells);row.append(scroller);root.append(row);
  }
  function parseMatrixNotation(raw){
    const value=String(raw||'').trim().toUpperCase();if(!value)return null;
    const match=value.match(/^([^()]+)\(([^()]+)\)$/);
    if(match){const spoken=match[1].trim(),remainder=match[2].trim();return {spoken,reference:spoken+remainder};}
    return {spoken:value,reference:''};
  }
  async function saveMatrixRow(row){
    if(!isAdmin||!currentUser){bubble('Only the Shamloko administrator can save pronunciation tables.','error',{tools:false});return;}
    const base=row.dataset.base,kind=row.dataset.kind,dialect=$('matrixDialect').value,published=$('matrixPublish').checked;
    const entries=[...row.querySelectorAll('input[data-matrix-key]')].map(input=>({key:input.dataset.matrixKey,parsed:parseMatrixNotation(input.value)})).filter(x=>x.parsed);
    if(!entries.length){bubble('Enter at least one sound notation in the '+(base||'vowel')+' row first.','error',{tools:false});return;}
    const payload=entries.map(({key,parsed})=>({user_id:currentUser.id,unit_text:key,unit_type:kind,dialect,phonetic_form:'',sound_guide:parsed.spoken,spoken_form:parsed.spoken,english_reference_word:parsed.reference,matrix_key:key,english_word_examples:parsed.reference?[parsed.reference]:[],english_sound_part:parsed.spoken,syllable_breakdown:'',position:'any',example_word:'',example_meaning:'',notes:'Saved from the A–Z pronunciation matrix. Parentheses contain the remainder of an English reference word; only the spelling key and taught sound are used for Bemba pronunciation.',source_type:'teacher',source_note:'Teacher-entered pronunciation matrix',verification_status:'draft',published,updated_at:new Date().toISOString()}));
    const save=row.querySelector('button');save.disabled=true;save.textContent='Saving…';
    const {error}=await sb.from('bemba_sound_units').upsert(payload,{onConflict:'matrix_key,dialect'});
    save.disabled=false;save.textContent='Save '+(base||'vowels')+' row';
    if(error){bubble('Could not save '+(base||'vowel')+' row: '+error.message+' — run the pronunciation matrix SQL migration first.','error',{tools:false});return;}
    await reloadSoundUnits();bubble('Saved '+entries.length+' sound entr'+(entries.length===1?'y':'ies')+' in '+(base||'the vowel')+' row.','bot',{tools:false});
  }
  function addClusterMatrixRow(base){const clean=String(base||'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,8);if(!clean)return;const root=$('clusterMatrix');if([...root.querySelectorAll('.matrix-row')].some(r=>r.dataset.base===clean)){bubble(clean+' already has a row.','error',{tools:false});return;}makeMatrixRow(clean,'matrix_cluster',root);}
  function renderAlphabetGrid(){
    const root=$('alphabetGrid');if(!root)return;root.innerHTML='';
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(letter=>{const b=document.createElement('button');b.type='button';b.className='alphabet-chip';b.textContent=letter;b.title='Start a teaching entry for '+letter;b.addEventListener('click',()=>{$('soundUnitText').value=letter;$('soundType').value='letter';$('soundUnitText').focus();});root.appendChild(b);});
  }
  function renderSoundAudioSlots(){
    const root=$('soundAudioSlots');if(!root)return;root.innerHTML='<strong>Audio examples (up to three)</strong><p class="field-help">Record on your phone or upload a clear recording of this exact sound. The preview is temporary until you save it to Supabase.</p>';
    for(let i=1;i<=3;i++){const wrap=document.createElement('div');wrap.className='audio-slot';const label=document.createElement('label');label.textContent='Variation '+i+' label';const name=document.createElement('input');name.id='soundClipLabel'+i;name.placeholder='e.g. slow, natural, careful';const fileLabel=document.createElement('label');fileLabel.textContent='Audio file';const file=document.createElement('input');file.type='file';file.accept='audio/*';file.id='soundClipFile'+i;const preview=document.createElement('audio');preview.id='soundClipPreview'+i;preview.controls=true;preview.playsInline=true;const record=document.createElement('button');record.type='button';record.id='soundClipRecord'+i;record.textContent='● Record with phone';const status=document.createElement('span');status.id='soundClipStatus'+i;status.textContent='No recording selected';wrap.append(label,name,fileLabel,file,record,preview,status);root.appendChild(wrap);file.addEventListener('change',e=>{const chosen=e.target.files[0];if(chosen){soundRecordedBlobs[i]=chosen;setSoundClipPreview(i,chosen);}});record.addEventListener('click',()=>recordSoundClip(i));}
  }
  function setSoundClipPreview(i,blob){if(soundPreviewUrls[i])URL.revokeObjectURL(soundPreviewUrls[i]);soundPreviewUrls[i]=URL.createObjectURL(blob);const audio=$('soundClipPreview'+i);audio.src=soundPreviewUrls[i];audio.load();$('soundClipStatus'+i).textContent='Ready — play to check your recording.';}
  async function recordSoundClip(i){try{if(soundMediaRecorder&&soundMediaRecorder.state==='recording'){soundMediaRecorder.stop();return;}soundRecordingStream=await navigator.mediaDevices.getUserMedia({audio:true});const chunks=[];soundMediaRecorder=new MediaRecorder(soundRecordingStream);soundMediaRecorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};soundMediaRecorder.onstop=()=>{const blob=new Blob(chunks,{type:soundMediaRecorder.mimeType||'audio/webm'});soundRecordedBlobs[i]=blob;setSoundClipPreview(i,blob);soundRecordingStream?.getTracks().forEach(t=>t.stop());soundRecordingStream=null;$('soundClipRecord'+i).textContent='● Record again';};soundMediaRecorder.start();$('soundClipRecord'+i).textContent='■ Stop recording';$('soundClipStatus'+i).textContent='Recording…';}catch(e){$('soundClipStatus'+i).textContent='Microphone unavailable. Upload an audio file instead.';}}
  function clearSoundClipPreviews(){Object.values(soundPreviewUrls).forEach(URL.revokeObjectURL);soundPreviewUrls={};soundRecordedBlobs={};if(soundRecordingStream)soundRecordingStream.getTracks().forEach(t=>t.stop());soundRecordingStream=null;}
  function clearSoundForm(){soundUnitEditingId=null;$('soundUnitForm').reset();clearSoundClipPreviews();$('soundFormHeading').textContent='Teach a letter, combination or sound pattern';$('soundSaveBtn').textContent='Save sound rule';renderSoundAudioSlots();}
  function renderSoundUnits(){
    const root=$('soundUnitList');if(!root)return;root.innerHTML='';
    const query=($('soundSearch')?.value||'').trim().toLowerCase();
    const rows=soundUnits.filter(x=>!query||[x.unit_text,x.sound_guide,x.example_word,x.notes,x.unit_type].join(' ').toLowerCase().includes(query));
    if(!rows.length){root.textContent='No matching sound rules yet. Add the first one above.';return;}
    rows.forEach(item=>{const card=document.createElement('article');card.className='lesson';const title=document.createElement('strong');title.textContent=item.unit_text+' · '+item.unit_type.replaceAll('_',' ');const meta=document.createElement('div');meta.textContent=(item.dialect==='both'?'Both dialects':item.dialect)+' · '+item.verification_status.replaceAll('_',' ')+(item.published?' · Published':' · Draft');const guide=document.createElement('p');guide.textContent=item.sound_guide?'Sound guide: '+item.sound_guide:'No English sound guide added yet.';const examples=document.createElement('p');const words=Array.isArray(item.english_word_examples)?item.english_word_examples.filter(Boolean):[];examples.textContent=(item.matrix_key?'Matrix key: '+item.matrix_key+' · Spoken form: '+(item.spoken_form||item.sound_guide)+' · ':'')+(words.length?'English reference: '+words.join(' · ')+(item.english_sound_part?' | Matching sound: '+item.english_sound_part:''):'No English word examples added.');const notes=document.createElement('p');notes.textContent=item.notes||item.example_word||'';card.append(title,meta,guide,examples,notes);
      item.clips.forEach(v=>{const row=document.createElement('div');row.className='sound-clip-row';const name=document.createElement('span');name.textContent=v.label||'Audio example '+v.variation_no;const play=document.createElement('button');play.type='button';play.textContent='Play';play.addEventListener('click',async()=>{const {data,error}=await sb.storage.from(BUCKET).createSignedUrl(v.storage_path,900);if(error||!data?.signedUrl){bubble('Audio unavailable: '+(error?.message||'unknown error'),'error',{tools:false});return;}const audio=new Audio(data.signedUrl);audio.play().catch(()=>{});});row.append(name,play);card.append(row);});
      if(isAdmin){const actions=document.createElement('div');actions.className='sound-actions';const edit=document.createElement('button');edit.type='button';edit.textContent='Edit';edit.addEventListener('click',()=>{soundUnitEditingId=item.id;const fields={soundDialect:item.dialect,soundType:item.unit_type,soundUnitText:item.unit_text,soundIpa:item.phonetic_form||'',soundGuide:item.sound_guide||'',soundEnglishWord1:(item.english_word_examples||[])[0]||'',soundEnglishWord2:(item.english_word_examples||[])[1]||'',soundEnglishWord3:(item.english_word_examples||[])[2]||'',soundEnglishPart:item.english_sound_part||'',soundSyllables:item.syllable_breakdown||'',soundPosition:item.position||'any',soundExample:item.example_word||'',soundMeaning:item.example_meaning||'',soundNotes:item.notes||'',soundSourceType:item.source_type||'teacher',soundSourceNote:item.source_note||'',soundSourceUrl:item.source_url||'',soundStatus:item.verification_status||'draft',soundPublished:!!item.published};Object.entries(fields).forEach(([id,val])=>{const el=$(id);if(el){if(el.type==='checkbox')el.checked=val;else el.value=val;}});$('soundFormHeading').textContent='Edit '+item.unit_text;$('soundSaveBtn').textContent='Update sound rule';$('soundUnitText').focus();});const publish=document.createElement('button');publish.type='button';publish.textContent=item.published?'Unpublish':'Publish';publish.addEventListener('click',async()=>{const {data,error}=await sb.from('bemba_sound_units').update({published:!item.published,updated_at:new Date().toISOString()}).eq('id',item.id).select().single();if(error){bubble('Could not update sound rule: '+error.message,'error',{tools:false});return;}Object.assign(item,data);renderSoundUnits();});const del=document.createElement('button');del.type='button';del.textContent='Delete';del.addEventListener('click',async()=>{if(!confirm('Delete this sound rule and its audio examples?'))return;const paths=item.clips.map(v=>v.storage_path);if(paths.length)await sb.storage.from(BUCKET).remove(paths);const {error}=await sb.from('bemba_sound_units').delete().eq('id',item.id);if(error){bubble('Delete failed: '+error.message,'error',{tools:false});return;}soundUnits=soundUnits.filter(x=>x.id!==item.id);renderSoundUnits();});actions.append(edit,publish,del);card.append(actions);}
      root.appendChild(card);
    });
  }
  function renderLanguageRules(){
    const root=$('languageRuleList');if(!root)return;root.innerHTML='';
    if(!languageRules.length){root.textContent='Run the Sound School database migration to load research notes.';return;}
    languageRules.forEach(rule=>{const card=document.createElement('article');card.className='lesson';const title=document.createElement('strong');title.textContent=rule.title;const term=document.createElement('div');term.textContent=rule.technical_term?'Technical term: '+rule.technical_term:'';const body=document.createElement('p');body.textContent=rule.plain_explanation;const apply=document.createElement('p');apply.textContent=rule.application_notes;const source=document.createElement('small');source.textContent=rule.source_note+' · '+rule.verification_status.replaceAll('_',' ')+(rule.published?' · Published':' · Not published');card.append(title,term,body,apply,source);if(rule.source_url){const link=document.createElement('a');link.href=rule.source_url;link.target='_blank';link.rel='noopener';link.textContent='Open research source';card.append(link);}if(isAdmin){const btn=document.createElement('button');btn.type='button';btn.textContent=rule.published?'Unpublish principle':'Publish principle';btn.addEventListener('click',async()=>{const {data,error}=await sb.from('bemba_language_rules').update({published:!rule.published,updated_at:new Date().toISOString()}).eq('id',rule.id).select().single();if(error){bubble('Could not update research principle: '+error.message,'error',{tools:false});return;}Object.assign(rule,data);renderLanguageRules();});card.append(btn);}root.append(card);});
  }
  $('soundUnitForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!isAdmin)return;const text=$('soundUnitText').value.trim().toUpperCase();if(!text){return;}
    const payload={user_id:currentUser.id,unit_text:text,unit_type:$('soundType').value,dialect:$('soundDialect').value,phonetic_form:$('soundIpa').value.trim(),sound_guide:$('soundGuide').value.trim(),english_word_examples:[$('soundEnglishWord1').value.trim(),$('soundEnglishWord2').value.trim(),$('soundEnglishWord3').value.trim()].filter(Boolean),english_sound_part:$('soundEnglishPart').value.trim(),syllable_breakdown:$('soundSyllables').value.trim(),position:$('soundPosition').value,example_word:$('soundExample').value.trim(),example_meaning:$('soundMeaning').value.trim(),notes:$('soundNotes').value.trim(),source_type:$('soundSourceType').value,source_note:$('soundSourceNote').value.trim(),source_url:$('soundSourceUrl').value.trim(),verification_status:$('soundStatus').value,published:$('soundPublished').checked,updated_at:new Date().toISOString()};
    const files=[1,2,3].map(i=>({i,file:soundRecordedBlobs[i]||$('soundClipFile'+i)?.files?.[0],label:$('soundClipLabel'+i)?.value.trim()||''})).filter(x=>x.file);
    let saved,err;if(soundUnitEditingId){({data:saved,error:err}=await sb.from('bemba_sound_units').update(payload).eq('id',soundUnitEditingId).select().single());}else{({data:saved,error:err}=await sb.from('bemba_sound_units').insert(payload).select().single());}
    if(err){bubble('Could not save sound rule: '+err.message,'error',{tools:false});return;}
    for(const f of files){const old=soundUnits.find(x=>x.id===saved.id)?.clips?.find(v=>v.variation_no===f.i);if(old){await sb.from('bemba_sound_variations').delete().eq('id',old.id);await sb.storage.from(BUCKET).remove([old.storage_path]);}
      const mime=(f.file.type||'audio/webm').split(';')[0];const ext=(mime.split('/')[1]||'webm').replace(/[^a-z0-9]/gi,'')||'webm';const path=`${currentUser.id}/sound-school/${saved.id}/variation-${f.i}.${ext}`;const up=await sb.storage.from(BUCKET).upload(path,f.file,{contentType:mime,upsert:true});if(up.error){bubble('Text saved, but audio upload failed: '+up.error.message,'error',{tools:false});continue;}const ins=await sb.from('bemba_sound_variations').insert({user_id:currentUser.id,sound_unit_id:saved.id,variation_no:f.i,label:f.label,storage_path:path,mime_type:mime});if(ins.error)bubble('Text saved, but audio record failed: '+ins.error.message,'error',{tools:false});
    }
    await reloadSoundUnits();clearSoundForm();bubble('Sound rule saved to the Bemba Sound School database. Published entries will be available to Bemba AI users.','bot',{tools:false});
  });
  async function reloadSoundUnits(){const [a,b]=await Promise.all([sb.from('bemba_sound_units').select('*').order('unit_text'),sb.from('bemba_sound_variations').select('*').order('variation_no')]);if(a.error||b.error){bubble('Could not reload sound rules: '+(a.error||b.error).message,'error',{tools:false});return;}const grouped={};(b.data||[]).forEach(v=>(grouped[v.sound_unit_id]||=[]).push(v));soundUnits=(a.data||[]).map(x=>({...x,clips:grouped[x.id]||[]}));renderSoundUnits();}
  $('makeCvDrafts').addEventListener('click',async()=>{
    if(!isAdmin)return;const base=$('comboBase').value.trim().toUpperCase().replace(/\s+/g,'');if(!base){bubble('Enter a consonant or starting pattern first.','error',{tools:false});return;}
    const candidates=['A','E','I','O','U'].map(v=>({user_id:currentUser.id,unit_text:base+v,unit_type:'consonant_vowel',dialect:$('soundDialect').value,position:'any',notes:'Automatically created practice candidate. Verify that this combination occurs and teach its real pronunciation before publishing.',source_type:'hypothesis',source_note:'Generated by the Sound School practice helper; not yet confirmed.',verification_status:'needs_review',published:false}));
    let added=0,skipped=0;for(const row of candidates){const {error}=await sb.from('bemba_sound_units').insert(row);if(error){if(error.code==='23505')skipped++;else{bubble('Could not create '+row.unit_text+': '+error.message,'error',{tools:false});return;}}else added++;}
    await reloadSoundUnits();bubble(`${added} draft combinations created${skipped?`; ${skipped} already existed`:''}. Review each one and add your sound guide and recording before publishing.`,'bot',{tools:false});
  });
  renderPronunciationMatrices();
  $('addClusterRow').addEventListener('click',()=>{const field=$('newClusterPattern');addClusterMatrixRow(field.value);field.value='';});
  $('pairFirstLetter').addEventListener('change',renderPairMatrix);
  $('soundCancelEdit').addEventListener('click',clearSoundForm);
  $('soundSearch').addEventListener('input',renderSoundUnits);

  // Voice Studio is opened by the always-visible top teaching navigation.
  $('closeStudio').addEventListener('click',()=>{ $('studioPanel').classList.add('hidden');$('chat').classList.remove('hidden');$('quickPrompts').classList.remove('hidden');$('composer').classList.remove('hidden'); });
  $('testLesson').addEventListener('change',renderTestAudio);
  $('testSpeakBtn').addEventListener('click',testPronunciationNow);
  $('studioForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!isAdmin){bubble('Only the Shamloko administrator can use Voice Studio.','error',{tools:false});return;}const text=$('studioText').value.trim();if(!text)return;
    const files=[1,2,3].map(i=>({i,blob:recordedBlobs[i],label:$('audioLabel'+i).value.trim()})).filter(x=>x.blob);
    const correction=$('studioCorrection').value.trim();const corrected=$('studioCorrectedText').value.trim();
    if(!files.length){bubble('Record or choose at least one voice variation.','error',{tools:false});return;}
    const saveBtn=$('studioSaveBtn');saveBtn.disabled=true;saveBtn.textContent='Uploading to cloud…';let lessonId=null;const uploaded=[];
    try{
      const {data:lesson,error}=await sb.from('bemba_voice_lessons').insert({user_id:currentUser.id,bemba_text:text,dialect:$('studioDialect').value,meaning:$('studioMeaning').value.trim(),english_sound_guide:$('studioSoundGuide').value.trim(),syllable_breakdown:$('studioSyllables').value.trim(),notes:$('studioNotes').value.trim()}).select().single();
      if(error)throw error;lessonId=lesson.id;
      for(const f of files){const mime=(f.blob.type||'audio/webm').split(';')[0];const ext=(mime.split('/')[1]||'webm').replace(/[^a-z0-9]/gi,'')||'webm';const path=`${currentUser.id}/${lessonId}/variation-${f.i}.${ext}`;
        const {error:uploadError}=await sb.storage.from(BUCKET).upload(path,f.blob,{contentType:mime,upsert:false});if(uploadError)throw uploadError;uploaded.push(path);
        const {data:variation,error:variationError}=await sb.from('bemba_voice_variations').insert({user_id:currentUser.id,lesson_id:lessonId,variation_no:f.i,label:f.label,storage_path:path,mime_type:mime}).select().single();if(variationError)throw variationError;
        lesson.clips ||= [];lesson.clips.push(variation);
      }
      if(correction){const {data,error}=await sb.from('bemba_corrections').insert({user_id:currentUser.id,lesson_id:lessonId,lesson_text:text,dialect:lesson.dialect,correction_text:correction,corrected_text:corrected||null}).select().single();if(error)throw error;corrections.unshift(data);renderCorrections();}
      voiceLessons.unshift(lesson);recordedBlobs={};clearAudioPreviews();$('studioForm').reset();renderAudioSlots();
      $('testLesson').value=lesson.id;$('testPhrase').value=text;$('testDialect').value=lesson.dialect;
      renderTestLessons();
      bubble('Your pronunciation lesson and recordings are now saved online. The test box is pre-filled with this phrase so you can test it immediately.','bot');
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
  $('chatDialect').addEventListener('change',async e=>{chatDialect=e.target.value;try{await saveSettings({dialect:chatDialect});bubble('Bemba speaking style set to '+(chatDialect==='standard'?'Standard Bemba':'Copperbelt conversational Bemba')+'.','bot',{tools:false});}catch(err){bubble('Could not save dialect setting online: '+err.message,'error',{tools:false});}});
  $('autoSpeak').addEventListener('change',async e=>{try{await saveSettings({auto_speak:e.target.checked});}catch(err){bubble('Could not save setting online: '+err.message,'error',{tools:false});}});
  $('clearBtn').addEventListener('click',async()=>{if(!confirm('Delete your saved chat history from your cloud account?'))return;const {error}=await sb.from('bemba_chat_messages').delete().eq('user_id',currentUser.id);if(error){bubble('Could not clear cloud chat: '+error.message,'error',{tools:false});return;}history=[];chat.innerHTML='';shortReplies=0;await saveSettings({short_replies:0});await greet();});
  $('quickPrompts').addEventListener('click',e=>{const b=e.target.closest('[data-prompt]');if(b)send(b.dataset.prompt);});
  $('micBtn').addEventListener('click',()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){bubble('Speech recognition is not supported by this browser. Type instead.','error',{tools:false});return;}if(recognition){recognition.stop();return;}recognition=new SR();recognition.lang=language==='bem'?'bem-ZM':'en-ZM';recognition.interimResults=false;recognition.maxAlternatives=1;$('micBtn').classList.add('active');recognition.onresult=e=>{input.value=e.results[0][0].transcript;input.focus();};recognition.onerror=()=>bubble('Voice input failed. Please type your message.','error',{tools:false});recognition.onend=()=>{recognition=null;$('micBtn').classList.remove('active');};recognition.start();});

  $('subtitle').textContent='Tulelanda iciBemba.';
  $('authPanel').classList.remove('hidden');
  startSession().catch(err=>showError('Could not connect to Shamloko: '+err.message));
})();

(() => {
  // STEP 1: Replace these two placeholders with your Shamloko Supabase
  // Project URL and anon/publishable key. NEVER use the service_role key here.
  const SUPABASE_URL = 'https://arfsggndgyezukwuvmad.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_Wso8pBQlyjISd5Qqv-FqyQ_J0fQSHor';

  // The screenshot showed "quick-function". If your deployed function has
  // another name, change only this value to its exact name in Supabase.
  const FUNCTION_NAME = 'quick-function';

  const $ = id => document.getElementById(id);
  const chat = $('chat'), form = $('composer'), input = $('message'), sendBtn = $('sendBtn');
  const KEY = 'bemba_ai_chat_v1', LANGKEY = 'bemba_ai_language_v1', LESSONKEY = 'bemba_ai_lessons_v1';
  let language = localStorage.getItem(LANGKEY) || 'bem';
  let history = [];
  try { history = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (_) { history = []; }
  let recognition = null;
  let lessons = [];
  try { lessons = JSON.parse(localStorage.getItem(LESSONKEY) || '[]'); } catch (_) { lessons = []; }
  function getFunctionUrl() {
    if (SUPABASE_URL.includes('YOUR_PROJECT_REF') || SUPABASE_ANON_KEY.includes('PASTE_YOUR_')) {
      throw new Error('Supabase project settings are missing in app.js.');
    }
    return `${SUPABASE_URL}/functions/v1/${FUNCTION_NAME}`;
  }

  function save(){ localStorage.setItem(KEY, JSON.stringify(history.slice(-40))); }
  function saveLessons(){ localStorage.setItem(LESSONKEY, JSON.stringify(lessons)); renderLessons(); }
  function renderLessons(){
    const list = $('lessonList'); if (!list) return; list.innerHTML = '';
    if (!lessons.length) { list.textContent = 'No lessons saved yet. Add your first Bemba lesson above.'; return; }
    lessons.forEach((item, index) => { const card=document.createElement('div'); card.className='lesson'; const strong=document.createElement('strong'); strong.textContent=item.bemba+' — '+item.english; const del=document.createElement('button'); del.type='button'; del.textContent='Delete'; del.addEventListener('click',()=>{lessons.splice(index,1);saveLessons();}); card.append(strong,del); if(item.example){const note=document.createElement('div');note.textContent=item.example;card.appendChild(note);} list.appendChild(card); });
  }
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
  function render(){ chat.innerHTML=''; history.forEach(m => bubble(m.content, m.role === 'user' ? 'user' : 'bot')); }
  function greet(){
    const greeting = language === 'bem'
      ? 'Mulishani! Nimwe Bemba AI. Nshili apa ukulanda namwe mu iciBemba. Mungansosa ifyo mulefwaya ukwishiba.'
      : 'Hello! I am Bemba AI. I can help you practise Bemba or speak English when you choose it.';
    history.push({role:'assistant',content:greeting}); save(); bubble(greeting,'bot');
    if ($('autoSpeak').checked) window.setTimeout(() => speakText(language === 'bem' ? 'Mulishani!' : 'Hello!'), 450);
  }
  function speakText(text){
    if (!('speechSynthesis' in window)) { bubble('This phone browser does not support speech playback.','error',{tools:false}); return; }
    window.speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language === 'bem' ? 'bem-ZM' : 'en-ZM'; utterance.rate = .88;
    const voices = window.speechSynthesis.getVoices();
    if (language === 'bem') { const v = voices.find(x => /^bem/i.test(x.lang)) || voices.find(x => /^en-ZM/i.test(x.lang)); if (v) utterance.voice = v; }
    window.speechSynthesis.speak(utterance);
  }
  async function send(text){
    const clean = text.trim(); if (!clean || sendBtn.disabled) return;
    history.push({role:'user',content:clean}); save(); bubble(clean,'user'); input.value=''; input.style.height='auto';
    const waiting = bubble(language === 'bem' ? 'Nalolela…' : 'Thinking…','bot',{tools:false}); waiting.classList.add('typing');
    sendBtn.disabled = true;
    try {
      // Send the publishable key in apikey only (not as a Bearer JWT).
      const lessonContext = lessons.length ? [{ role: 'user', content: 'BEMBA LESSONS PROVIDED BY THIS USER. Use these notes when relevant and be transparent if a lesson seems uncertain.\n' + lessons.slice(-80).map(x => `Bemba: ${x.bemba} | English: ${x.english}${x.example ? ' | Usage: ' + x.example : ''}`).join('\n') }] : [];
      const payload = {
        mode: language === 'en' ? 'english' : 'bemba',
        messages: [...lessonContext, ...history.slice(-16).map(m => ({ role: m.role, content: m.content }))]
      };
      const response = await fetch(getFunctionUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY },
        body: JSON.stringify(payload)
      });
      let data = {};
      try { data = await response.json(); } catch (_) {}
      if (!response.ok) {
        throw new Error(data.error || `Supabase function returned HTTP ${response.status}. Check the function name and JWT verification setting.`);
      }
      const reply = String(data?.reply || '').trim();
      if (!reply) throw new Error(data?.error || 'No reply was returned by the function.');
      waiting.remove(); history.push({role:'assistant',content:reply}); save(); bubble(reply,'bot');
      if ($('autoSpeak').checked) speakText(reply);
    } catch (err) {
      waiting.remove(); bubble('Bemba AI: ' + (err.message || 'Something went wrong. Please try again.'),'error',{tools:false});
    } finally { sendBtn.disabled = false; input.focus(); }
  }
  form.addEventListener('submit', e => { e.preventDefault(); send(input.value); });
  input.addEventListener('input', () => { input.style.height='auto'; input.style.height=Math.min(input.scrollHeight,120)+'px'; });
  $('teachBtn').addEventListener('click', () => { $('chat').classList.add('hidden'); $('quickPrompts').classList.add('hidden'); $('composer').classList.add('hidden'); $('teachPanel').classList.remove('hidden'); renderLessons(); });
  $('closeTeach').addEventListener('click', () => { $('teachPanel').classList.add('hidden'); $('chat').classList.remove('hidden'); $('quickPrompts').classList.remove('hidden'); $('composer').classList.remove('hidden'); });
  $('teachForm').addEventListener('submit', e => { e.preventDefault(); const bemba=$('teachBemba').value.trim(), english=$('teachEnglish').value.trim(), example=$('teachExample').value.trim(); if(!bemba||!english)return; lessons.push({bemba,english,example}); saveLessons(); $('teachForm').reset(); });
  $('settingsBtn').addEventListener('click', () => $('settingsPanel').classList.toggle('hidden'));
  $('closeSettings').addEventListener('click', () => $('settingsPanel').classList.add('hidden'));
  $('language').value = language;
  $('language').addEventListener('change', e => {
    language = e.target.value; localStorage.setItem(LANGKEY,language);
    $('subtitle').textContent = language === 'bem' ? 'Tulelanda iciBemba.' : 'Speak Bemba. Switch to English anytime.';
    input.placeholder = language === 'bem' ? 'Lemba mu iciBemba…' : 'Type your message…';
    $('languageNote').textContent = language === 'bem' ? 'Bemba is the default. Switch to English whenever you want.' : 'English mode is active. Switch back to Bemba at any time.';
  });
  $('clearBtn').addEventListener('click', () => { if (!confirm('Clear this chat on this phone?')) return; history=[]; save(); chat.innerHTML=''; greet(); });
  $('quickPrompts').addEventListener('click', e => { const b=e.target.closest('[data-prompt]'); if(b) send(b.dataset.prompt); });
  $('micBtn').addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { bubble(language==='bem'?'Iyi browser tayakwata ukuteya amalashi. Lembeni mu kabokoshi.':'Speech recognition is not supported by this browser. Type instead.','error',{tools:false}); return; }
    if (recognition) { recognition.stop(); return; }
    recognition = new SR(); recognition.lang = language === 'bem' ? 'bem-ZM' : 'en-ZM'; recognition.interimResults = false; recognition.maxAlternatives = 1;
    $('micBtn').classList.add('active');
    recognition.onresult = e => { input.value = e.results[0][0].transcript; input.focus(); };
    recognition.onerror = () => bubble(language==='bem'?'Ukuteya amalashi kwaleka. Lembeni iciBemba.':'Voice input failed. Please type your message.','error',{tools:false});
    recognition.onend = () => { recognition=null; $('micBtn').classList.remove('active'); };
    recognition.start();
  });

  // Restore existing conversation without adding a new greeting every reload.
  $('subtitle').textContent = language === 'bem' ? 'Tulelanda iciBemba.' : 'Speak Bemba. Switch to English anytime.';
  $('languageNote').textContent = language === 'bem' ? 'Bemba is the default. Switch to English whenever you want.' : 'English mode is active. Switch back to Bemba at any time.';
  input.placeholder = language === 'bem' ? 'Lemba mu iciBemba…' : 'Type your message…';
  if (history.length) render(); else greet();
})();

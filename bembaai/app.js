const seedWords = [
["muli shani","How are you? (polite)","greetings"],["uli shani","How are you? (informal)","greetings"],["mwapoleni","Hello / greetings","greetings"],["mwaiseni","Welcome","greetings"],["mwashibukeni","Good morning","greetings"],["ndifye bwino","I am fine","greetings"],["bwino","Well / fine / good","daily"],["natotela","Thank you","greetings"],["natotela saana","Thank you very much","greetings"],["shalenipo","Goodbye / stay well","greetings"],["tukamonana limbi","See you later","greetings"],["mukwai","Respectful form of address","greetings"],["eya","Yes","daily"],["awe","No","daily"],["shani","How? / hello (contextual)","greetings"],
["umuntu","Person","people"],["abantu","People","people"],["umwana","Child","people"],["abana","Children","people"],["umunandi","Friend","people"],["umama","Mother","people"],["tata","Father","people"],["ba mayo","Madam / mother (respectful)","people"],["ba shikulu","Grandfather / elder","people"],["ulupwa","Family","people"],
["umuti","Tree / medicine (context-dependent)","daily"],["amanzi","Water","daily"],["umukate","Bread","daily"],["umunani","Food","daily"],["umushi","Village / home area","daily"],["ing'anda","House","daily"],["munda","Inside / in the garden (contextual)","daily"],["umusebo","Road / path","daily"],["ubushiku","Night","daily"],["uluceelo","Morning","daily"],["akasuba","Afternoon / sun (contextual)","daily"],["ichungulo","Evening","daily"],["ishina","Name","daily"],["ifintu","Things","daily"],["iciBemba","The Bemba language","daily"],
["ukubomba","To work","verbs"],["ukubwela","To come","verbs"],["ukuya","To go","verbs"],["ukulya","To eat","verbs"],["ukunwa","To drink","verbs"],["ukulala","To sleep","verbs"],["ukulanda","To speak / talk","verbs"],["ukwishiba","To know","verbs"],["ukusambilila","To learn","verbs"],["ukufwaya","To want / look for","verbs"],["ukubona","To see","verbs"],["ukupela","To give","verbs"],["ukupoka","To receive / take","verbs"],["ukushala","To remain / stay","verbs"],["ukufika","To arrive","verbs"],
["imwe","You (polite/plural)","people"],["iwe","You (informal singular)","people"],["ine","I / me","people"],["ifwe","We / us","people"],["bo","They / them","people"],["onse","All / everyone","daily"],["saana","Very / a lot","daily"],["limbi","Another time / later","daily"],["pano","Here / now (contextual)","daily"],["kwisa","Where","daily"],["nani","Who","daily"],["finshi","What","daily"],["shinga","How much","daily"],["bwino-bwino","Very well (contextual)","daily"],["kuti","Can / may / where (contextual)","daily"]
].map((x,i)=>({id:"seed-"+i,bemba:x[0],english:x[1],category:x[2],variant:"standard",verified:false,source:"Starter seed; verify with fluent speakers"}));

const seedPhrases = [
{en:"Hello / How are you?",bem:"Muli shani?",note:"Common polite greeting."},
{en:"How are you? (informal)",bem:"Uli shani?",note:"Often used with a friend or someone younger."},
{en:"I'm fine. And you?",bem:"Ndifye bwino. Nga imwe, muli shani?",note:"Polite conversational exchange."},
{en:"Welcome",bem:"Mwaiseni.",note:"A common welcome."},
{en:"Good morning",bem:"Mwashibukeni.",note:"Morning greeting."},
{en:"Thank you",bem:"Natotela.",note:"Common expression of thanks."},
{en:"Thank you very much",bem:"Natotela saana.",note:"Emphatic thanks."},
{en:"Goodbye / stay well",bem:"Shalenipo.",note:"A farewell to the person staying."},
{en:"See you later",bem:"Tukamonana limbi.",note:"A common later-meeting expression."},
{en:"What is your name?",bem:"Nimwe bani ishina?",note:"Polite form; wording can vary."},
{en:"My name is …",bem:"Ishina lyandi ni …",note:"Insert your name."},
{en:"Where are you from?",bem:"Wafumakwisa?",note:"Ask about someone's origin."},
{en:"I am from …",bem:"Nafuma ku …",note:"Insert a place."},
{en:"What are you doing?",bem:"Finshi mulecita?",note:"Polite/plural form."},
{en:"I am learning Bemba",bem:"Ndesambilila iciBemba.",note:"A useful learner phrase."},
{en:"I don't know",bem:"Nshishibe.",note:"Please verify spelling/usage for your preferred variety."},
{en:"Yes",bem:"Eya.",note:"A common affirmative response."},
{en:"No",bem:"Awe.",note:"A common negative response."}
];

let words=[...seedWords], phrases=[...seedPhrases], activeCategory="all", supabase=null;
const $=s=>document.querySelector(s);
const norm=s=>(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[?!.,'"]/g,"").trim().replace(/\s+/g," ");
function initSupabase(){
 const c=window.BEMBA_CONFIG||{};
 if(window.supabase?.createClient && c.SUPABASE_URL?.startsWith("https://") && c.SUPABASE_ANON_KEY && !c.SUPABASE_ANON_KEY.includes("PASTE_")){
  supabase=window.supabase.createClient(c.SUPABASE_URL,c.SUPABASE_ANON_KEY);
  $("#connectionStatus").textContent="Supabase connected";
  loadRemote();
 }
}
async function loadRemote(){
 try{
  const [w,p]=await Promise.all([
   supabase.from("bemba_words").select("*").eq("status","published").limit(2000),
   supabase.from("bemba_phrases").select("*").eq("status","published").limit(1000)
  ]);
  if(!w.error && w.data?.length) words=[...w.data,...seedWords];
  if(!p.error && p.data?.length) phrases=[...p.data.map(x=>({en:x.english,bem:x.bemba,note:x.notes||""})),...seedPhrases];
  renderDictionary();renderLessons();
 }catch(e){console.warn("Using local starter content",e)}
}
function switchView(name){
 document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.view===name));
 document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+name));
}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>switchView(b.dataset.view)));
function speak(text){
 if(!("speechSynthesis" in window)){alert("This browser does not provide speech playback.");return}
 speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang="bem-ZM";u.rate=.86;
 const voices=speechSynthesis.getVoices();const v=voices.find(x=>x.lang.toLowerCase().startsWith("bem"));
 if(v)u.voice=v; else u.lang="en-ZM";
 speechSynthesis.speak(u);
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-speak]");if(b)speak(b.dataset.speak)});
function addMessage(text,translation,who="bot",audioText=""){
 const el=document.createElement("div");el.className="message "+who;
 const safe=document.createElement("p");safe.textContent=text;el.appendChild(safe);
 if(translation){const t=document.createElement("p");t.className="translation";t.textContent=translation;el.appendChild(t)}
 if(who==="bot"&&audioText){const b=document.createElement("button");b.className="speak small";b.textContent="🔊 Listen";b.dataset.speak=audioText;el.appendChild(b)}
 $("#chatBox").appendChild(el);$("#chatBox").scrollTop=$("#chatBox").scrollHeight;
}
function findPhrase(input){
 const q=norm(input);
 return phrases.find(p=>norm(p.en)===q || norm(p.bem)===q || (q.includes("how are you")&&norm(p.en).includes("how are you")) || (q.includes("muli shani")&&norm(p.bem).includes("muli shani")));
}
function replyTo(input){
 const p=findPhrase(input);
 if(p)return {b:p.bem,e:p.en};
 const w=words.find(x=>norm(x.english)===norm(input)||norm(x.bemba)===norm(input));
 if(w)return {b:w.bemba,e:w.english};
 const partial=words.filter(x=>norm(x.english).includes(norm(input))||norm(x.bemba).includes(norm(input))).slice(0,3);
 if(partial.length)return {b:partial.map(x=>x.bemba).join(" · "),e:partial.map(x=>x.english).join(" · ")};
 return {b:"Nshishibe bwino ici.",e:"I don't know this expression well enough yet. Please teach me or try a simpler phrase."};
}
$("#chatForm").addEventListener("submit",e=>{
 e.preventDefault();const input=$("#chatInput").value.trim();if(!input)return;
 addMessage(input,"","user");$("#chatInput").value="";
 const r=replyTo(input);setTimeout(()=>addMessage(r.b,r.e,"bot",r.b),180);
});
document.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{$("#chatInput").value=b.dataset.prompt;$("#chatForm").requestSubmit()}));
function renderDictionary(){
 const q=norm($("#dictionarySearch").value);const list=words.filter(w=>(activeCategory==="all"||w.category===activeCategory)&&(!q||norm(w.bemba).includes(q)||norm(w.english).includes(q)));
 $("#wordCount").textContent=words.length+" entries";
 $("#dictionaryList").innerHTML="";
 list.forEach(w=>{
  const card=document.createElement("article");card.className="word-card";
  const info=document.createElement("div");const b=document.createElement("strong");b.textContent=w.bemba;const en=document.createElement("small");en.textContent=w.english;const cat=document.createElement("span");cat.className="category";cat.textContent=(w.category||"word")+(w.verified?" · verified":" · needs review");info.append(b,en,cat);
  const actions=document.createElement("div");actions.className="word-actions";const play=document.createElement("button");play.textContent="🔊";play.title="Listen";play.addEventListener("click",()=>speak(w.bemba));actions.append(play);card.append(info,actions);$("#dictionaryList").append(card);
 });
 if(!list.length)$("#dictionaryList").textContent="No matching entries yet.";
}
$("#dictionarySearch").addEventListener("input",renderDictionary);
document.querySelectorAll("[data-category]").forEach(b=>b.addEventListener("click",()=>{activeCategory=b.dataset.category;document.querySelectorAll("[data-category]").forEach(x=>x.classList.toggle("active",x===b));renderDictionary()}));
function renderLessons(){
 $("#lessonList").innerHTML="";
 const card=document.createElement("article");card.className="lesson-card";const h=document.createElement("h3");h.textContent="Meeting someone";card.append(h);
 phrases.slice(0,12).forEach(p=>{const line=document.createElement("div");line.className="lesson-line";const a=document.createElement("strong");a.textContent=p.bem;const b=document.createElement("span");b.textContent=p.en;line.append(a,b);card.append(line)});
 $("#lessonList").append(card);
}
$("#contributionForm").addEventListener("submit",async e=>{
 e.preventDefault();const row={english:$("#conEnglish").value.trim(),bemba:$("#conBemba").value.trim(),kind:$("#conType").value,variant:$("#conVariant").value,notes:$("#conNotes").value.trim(),status:"pending"};
 if(!supabase){$("#contributionStatus").textContent="Saved nowhere yet: connect Supabase in config.js and run schema.sql to submit contributions. Your entry has not been uploaded.";return}
 const {error}=await supabase.from("bemba_contributions").insert(row);
 $("#contributionStatus").textContent=error?"Could not submit: "+error.message:"Thank you! Your contribution was submitted for review.";
 if(!error)e.target.reset();
});
renderDictionary();renderLessons();initSupabase();
if("serviceWorker" in navigator && location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));

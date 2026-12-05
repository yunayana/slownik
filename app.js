{
const SB_URL='https://eshxvxymnkncuvrdsbqw.supabase.co';
const SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVzaHh2eHltbmtuY3V2cmRzYnF3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTc1OTIsImV4cCI6MjExMTg5MzU5Mn0.CWSE43f2jsYfsvvBq_RswtZ_9cepq0mWdo4cy76oYbU';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const AL='A Ą B C Ć D E Ę F G H I J K L Ł M N Ń O Ó P Q R S Ś T U V W X Y Z Ź Ż'.split(' ');
const coll=new Intl.Collator('pl');
const VIEWS=['book','cards','exam','add','import','login'];
const ADMIN_VIEWS=['add','import'];
const S={words:[],prog:{b:{},exams:[]},f:{q:'',type:'all',ch:'all',topic:'all',fresh:false,hide:false},view:'book',loaded:false,user:null,admin:false,editId:null,nextDeck:null,authMode:'in',recovery:false};
const SPK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
let sb=null;
try{sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}})}catch(e){sb=null}

const norm=s=>String(s||'').toLowerCase().replace(/ł/g,'l').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim();
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const letterOf=w=>{const c=String(w.pl||'').trim().charAt(0).toLocaleUpperCase('pl');return AL.includes(c)?c:'#'};
const box=id=>S.prog.b[id]||0;
const dots=n=>'<span class="dots" title="Прогрес: '+n+' з 5">'+[1,2,3,4,5].map(i=>'<i class="'+(i<=n?'f':'')+'"></i>').join('')+'</span>';
const canSpeak='speechSynthesis' in window;
const spk=t=>canSpeak&&t?'<button class="spk" type="button" data-say="'+esc(t)+'" aria-label="Вимова">'+SPK+'</button>':'';
const fmtDate=v=>{const d=v?new Date(v):new Date();return d.getDate().toString().padStart(2,'0')+'.'+(d.getMonth()+1).toString().padStart(2,'0')+'.'+d.getFullYear()};
const plural=(n,a,b,c)=>{const m=n%10,h=n%100;return n+' '+(m===1&&h!==11?a:m>=2&&m<=4&&(h<12||h>14)?b:c)};
const fromRow=r=>({id:r.id,pl:r.pl,ua:r.ua,lit:r.lit||'',gram:r.gram||'',ex:r.ex||'',exUa:r.ex_ua||'',type:r.type,ch:r.ch,topic:r.topic||'',created:Date.parse(r.created_at)||0});
const toRow=d=>({pl:d.pl,ua:d.ua,lit:d.lit||'',gram:d.gram||'',ex:d.ex||'',ex_ua:d.exUa||'',type:d.type==='idiom'?'idiom':'word',ch:Math.max(1,+d.ch||1),topic:d.topic||''});
const status=t=>{$('#status').textContent=t||''};

function filtered(){const f=S.f,q=norm(f.q);return S.words.filter(w=>(f.type==='all'||w.type===f.type)&&(f.ch==='all'||String(w.ch)===f.ch)&&(f.topic==='all'||w.topic===f.topic)&&(!f.fresh||box(w.id)<3)&&(!q||norm([w.pl,w.ua,w.lit,w.ex,w.exUa].join(' ')).includes(q))).sort((a,b)=>coll.compare(a.pl,b.pl))}

let plVoice=null;
function pickVoice(){try{const vs=speechSynthesis.getVoices();plVoice=vs.find(v=>/^pl/i.test(v.lang))||null}catch(e){}}
if(canSpeak){pickVoice();speechSynthesis.addEventListener?.('voiceschanged',pickVoice)}
function say(t){if(!canSpeak)return;try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang='pl-PL';if(plVoice)u.voice=plVoice;u.rate=.9;speechSynthesis.speak(u)}catch(e){}}

/* ---------- progress ---------- */
const LK='slownik-prog-v2';
function readLocal(){try{const p=JSON.parse(localStorage.getItem(LK)||'null');if(p&&p.b)return p}catch(e){}return {b:{},exams:[]}}
function saveLocal(){try{localStorage.setItem(LK,JSON.stringify(S.prog))}catch(e){}}
let saveQ=Promise.resolve();
function mark(id,ok){
 const b=ok?Math.min(5,box(id)+1):0;S.prog.b[id]=b;
 if(!S.user||!sb){saveLocal();return}
 const uid=S.user.id;
 saveQ=saveQ.then(()=>sb.from('progress').upsert({user_id:uid,word_id:id,box:b,updated_at:new Date().toISOString()},{onConflict:'user_id,word_id'})).then(r=>{if(r&&r.error)status('Прогрес не зберігся: '+r.error.message)}).catch(()=>status('Прогрес не зберігся — перевір інтернет.'));
}
async function loadProgress(){
 if(!S.user||!sb){S.prog=readLocal();render();return}
 const [p,e]=await Promise.all([sb.from('progress').select('word_id,box'),sb.from('exams').select('mode,n,ok,created_at').order('created_at',{ascending:false}).limit(20)]);
 const b={};(p.data||[]).forEach(r=>b[r.word_id]=r.box);
 const local=readLocal(),ids=new Set(S.words.map(w=>w.id)),ups=[];
 for(const [id,bx] of Object.entries(local.b||{}))if(ids.has(id)&&bx>(b[id]||0)){b[id]=bx;ups.push({user_id:S.user.id,word_id:id,box:bx})}
 S.prog={b,exams:(e.data||[]).reverse().map(x=>({d:fmtDate(x.created_at),mode:x.mode,n:x.n,ok:x.ok}))};
 if(ups.length){const r=await sb.from('progress').upsert(ups,{onConflict:'user_id,word_id'});if(!r.error)try{localStorage.removeItem(LK)}catch(_){}}
 render();
}
function saveExam(rec){
 (S.prog.exams??=[]).push({d:fmtDate(),mode:rec.mode,n:rec.n,ok:rec.ok});S.prog.exams=S.prog.exams.slice(-20);
 if(S.user&&sb)sb.from('exams').insert(rec).then(r=>{if(r.error)status('Результат не зберігся: '+r.error.message)});else saveLocal();
}

/* ---------- words ---------- */
async function loadWords(){
 if(!sb){S.loaded=true;status('Не вдалося підключитися до бази. Онови сторінку.');render();return}
 const {data,error}=await sb.from('words').select('*');
 if(error){S.loaded=true;status('Не вдалося завантажити словник: '+error.message);render();return}
 S.words=data.map(fromRow);S.loaded=true;status('');
 renderFilterOptions();
 if(S.view==='cards'&&!deck.length)buildDeck();
 if(S.view==='add')dupCheck();
 render();
}
let reloadT=null;const reloadSoon=()=>{clearTimeout(reloadT);reloadT=setTimeout(loadWords,600)};
function liveWords(){
 if(!sb)return;
 sb.channel('words-live').on('postgres_changes',{event:'*',schema:'public',table:'words'},p=>{
  if(p.eventType==='DELETE'){S.words=S.words.filter(w=>w.id!==(p.old&&p.old.id))}
  else{const w=fromRow(p.new),i=S.words.findIndex(x=>x.id===w.id);if(i<0)S.words.push(w);else S.words[i]=w}
  renderFilterOptions();if(S.view!=='exam')render();else renderStats();
 }).subscribe();
}
async function writeWord(d,id){
 if(!sb)throw {message:'нема з’єднання'};
 const row=toRow(d);
 const r=id?await sb.from('words').update(row).eq('id',id):await sb.from('words').insert(row);
 if(r.error)throw r.error;
 reloadSoon();
}
function errText(e){
 if(e&&e.code==='23505')return 'Таке слово вже є в словнику.';
 if(e&&(e.code==='42501'||/row-level security/i.test(e.message||'')))return 'Немає прав змінювати словник.';
 return 'Не вдалося зберегти: '+((e&&e.message)||'спробуй ще раз');
}

/* ---------- header, filters, routing ---------- */
function renderStats(){
 const n=S.words.length,known=S.words.filter(w=>box(w.id)>=3).length,mid=S.words.filter(w=>{const b=box(w.id);return b>0&&b<3}).length;
 $('#stats').innerHTML=[[n,'у словнику'],[mid,'вчу'],[known,'знаю']].map(([v,l])=>'<div class="stat"><b>'+v+'</b><span>'+l+'</span></div>').join('');
}
function renderWho(){
 $('#who').innerHTML=S.user?'<span>'+esc(S.user.email)+(S.admin?' · адмін':'')+'</span><button class="link" type="button" id="logout">Вийти</button>':'<a href="#login">Увійти</a>';
 document.querySelectorAll('[data-admin]').forEach(a=>a.hidden=!S.admin);
}
function renderFilterOptions(){
 const chs=[...new Set(S.words.map(w=>String(w.ch||1)))].sort((a,b)=>a-b);
 const tps=[...new Set(S.words.map(w=>w.topic).filter(Boolean))].sort(coll.compare);
 if(S.f.ch!=='all'&&!chs.includes(S.f.ch))S.f.ch='all';
 if(S.f.topic!=='all'&&!tps.includes(S.f.topic))S.f.topic='all';
 $('#fch').innerHTML='<option value="all">Усі розділи</option>'+chs.map(c=>'<option value="'+esc(c)+'">Розділ '+esc(c)+'</option>').join('');
 $('#fch').value=S.f.ch;
 $('#ftopic').innerHTML='<option value="all">Усі теми</option>'+tps.map(t=>'<option>'+esc(t)+'</option>').join('');
 $('#ftopic').value=S.f.topic;
 $('#topics').innerHTML=tps.map(t=>'<option value="'+esc(t)+'">').join('');
 document.querySelectorAll('#ftype button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===S.f.type));
}
function route(){
 const h=location.hash.slice(1);
 S.view=VIEWS.includes(h)?h:'book';
 const locked=ADMIN_VIEWS.includes(S.view)&&!S.admin;
 VIEWS.forEach(v=>$('#v-'+v).hidden=v!==S.view||locked);
 $('#v-locked').hidden=!locked;
 document.querySelectorAll('#tabs a').forEach(a=>a.getAttribute('href')==='#'+S.view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 $('#filters').hidden=!['book','cards','exam'].includes(S.view);
 $('#hidewrap').hidden=S.view!=='book';
 if(S.view==='cards'){buildDeck(S.nextDeck);S.nextDeck=null}
 if(S.view==='exam'&&ex&&ex.done)ex=null;
 if(S.view==='add'&&!S.editId&&!locked)resetForm();
 render();
}
function render(){
 renderStats();renderWho();
 $('#hint').innerHTML=!S.user&&['cards','exam'].includes(S.view)?'<a href="#login">Увійди</a>, щоб прогрес зберігався в акаунті й був однаковий на телефоні та комп’ютері. Без входу він живе тільки в цьому браузері.':'';
 if(S.view==='book')renderBook();
 if(S.view==='cards')renderCards();
 if(S.view==='exam')renderExam();
 if(S.view==='login')renderLogin();
}

/* ---------- book ---------- */
function entry(w){
 return '<article class="entry" data-id="'+esc(w.id)+'"><div class="hw"><span class="pl">'+esc(w.pl)+'</span>'+(w.gram?'<span class="gram">'+esc(w.gram)+'</span>':'')+spk(w.pl)+dots(box(w.id))+'</div>'+
 '<p class="ua">'+esc(w.ua)+'</p>'+(w.lit?'<p class="lit">дослівно: '+esc(w.lit)+'</p>':'')+
 (w.ex?'<p class="ex">'+esc(w.ex)+(w.exUa?'<span class="exua"> — '+esc(w.exUa)+'</span>':'')+'</p>':'')+
 '<div class="meta"><span>'+(w.type==='idiom'?'ідіома':'слово')+' · розділ '+esc(w.ch||1)+(w.topic?' · '+esc(w.topic):'')+'</span>'+(S.admin?'<button class="link" type="button" data-edit="'+esc(w.id)+'">Редагувати</button>':'')+'</div></article>';
}
function renderBook(){
 const list=filtered(),g={};
 list.forEach(w=>(g[letterOf(w)]??=[]).push(w));
 const rail='<nav class="rail" aria-label="Абетка">'+AL.map((L,i)=>'<button type="button" data-l="'+i+'"'+(g[L]?'':' disabled')+'>'+L+'</button>').join('')+'</nav>';
 let body;
 if(!S.loaded)body='<div class="empty"><b>Відкриваю зошит…</b></div>';
 else if(!S.words.length)body='<div class="empty"><b>Словник порожній</b>Слова з’являться, щойно їх додадуть.</div>';
 else if(!list.length)body='<div class="empty"><b>Нічого не знайшлося</b>Зміни пошук або фільтри.</div>';
 else body=[...AL,'#'].filter(L=>g[L]).map(L=>'<section class="letter" id="L-'+(AL.indexOf(L)<0?'x':AL.indexOf(L))+'"><h3>'+esc(L)+'</h3>'+g[L].map(entry).join('')+'</section>').join('');
 $('#v-book').innerHTML='<div class="book"><div class="'+(S.f.hide?'hidetr':'')+'">'+body+'</div>'+rail+'</div>';
}

/* ---------- cards ---------- */
let deck=[],di=0,flipped=false,cdir='pl',cknown=0;
function buildDeck(ids){
 const src=ids?S.words.filter(w=>ids.includes(w.id)):filtered();
 deck=shuffle(src).sort((a,b)=>box(a.id)-box(b.id));di=0;flipped=false;cknown=0;
}
function backFace(w){
 const top=cdir==='pl'?'<span class="big ua">'+esc(w.ua)+'</span>':'<span class="big">'+esc(w.pl)+'</span>'+(w.gram?'<span class="gram">'+esc(w.gram)+'</span>':'');
 return top+(w.lit?'<span class="lit">дослівно: '+esc(w.lit)+'</span>':'')+(w.ex?'<span class="ex">'+esc(w.ex)+(w.exUa?'<span class="exua"> — '+esc(w.exUa)+'</span>':'')+'</span>':'');
}
function renderCards(){
 const v=$('#v-cards');
 const head='<div class="cardbar"><div class="seg" id="cdir"><button type="button" data-v="pl" aria-pressed="'+(cdir==='pl')+'">PL → UA</button><button type="button" data-v="ua" aria-pressed="'+(cdir==='ua')+'">UA → PL</button></div>'+
  (deck.length?'<span class="count">'+Math.min(di+1,deck.length)+' / '+deck.length+'</span>':'')+'<button class="ghost" type="button" id="reshuffle">Перемішати</button></div>';
 if(!S.loaded){v.innerHTML='<div class="empty"><b>Відкриваю зошит…</b></div>';return}
 if(!deck.length){v.innerHTML=head+'<div class="empty"><b>Карток немає</b>Під ці фільтри не підходить жодне слово.</div>';return}
 if(di>=deck.length){v.innerHTML=head+'<div class="panel" style="text-align:center"><p class="score">'+cknown+' / '+deck.length+'</p><p>Колоду пройдено. Слова, які ти ще вчиш, наступного разу підуть першими.</p><div class="row" style="justify-content:center"><button class="btn" type="button" id="again">Ще раз</button><a class="ghost" href="#exam" style="text-decoration:none">До екзамену</a></div></div>';return}
 const w=deck[di];
 v.innerHTML=head+'<div class="bar"><i style="width:'+(di/deck.length*100)+'%"></i></div>'+
 '<div class="cardwrap"><button class="card'+(flipped?' on':'')+'" type="button" id="card" aria-label="Перевернути картку"><span class="face front">'+
 (cdir==='pl'?'<span class="big">'+esc(w.pl)+'</span>':'<span class="big ua">'+esc(w.ua)+'</span>')+dots(box(w.id))+'<span class="hint">натисни, щоб перевернути</span></span><span class="face back">'+backFace(w)+'</span></button></div>'+
 '<div class="answer"><button class="btn no" type="button" id="cno">Ще вчу</button>'+spk(w.pl)+'<button class="btn yes" type="button" id="cyes">Знаю</button></div><p class="keys">Пробіл — перевернути · ← ще вчу · → знаю</p>';
}
function cardAnswer(ok){if(di>=deck.length)return;mark(deck[di].id,ok);if(ok)cknown++;di++;flipped=false;renderStats();renderCards()}
function flip(){const c=$('#card');if(!c)return;flipped=!flipped;c.classList.toggle('on',flipped)}

/* ---------- exam ---------- */
let ex=null,exSet={n:'10',mode:'pl'};
function makeOpts(w){
 let others=shuffle(S.words.filter(x=>x.id!==w.id&&x.type===w.type));
 if(others.length<3)others=others.concat(shuffle(S.words.filter(x=>x.id!==w.id&&x.type!==w.type)));
 return shuffle([w,...others.slice(0,3)]);
}
function startExam(ids){
 const pool=ids?S.words.filter(w=>ids.includes(w.id)):filtered();
 const n=exSet.n==='all'||ids?pool.length:Math.min(+exSet.n,pool.length);
 ex={mode:exSet.mode,qs:shuffle(pool).slice(0,n).map(w=>({w,opts:exSet.mode==='write'?null:makeOpts(w),ans:null,ok:null})),i:0,done:false};
 renderExam();
}
function renderExam(){
 const v=$('#v-exam');
 if(!S.loaded){v.innerHTML='<div class="empty"><b>Відкриваю зошит…</b></div>';return}
 if(!ex){
  const pool=filtered().length;
  const hist=(S.prog.exams||[]).slice(-5).reverse();
  v.innerHTML='<div class="panel"><h2>Екзамен</h2><p class="help">Питання беруться з поточних фільтрів: '+plural(pool,'слово','слова','слів')+'. Правильні відповіді рухають слово до «знаю», помилки повертають на початок.</p>'+
  '<div class="row"><label>Питань</label><div class="seg" id="exn">'+['10','20','all'].map(k=>'<button type="button" data-v="'+k+'" aria-pressed="'+(exSet.n===k)+'">'+(k==='all'?'Усі':k)+'</button>').join('')+'</div></div>'+
  '<div class="row"><label>Формат</label><div class="seg" id="exm">'+[['pl','PL → UA'],['ua','UA → PL'],['write','Написати польською']].map(([k,l])=>'<button type="button" data-v="'+k+'" aria-pressed="'+(exSet.mode===k)+'">'+l+'</button>').join('')+'</div></div>'+
  (S.words.length<4&&exSet.mode!=='write'?'<p class="warn">Для тесту з варіантами потрібно хоча б 4 слова в словнику.</p>':'')+
  '<div class="row"><button class="btn" type="button" id="exStart"'+(!pool||(S.words.length<4&&exSet.mode!=='write')?' disabled':'')+'>Почати</button></div>'+
  (hist.length?'<h3>Останні спроби</h3><ul class="hist">'+hist.map(h=>'<li>'+esc(h.d)+' · '+esc(h.ok)+' з '+esc(h.n)+' · '+esc(h.mode==='write'?'письмово':h.mode==='ua'?'UA → PL':'PL → UA')+'</li>').join('')+'</ul>':'')+'</div>';
  return;
 }
 if(ex.done){
  const ok=ex.qs.filter(q=>q.ok).length,bad=ex.qs.filter(q=>!q.ok);
  v.innerHTML='<div class="panel"><h2>Результат</h2><p class="score">'+ok+' / '+ex.qs.length+'</p><p>'+(ok===ex.qs.length?'Без жодної помилки.':ok/ex.qs.length>=.7?'Добре! Залишилось трохи підтягнути.':'Є над чим попрацювати — повтори помилки в картках.')+'</p>'+
  (bad.length?'<h3>Помилки</h3><ul class="mist">'+bad.map(q=>'<li><b class="pl" style="font-size:24px">'+esc(q.w.pl)+'</b> — '+esc(q.w.ua)+(q.ans?' <span class="gram">(твоя відповідь: '+esc(q.ans)+')</span>':'')+'</li>').join('')+'</ul>':'')+
  '<div class="row">'+(bad.length?'<button class="btn" type="button" id="exMist">Помилки в картки</button><button class="ghost" type="button" id="exMistAgain">Екзамен з помилок</button>':'')+'<button class="ghost" type="button" id="exNew">Новий екзамен</button></div></div>';
  return;
 }
 const q=ex.qs[ex.i],w=q.w,ans=q.ans!==null;
 let body='<div class="cardbar"><span class="count">Питання '+(ex.i+1)+' з '+ex.qs.length+'</span><button class="link" type="button" id="exQuit">Завершити</button></div><div class="bar"><i style="width:'+(ex.i/ex.qs.length*100)+'%"></i></div>';
 if(ex.mode==='pl'){body+='<p class="q">'+esc(w.pl)+'</p>'}
 else{body+='<p class="q ua">'+esc(w.ua)+'</p>'+(w.lit&&ex.mode==='write'?'<p class="lit">підказка: '+esc(w.lit)+'</p>':'')}
 if(ex.mode==='write'){
  body+='<form id="wans" class="row"><input type="text" id="wansIn" style="flex:1 1 260px" placeholder="Напиши польською" autocomplete="off" autocapitalize="off" spellcheck="false"'+(ans?' disabled value="'+esc(q.ans)+'"':'')+'><button class="btn" type="submit"'+(ans?' disabled':'')+'>Перевірити</button></form>';
  if(ans)body+='<p class="fb '+(q.ok?'ok':'bad')+'">'+(q.ok?(q.near?'Зараховано, але перевір польські літери: ':'Правильно: '):'Правильна відповідь: ')+'<span class="pl" style="font-size:26px">'+esc(w.pl)+'</span></p>';
 }else{
  body+='<div class="opts">'+q.opts.map((o,k)=>{const cls=ans?(o.id===w.id?' ok':o.id===q.pick?' bad':''):'';return '<button class="opt'+(ex.mode==='ua'?' pl':'')+cls+'" type="button" data-opt="'+k+'"'+(ans?' disabled':'')+'>'+esc(ex.mode==='pl'?o.ua:o.pl)+'</button>'}).join('')+'</div>';
  if(ans)body+='<p class="fb '+(q.ok?'ok':'bad')+'">'+(q.ok?'Правильно!':'Ні, правильно: '+esc(ex.mode==='pl'?w.ua:w.pl))+'</p>';
 }
 if(ans)body+=(w.ex?'<p class="ex">'+esc(w.ex)+(w.exUa?'<span class="exua"> — '+esc(w.exUa)+'</span>':'')+'</p>':'')+'<div class="row">'+spk(w.pl)+'<button class="btn" type="button" id="exNext">'+(ex.i+1<ex.qs.length?'Далі':'Результат')+'</button></div>';
 v.innerHTML='<div class="panel">'+body+'</div>';
 const inp=$('#wansIn');if(inp&&!ans)inp.focus();else{const nb=$('#exNext');if(nb)nb.focus()}
}
function exAnswer(q,ans,ok,near){q.ans=ans;q.ok=ok;q.near=near;mark(q.w.id,ok);renderStats();renderExam()}
function exNext(){
 if(ex.i+1<ex.qs.length){ex.i++;renderExam();return}
 ex.done=true;
 if(ex.qs.some(q=>q.ans!==null))saveExam({mode:ex.mode,n:ex.qs.length,ok:ex.qs.filter(q=>q.ok).length});
 renderExam();
}

/* ---------- login ---------- */
function renderLogin(){
 const v=$('#v-login');
 if(!sb){v.innerHTML='<div class="empty"><b>База недоступна</b>Онови сторінку пізніше.</div>';return}
 if(S.recovery){
  v.innerHTML='<div class="panel auth"><h2>Новий пароль</h2><form id="newPass"><label>Новий пароль<input type="password" id="np" minlength="6" autocomplete="new-password" required></label><button class="btn" type="submit">Зберегти пароль</button><p class="err" id="authErr"></p></form></div>';return;
 }
 if(S.user){
  v.innerHTML='<div class="panel auth"><h2>Ти в акаунті</h2><p>'+esc(S.user.email)+'</p><div class="row"><a class="btn" href="#cards" style="text-decoration:none">До карток</a><button class="ghost" type="button" id="logout2">Вийти</button></div></div>';return;
 }
 const m=S.authMode;
 v.innerHTML='<div class="panel auth"><h2>'+(m==='up'?'Реєстрація':m==='reset'?'Відновлення пароля':'Вхід')+'</h2>'+
 (m==='reset'?'':'<div class="seg" id="authTabs"><button type="button" data-v="in" aria-pressed="'+(m==='in')+'">Вхід</button><button type="button" data-v="up" aria-pressed="'+(m==='up')+'">Реєстрація</button></div>')+
 '<form id="authForm"><label>Пошта<input type="email" id="ae" autocomplete="email" required></label>'+
 (m==='reset'?'':'<label>Пароль <span class="note">мінімум 6 символів</span><input type="password" id="ap" minlength="6" autocomplete="'+(m==='up'?'new-password':'current-password')+'" required></label>')+
 '<button class="btn" type="submit" id="authBtn">'+(m==='up'?'Створити акаунт':m==='reset'?'Надіслати лист':'Увійти')+'</button><p class="err" id="authErr"></p></form>'+
 '<div class="row">'+(m==='reset'?'<button class="link" type="button" data-auth="in">Назад до входу</button>':'<button class="link" type="button" data-auth="reset">Забула пароль?</button>')+'</div></div>';
}
function authErr(e){
 const m=(e&&e.message)||'';
 if(/invalid login/i.test(m))return 'Неправильна пошта або пароль.';
 if(/not confirmed/i.test(m))return 'Спершу підтверди пошту — лист уже в скриньці (перевір і «Спам»).';
 if(/already registered|already been registered/i.test(m))return 'Ця пошта вже зареєстрована — просто увійди.';
 if(/rate limit|security purposes/i.test(m))return 'Забагато спроб. Зачекай хвилину й спробуй ще.';
 if(/password/i.test(m)&&/6/.test(m))return 'Пароль має бути щонайменше 6 символів.';
 return m||'Щось пішло не так. Спробуй ще раз.';
}
async function onUserChange(){
 S.admin=false;
 if(S.user&&sb){try{const r=await sb.rpc('is_admin');S.admin=!!r.data}catch(e){}}
 await loadProgress();
 if(S.view==='login'&&S.user&&!S.recovery){location.hash='#book';return}
 route();
}

/* ---------- add / edit ---------- */
const F=k=>$('#f-'+k);
function resetForm(){
 S.editId=null;$('#wform').reset();F('ch').value=Math.max(1,...S.words.map(w=>+w.ch||1));
 $('#addTitle').textContent='Нове слово';$('#cancelEdit').hidden=true;$('#delZone').innerHTML='';$('#dupwarn').textContent='';
}
function startEdit(id){
 const w=S.words.find(x=>x.id===id);if(!w)return;
 S.editId=id;['pl','ua','type','gram','lit','ex','topic'].forEach(k=>F(k).value=w[k]||'');F('exua').value=w.exUa||'';F('ch').value=w.ch||1;
 if(!w.type)F('type').value='word';
 $('#addTitle').textContent='Редагування';$('#cancelEdit').hidden=false;$('#formMsg').textContent='';
 $('#delZone').innerHTML='<button class="link danger" type="button" id="delAsk">Видалити</button>';
 location.hash='#add';
}
function dupCheck(){
 const p=norm(F('pl').value),d=p&&S.words.find(w=>norm(w.pl)===p&&w.id!==S.editId);
 $('#dupwarn').textContent=d?'Таке вже є: '+d.pl+' — '+d.ua:'';
}

/* ---------- import ---------- */
let parsed=[];
function parsePosts(text){
 const out=[];let ch=null,topic=null,cur=null,tagCh=null,pending=null;
 const push=()=>{if(cur&&cur.pl&&cur.ua)out.push(cur);cur=null;pending=null};
 for(const raw of text.split(/\r?\n/)){
  const l=raw.replace(/\*\*|\|\||__/g,'').trim();if(!l)continue;
  let m=l.match(/Rozdzia[łl]\s*(\d+)\s*[·•:—–-]?\s*(.*)$/i);
  if(m&&!/^#/.test(l)){push();ch=+m[1];topic=m[2].trim()||null;continue}
  if(/^#/.test(l)){const t=l.match(/#rozdzia[łl]_?(\d+)/i);if(t)tagCh=+t[1];continue}
  m=l.match(/^(?:(?:\d️?⃣)+|\u{1F51F}|\d{1,3}[.)])\s*(.+)$/u);
  if(m){
   push();let h=m[1].trim(),gram='';
   const pr=h.match(/\[([^\]]+)\]/);if(pr){h=h.replace(pr[0],' ').trim();gram='['+pr[1]+']'}
   const g=h.match(/^(.*?)\s*\(([^()]*)\)\s*$/);if(g){h=g[1].trim();gram=(gram?gram+' ':'')+g[2].trim()}
   cur={pl:h.replace(/\s+/g,' '),gram,ua:'',lit:'',ex:'',exUa:'',ch,topic};continue;
  }
  if(!cur)continue;
  const set=(k,v)=>{if(k==='ua')cur.ua=(cur.ua?cur.ua+'; ':'')+v;else cur[k]=v};
  let k=null,v=null;
  if(/^дослівно\s*:/i.test(l)){k='lit';v=l.replace(/^дослівно\s*:\s*/i,'')}
  else if(/^=/.test(l)){k='ua';v=l.replace(/^=\s*/,'')}
  else if(/^💬/u.test(l)){k='ex';v=l.replace(/^💬\s*/u,'')}
  else if(/^(→|->)/.test(l)){k='exUa';v=l.replace(/^(→|->)\s*/,'')}
  if(k){if(v)set(k,v),pending=null;else pending=k;continue}
  if(pending){set(pending,l);pending=null}
 }
 push();
 return out.map(w=>{w.ch=w.ch||tagCh||null;w.type=w.lit?'idiom':(w.topic&&/слова|słowa/i.test(w.topic))?'word':(w.pl.split(' ').length>2?'idiom':'word');return w});
}
function renderPreview(){
 const p=$('#preview');
 if(!parsed.length){p.innerHTML='<p class="warn">Не знайшла жодного слова. Перевір, що кожен пункт починається з номера (1️⃣ або 1.) і має рядок «= переклад».</p>';return}
 const sel=parsed.filter(w=>w.on).length;
 p.innerHTML='<div class="prev">'+parsed.map((w,i)=>'<label class="prow"><input type="checkbox" data-pi="'+i+'"'+(w.on?' checked':'')+'><span><span class="pl">'+esc(w.pl)+'</span>'+(w.gram?' <span class="gram">'+esc(w.gram)+'</span>':'')+'<span class="badge">'+(w.type==='idiom'?'ідіома':'слово')+'</span>'+(w.dup?'<span class="badge dup">вже є</span>':'')+
 '<br><b>'+esc(w.ua)+'</b>'+(w.lit?'<br><span class="lit">дослівно: '+esc(w.lit)+'</span>':'')+(w.ex?'<br><span class="gram">'+esc(w.ex)+'</span>':'')+'</span></label>').join('')+'</div>'+
 '<div class="row"><button class="btn" type="button" id="impGo"'+(sel?'':' disabled')+'>Додати вибрані ('+sel+')</button><span class="msg" id="impMsg"></span></div>';
}

/* ---------- events ---------- */
$('#q').addEventListener('input',e=>{S.f.q=e.target.value;if(S.view==='cards')buildDeck();render()});
$('#fch').addEventListener('change',e=>{S.f.ch=e.target.value;if(S.view==='cards')buildDeck();render()});
$('#ftopic').addEventListener('change',e=>{S.f.topic=e.target.value;if(S.view==='cards')buildDeck();render()});
$('#ffresh').addEventListener('change',e=>{S.f.fresh=e.target.checked;if(S.view==='cards')buildDeck();render()});
$('#fhide').addEventListener('change',e=>{S.f.hide=e.target.checked;renderBook()});
$('#ftype').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;S.f.type=b.dataset.v;renderFilterOptions();if(S.view==='cards')buildDeck();render()});
F('pl').addEventListener('input',dupCheck);
$('#cancelEdit').addEventListener('click',()=>{resetForm();location.hash='#book'});
$('#wform').addEventListener('submit',async e=>{
 e.preventDefault();
 const data={pl:F('pl').value.trim(),ua:F('ua').value.trim(),type:F('type').value,gram:F('gram').value.trim(),lit:F('lit').value.trim(),ex:F('ex').value.trim(),exUa:F('exua').value.trim(),ch:Math.max(1,+F('ch').value||1),topic:F('topic').value.trim()};
 if(!data.pl||!data.ua)return;
 const btn=$('#saveBtn');btn.disabled=true;$('#formMsg').textContent='Зберігаю…';
 try{const wasEdit=!!S.editId;await writeWord(data,S.editId);resetForm();F('ch').value=data.ch;F('topic').value=data.topic;F('type').value=data.type;$('#formMsg').textContent=wasEdit?'Зміни збережено.':'Додано: '+data.pl;F('pl').focus()}
 catch(err){$('#formMsg').textContent=errText(err)}
 btn.disabled=false;
});
$('#parseBtn').addEventListener('click',()=>{
 const ch=+$('#i-ch').value||null,tp=$('#i-topic').value.trim()||null;
 parsed=parsePosts($('#imp').value).map(w=>{if(ch)w.ch=ch;if(tp)w.topic=tp;w.ch=w.ch||1;w.dup=S.words.some(x=>norm(x.pl)===norm(w.pl));w.on=!w.dup;return w});
 renderPreview();
});
$('#preview').addEventListener('change',e=>{const i=e.target.dataset.pi;if(i===undefined)return;parsed[+i].on=e.target.checked;const sel=parsed.filter(w=>w.on).length,b=$('#impGo');b.disabled=!sel;b.textContent='Додати вибрані ('+sel+')'});
$('#preview').addEventListener('click',async e=>{
 if(!e.target.closest('#impGo'))return;
 const b=$('#impGo'),todo=parsed.filter(w=>w.on);b.disabled=true;let done=0,skipped=0;
 for(const w of todo){
  $('#impMsg').textContent='Додаю '+(done+skipped+1)+' з '+todo.length+'…';
  try{await writeWord(w);w.on=false;w.dup=true;done++}
  catch(err){if(err&&err.code==='23505'){w.on=false;w.dup=true;skipped++;continue}renderPreview();$('#impMsg').textContent=errText(err);return}
 }
 renderPreview();$('#impMsg').textContent='Додано '+plural(done,'слово','слова','слів')+'.'+(skipped?' Пропущено як повтори: '+skipped+'.':'');
 if(done)$('#imp').value='';
});
document.addEventListener('click',async e=>{
 const t=e.target;
 const sp=t.closest('[data-say]');if(sp){e.stopPropagation();say(sp.dataset.say);return}
 const ed=t.closest('[data-edit]');if(ed){startEdit(ed.dataset.edit);return}
 const lb=t.closest('.rail button[data-l]');if(lb){const s=document.getElementById('L-'+lb.dataset.l);if(s)s.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});return}
 if(S.f.hide&&S.view==='book'){const en=t.closest('.entry');if(en&&!t.closest('button')){en.classList.toggle('rev');return}}
 if(t.closest('#logout')||t.closest('#logout2')){await sb.auth.signOut();return}
 const at=t.closest('#authTabs button')||t.closest('[data-auth]');if(at){S.authMode=at.dataset.v||at.dataset.auth;renderLogin();return}
 if(t.closest('#card')){flip();return}
 if(t.closest('#cno')){cardAnswer(false);return}
 if(t.closest('#cyes')){cardAnswer(true);return}
 if(t.closest('#reshuffle')||t.closest('#again')){buildDeck();renderCards();return}
 const cd=t.closest('#cdir button');if(cd){cdir=cd.dataset.v;flipped=false;renderCards();return}
 const en=t.closest('#exn button');if(en){exSet.n=en.dataset.v;renderExam();return}
 const em=t.closest('#exm button');if(em){exSet.mode=em.dataset.v;renderExam();return}
 if(t.closest('#exStart')){startExam();return}
 const op=t.closest('[data-opt]');if(op&&ex&&!ex.done){const q=ex.qs[ex.i];if(q.ans!==null)return;const o=q.opts[+op.dataset.opt];q.pick=o.id;exAnswer(q,o.id===q.w.id?'':(ex.mode==='pl'?o.ua:o.pl),o.id===q.w.id,false);return}
 if(t.closest('#exNext')){exNext();return}
 if(t.closest('#exQuit')){ex.qs=ex.qs.slice(0,ex.i+(ex.qs[ex.i].ans!==null?1:0));if(!ex.qs.length){ex=null;renderExam();return}ex.i=ex.qs.length-1;exNext();return}
 if(t.closest('#exNew')){ex=null;renderExam();return}
 if(t.closest('#exMist')){S.nextDeck=ex.qs.filter(q=>!q.ok).map(q=>q.w.id);location.hash='#cards';return}
 if(t.closest('#exMistAgain')){startExam(ex.qs.filter(q=>!q.ok).map(q=>q.w.id));return}
 if(t.closest('#delAsk')){$('#delZone').innerHTML='Видалити назавжди? <button class="link danger" type="button" id="delYes">Так</button><button class="link" type="button" id="delNo">Ні</button>';return}
 if(t.closest('#delNo')){$('#delZone').innerHTML='<button class="link danger" type="button" id="delAsk">Видалити</button>';return}
 if(t.closest('#delYes')){const id=S.editId;const r=await sb.from('words').delete().eq('id',id);if(r.error){$('#formMsg').textContent=errText(r.error);return}S.words=S.words.filter(w=>w.id!==id);resetForm();$('#formMsg').textContent='Видалено.';location.hash='#book';return}
});
document.addEventListener('submit',async e=>{
 const id=e.target.id;
 if(id==='wans'){
  e.preventDefault();
  const q=ex&&ex.qs[ex.i];if(!q||q.ans!==null)return;
  const a=$('#wansIn').value.trim();if(!a)return;
  const exact=a.toLowerCase().replace(/\s+/g,' ')===q.w.pl.toLowerCase().replace(/\s+/g,' ');
  const near=!exact&&norm(a)===norm(q.w.pl);
  exAnswer(q,a,exact||near,near);return;
 }
 if(id==='authForm'){
  e.preventDefault();
  const email=$('#ae').value.trim(),pass=$('#ap')?$('#ap').value:'',err=$('#authErr'),btn=$('#authBtn');
  btn.disabled=true;err.textContent='';
  try{
   if(S.authMode==='reset'){
    const r=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
    if(r.error)throw r.error;err.style.color='var(--ok)';err.textContent='Лист надіслано. Відкрий посилання з нього на цьому пристрої.';
   }else if(S.authMode==='up'){
    const r=await sb.auth.signUp({email,password:pass,options:{emailRedirectTo:location.origin+location.pathname}});
    if(r.error)throw r.error;
    if(!r.data.session){err.style.color='var(--ok)';err.textContent='Майже готово! Відкрий лист на пошті й натисни посилання для підтвердження, потім увійди.'}
   }else{
    const r=await sb.auth.signInWithPassword({email,password:pass});
    if(r.error)throw r.error;
   }
  }catch(x){err.style.color='';err.textContent=authErr(x)}
  btn.disabled=false;return;
 }
 if(id==='newPass'){
  e.preventDefault();
  const r=await sb.auth.updateUser({password:$('#np').value});
  if(r.error){$('#authErr').textContent=authErr(r.error);return}
  S.recovery=false;location.hash='#book';
 }
});
document.addEventListener('keydown',e=>{
 if(e.target.closest&&e.target.closest('input,textarea,select'))return;
 if(S.view==='cards'&&$('#card')){
  if(e.key===' '||e.key==='Enter'){e.preventDefault();flip()}
  else if(e.key==='ArrowLeft'){e.preventDefault();cardAnswer(false)}
  else if(e.key==='ArrowRight'){e.preventDefault();cardAnswer(true)}
 }
 if(S.view==='exam'&&ex&&!ex.done){
  const q=ex.qs[ex.i];
  if(q.ans===null&&q.opts&&/^[1-4]$/.test(e.key)){const b=document.querySelector('[data-opt="'+(+e.key-1)+'"]');if(b)b.click()}
 }
});
addEventListener('hashchange',route);

/* ---------- start ---------- */
renderFilterOptions();route();
(async()=>{
 await loadWords();
 liveWords();
 if(!sb){S.prog=readLocal();render();return}
 sb.auth.onAuthStateChange((ev,session)=>{
  const u=session&&session.user||null;
  if(ev==='PASSWORD_RECOVERY'){S.recovery=true;setTimeout(()=>{location.hash='#login';renderLogin()},0)}
  const changed=(u&&u.id)!==(S.user&&S.user.id);
  S.user=u;
  if(changed||ev==='INITIAL_SESSION')setTimeout(onUserChange,0);else renderWho();
 });
})();
}

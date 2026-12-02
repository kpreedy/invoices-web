{
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'$'+Number(n||0).toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2});
const pad=n=>String(n).padStart(2,'0');
const todayISO=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],DAY=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const pd=iso=>{const [y,m,d]=iso.split('-').map(Number);return new Date(y,m-1,d)};
const short=iso=>{const [y,m,d]=iso.split('-');return d+'/'+m+'/'+y.slice(2)};
const long=iso=>{const d=pd(iso);return pad(d.getDate())+'-'+MON[d.getMonth()]+'-'+d.getFullYear()};
const nice=iso=>{const d=pd(iso);return DAY[d.getDay()]+' '+d.getDate()+' '+MON[d.getMonth()]};
const uid=()=>Math.random().toString(36).slice(2,9);
const sortE=a=>a.slice().sort((x,y)=>(x.date+x.time).localeCompare(y.date+y.time));
const sum=a=>a.reduce((t,e)=>t+Number(e.amt||0),0);
const use=n=>window.claude&&window.claude.use?window.claude.use(n):Promise.resolve(null);
const KEY='classInvoices.v2';
const CAP=window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()?window.Capacitor.Plugins:null;

/* Class list from trishinewellness.com (Mat classes, Reformer classes, Pre/Postnatal) */
const SITE_CLASSES=[
 {name:'Vinyasa Flow',studio:'mat',kind:'yoga'},{name:'Hatha Yoga',studio:'mat',kind:'yoga'},{name:'MFR',studio:'mat',kind:'yoga'},
 {name:'Yin & Release',studio:'mat',kind:'yoga'},{name:'Restorative & Relax',studio:'mat',kind:'yoga'},{name:'Prenatal Friendly Yoga',studio:'mat',kind:'yoga'},
 {name:'Pilates Mat',studio:'mat',kind:'pilates'},
 {name:'Align',studio:'reformer',kind:'pilates'},{name:'Mixed Levels',studio:'reformer',kind:'pilates'},{name:'Strong',studio:'reformer',kind:'pilates'},
 {name:'Mums & Bubs',studio:'reformer',kind:'pilates'},
 {name:'Workshop',studio:'any',kind:'workshop'}];
const DEF={name:'',abn:'',email:'',phone:'',bank:{bank:'',accName:'',bsb:'',accNo:''},
 billTo:['TRI SHINE Wellness','92 638 042 412','claire@trishinewellness.com','0411 603 227'],nextNo:'',
 yoga:[{upTo:10,fee:60},{upTo:15,fee:70},{upTo:20,fee:80},{upTo:null,fee:90}],pilates:[{upTo:null,fee:40}],
 classes:SITE_CLASSES,times:['09:15','10:30','17:00','17:30','17:45','18:45','19:00']};
const KINDS={yoga:'Yoga',pilates:'Pilates',workshop:'Workshop'},STUDIOS={mat:'Mat',reformer:'Reformer',any:'Either'};

let S=null,LOGO='',LOGO_WH=[1,1],mode='memory',db=null,ref=null,logoRef=null,writing=Promise.resolve(),tm=null;
let editing=null,feeTouched=false,filter='all',kindSel='yoga',setOpen=false,statusMsg='',onboardEdit=false;
const clone=o=>JSON.parse(JSON.stringify(o));

function norm(x){
  const s=Object.assign(clone(DEF),x.settings||{});s.bank=Object.assign(clone(DEF.bank),s.bank||{});
  const fix=e=>Object.assign({kind:'yoga'},e);
  return {v:2,settings:s,current:{entries:((x.current||{}).entries||[]).map(fix),invDate:(x.current||{}).invDate},
    history:(x.history||[]).map(h=>Object.assign({},h,{entries:h.entries.map(fix)}))};
}
function setLogo(src){LOGO=src||'';if(!LOGO)return;const im=new Image();im.onload=()=>{LOGO_WH=[im.naturalWidth,im.naturalHeight]};im.src=LOGO}

/* ---------- storage: private per-person cloud doc, else this device ---------- */
const timeout=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r({code:'timeout'}),ms))]);
async function initStore(){
  if(CAP){mode='device';const r=await CAP.Preferences.get({key:KEY});S=r&&r.value?norm(JSON.parse(r.value)):null;
    const l=await CAP.Preferences.get({key:KEY+'.logo'});setLogo(l&&l.value||'');return}
  const [d,u]=await Promise.all([use('db'),use('user')]);
  let id=null;if(d&&u){try{id=await u.id()}catch(e){}}
  if(d&&id){
    db=d;ref=db.doc('data/users/'+id+'/state');logoRef=db.doc('data/users/'+id+'/logo');
    const snap=await timeout(ref.get(),10000);
    mode='cloud';
    if(snap.exists){S=norm(snap.data());const l=await logoRef.get().catch(()=>null);setLogo(l&&l.exists?l.data().src:'');return}
    let owner=false;try{owner=await u.isOwner()}catch(e){}
    if(owner){const sd=await db.doc('owner_seed/state').get().catch(()=>null);
      if(sd&&sd.exists){S=norm(sd.data());const lf=sd.data().logoFile;
        if(typeof lf==='string'&&/^[\w.-]+\.(jpg|png)$/.test(lf)){try{const bl=await (await fetch(lf)).blob();
          const src=await new Promise((ok,no)=>{const fr=new FileReader();fr.onload=()=>ok(fr.result);fr.onerror=no;fr.readAsDataURL(bl)});
          if(String(src).startsWith('data:image/')){setLogo(src);await logoRef.set({src:LOGO})}}catch(e){}}
        await ref.set(clone(S));db.doc('owner_seed/state').delete().catch(()=>{});return}}
    return;
  }
  try{const r=localStorage.getItem(KEY);S=r?norm(JSON.parse(r)):null;setLogo(localStorage.getItem(KEY+'.logo'));mode='local'}catch(e){mode='memory'}
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
}
function toLocal(why){mode='local';toast(why);flush();if(LOGO)saveLogo()}
function status(m){statusMsg=m;const el=$('#status');if(el)el.textContent=m}
function save(){clearTimeout(tm);status('Saving…');tm=setTimeout(flush,500)}
function flush(){
  const body=clone(S);
  if(mode==='cloud'){writing=writing.then(()=>ref.set(body)).then(()=>status('Saved')).catch(e=>{
    if(e&&e.code==='invalid_argument')toLocal('Your access can’t save to the shared app, so your entries are saved on this device.');
    else if(e&&e.code==='quota_exceeded')status('Storage full – download a backup');else status('Couldn’t save – check your connection')});return}
  if(mode==='device'){CAP.Preferences.set({key:KEY,value:JSON.stringify(body)}).then(()=>status('Saved on this phone')).catch(()=>status('Couldn’t save on this phone'));return}
  if(mode==='local'){try{localStorage.setItem(KEY,JSON.stringify(body));status('Saved on this device')}catch(e){status('Couldn’t save on this device')}return}
  status('Not saved – this view can’t keep data');
}
function saveLogo(){
  if(mode==='device'){(LOGO?CAP.Preferences.set({key:KEY+'.logo',value:LOGO}):CAP.Preferences.remove({key:KEY+'.logo'})).catch(()=>status('Couldn’t save logo'));return}
  if(mode==='cloud'){writing=writing.then(()=>LOGO?logoRef.set({src:LOGO}):logoRef.delete()).catch(()=>status('Couldn’t save logo'));return}
  try{LOGO?localStorage.setItem(KEY+'.logo',LOGO):localStorage.removeItem(KEY+'.logo')}catch(e){}
}

function toast(msg,undo){
  const t=$('#toast');t.innerHTML=esc(msg)+(undo?' <button id="undo">Undo</button>':'');t.classList.add('on');
  if(undo)$('#undo').onclick=()=>{undo();t.classList.remove('on')};
  clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),5500);
}
function ask(title,body,ok){
  const d=$('#dlg');d.innerHTML=`<h3>${esc(title)}</h3><p>${esc(body)}</p><div class="btns"><button class="pri" id="dok">${esc(ok)}</button><button class="sec" id="dno">Cancel</button></div>`;
  return new Promise(r=>{$('#dok').onclick=()=>{d.close();r(true)};$('#dno').onclick=()=>{d.close();r(false)};d.showModal()});
}

/* ---------- fees ---------- */
const sortT=t=>t.slice().sort((a,b)=>(a.upTo??1e9)-(b.upTo??1e9));
function fee(kind,n){if(kind==='workshop')return null;const t=sortT(S.settings[kind]||[]);const r=t.find(x=>x.upTo==null||n<=x.upTo);return r?r.fee:null}
function tierText(kind){
  if(kind==='workshop')return 'Workshops: enter the fee';
  const t=sortT(S.settings[kind]);if(t.length===1&&t[0].upTo==null)return money(t[0].fee)+' per class';
  let lo=1;return t.map(x=>{const s=x.upTo==null?lo+'+':lo+'–'+x.upTo;lo=(x.upTo||0)+1;return s+' '+money(x.fee).replace('.00','')}).join(' · ');
}
const findClass=n=>{const l=String(n).trim().toLowerCase();if(!l)return null;const c=S.settings.classes;
  return c.find(x=>x.name.toLowerCase()===l)||c.find(x=>x.name.toLowerCase().includes(l)||l.includes(x.name.toLowerCase()))||null};

function suggest(iso){
  const wd=pd(iso).getDay();
  const all=[...S.current.entries,...S.history.flatMap(h=>h.entries)].filter(e=>pd(e.date).getDay()===wd&&e.date!==iso);
  if(!all.length)return null;
  const last=all.map(e=>e.date).sort().pop(),done=S.current.entries.filter(e=>e.date===iso).map(e=>e.time);
  const g=sortE(all.filter(e=>e.date===last)).find(e=>!done.includes(e.time));if(!g)return null;
  const c=findClass(g.desc);return {time:g.time,desc:c?c.name:g.desc,kind:c?c.kind:g.kind};
}

/* ---------- views ---------- */
function headerHTML(tot,cur){
  const s=S?S.settings:DEF;
  const brand=LOGO?`<img src="${LOGO}" alt="${esc(s.name)}" class="logo">`:`<div class="brand">${esc(s.name||'Class invoices')}</div>`;
  if(!S||onboardEdit)return `<header class="top">${brand}<div class="sum"><div class="lbl">Class invoices</div></div></header>`;
  const range=cur.length?short(cur[0].date)+' – '+short(cur[cur.length-1].date):'No classes yet';
  return `<header class="top">${brand}<div class="sum">
    <div class="lbl">Current invoice${s.nextNo?' · No. '+esc(s.nextNo):''}${s.billTo[0]?' · to '+esc(s.billTo[0]):''}</div>
    <div class="big">${money(tot)}</div>
    <div class="meta">${cur.length} class${cur.length===1?'':'es'} · ${esc(range)}</div>
    <div class="status" id="status">${esc(statusMsg)}</div></div></header>`;
}
function detailsFields(s){return `
  <label>Your name or business name<input id="s_name" value="${esc(s.name)}" required></label>
  <div class="row2"><label>Your ABN<input id="s_abn" value="${esc(s.abn)}" inputmode="numeric"></label>
    <label>Your phone<input id="s_phone" value="${esc(s.phone)}" inputmode="tel"></label></div>
  <label>Your email<input id="s_email" type="email" value="${esc(s.email)}"></label>
  <fieldset><legend>Payment details</legend>
  <div class="row2"><label>Bank<input id="s_bank" value="${esc(s.bank.bank)}"></label><label>Account name<input id="s_acc" value="${esc(s.bank.accName)}"></label></div>
  <div class="row2"><label>BSB<input id="s_bsb" value="${esc(s.bank.bsb)}" inputmode="numeric"></label><label>Account no.<input id="s_no2" value="${esc(s.bank.accNo)}" inputmode="numeric"></label></div></fieldset>
  <label>Bill to (one line each)<textarea id="s_bill" rows="4">${esc(s.billTo.join('\n'))}</textarea></label>`}
function readDetails(s){
  Object.assign(s,{name:$('#s_name').value.trim(),abn:$('#s_abn').value.trim(),phone:$('#s_phone').value.trim(),email:$('#s_email').value.trim(),
    billTo:$('#s_bill').value.split('\n').map(x=>x.trim()).filter(Boolean)});
  s.bank={bank:$('#s_bank').value.trim(),accName:$('#s_acc').value.trim(),bsb:$('#s_bsb').value.trim(),accNo:$('#s_no2').value.trim()};
}

function render(){
  if(!S){$('#root').innerHTML=headerHTML()+`<main><section class="card"><h2>Set up your invoice</h2>
    <p class="intro">These details go on every invoice. You can change them later in Invoice settings.</p>
    <form id="ob">${detailsFields(clone(DEF))}<button class="pri" type="submit">Start logging classes</button></form>
    <p class="foot">${mode==='cloud'?'Your details are private to you.':mode==='device'?'Everything is saved on this phone.':'Saved on this device only.'}</p></section></main>`;
    $('#ob').onsubmit=ev=>{ev.preventDefault();S=norm({});readDetails(S.settings);if(!S.settings.name){$('#s_name').focus();return}render();save()};return}
  const s=S.settings,cur=sortE(S.current.entries),tot=sum(cur);
  const shown=s.classes.filter(c=>filter==='all'||c.studio===filter||c.studio==='any');
  $('#root').innerHTML=headerHTML(tot,cur)+`<main>
<section class="card add" aria-labelledby="addh">
  <h2 id="addh">${editing?'Edit class':'Log a class'}</h2>
  <form id="f" autocomplete="off">
    <div class="row2"><label>Date<input type="date" id="fdate" required></label><label>Time<input type="time" id="ftime" required></label></div>
    <div class="chips" id="tchips">${s.times.map(t=>`<button type="button" class="chip" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <div class="flab">Class</div>
    <div class="seg" role="group" aria-label="Show classes">${['all','mat','reformer'].map(k=>`<button type="button" data-fl="${k}" aria-pressed="${filter===k}">${k==='all'?'All':STUDIOS[k]}</button>`).join('')}</div>
    <div class="chips" id="cchips">${shown.map(c=>`<button type="button" class="chip k-${c.kind}" data-c="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div>
    <label><span class="vh">Class name</span><input id="fdesc" list="classes" required placeholder="Tap a class or type one"></label>
    <datalist id="classes">${s.classes.map(c=>`<option value="${esc(c.name)}">`).join('')}</datalist>
    <div class="flab">Fee type</div>
    <div class="seg" role="group" aria-label="Fee type" id="kseg">${Object.keys(KINDS).map(k=>`<button type="button" data-k="${k}">${KINDS[k]}</button>`).join('')}</div>
    <div class="row2"><label>Attendees<input type="number" id="fno" inputmode="numeric" min="0" step="1"></label>
      <label>Fee ($)<input type="number" id="famt" inputmode="decimal" min="0" step="0.01" required></label></div>
    <p class="hint" id="feehint"></p>
    <div class="btns"><button class="pri" type="submit">${editing?'Save changes':'Add class'}</button>
      ${editing?'<button type="button" id="cancel" class="sec">Cancel</button><button type="button" id="del" class="danger">Delete</button>':''}</div>
  </form>
</section>
<section class="card" aria-labelledby="lh">
  <div class="hrow"><h2 id="lh">This invoice</h2><span class="tot">${money(tot)}</span></div>
  ${cur.length?`<ul class="list">${cur.map(e=>`<li><button class="ent${editing===e.id?' sel':''}" data-id="${e.id}">
    <span class="d">${esc(nice(e.date))}<small>${esc(e.time)}</small></span>
    <span class="c">${esc(e.desc)}<small>${esc(KINDS[e.kind]||'')}${e.kind!=='workshop'||e.no?' · '+esc(e.no)+' attending':''}${e.over?' · fee changed':''}</small></span>
    <span class="a">${money(e.amt)}</span></button></li>`).join('')}</ul>`
   :`<p class="empty">Log each class above after you teach it. When the month’s done, download the invoice below.</p>`}
  <div class="btns end"><button class="pri" id="pdf" ${cur.length?'':'disabled'}>Download PDF invoice</button>
    <button class="sec" id="finish" ${cur.length?'':'disabled'}>Finish &amp; start new</button></div>
  <label class="inl">Invoice date<input type="date" id="invdate" value="${esc(S.current.invDate||todayISO())}"></label>
</section>
<section class="card" aria-labelledby="ph"><h2 id="ph">Past invoices</h2>
  ${S.history.length?`<ul class="past">${S.history.slice().reverse().map(h=>{const r=sortE(h.entries);return `<li>
    <span><b>${esc(long(h.date))}</b>${h.no?' · No. '+esc(h.no):''}<small>${r.length} classes · ${esc(short(r[0].date))} – ${esc(short(r[r.length-1].date))}</small></span>
    <span class="a">${money(sum(r))}</span><button class="sec sm" data-hpdf="${h.id}">PDF</button><button class="sec sm" data-hopen="${h.id}">Reopen</button></li>`}).join('')}</ul>`:'<p class="empty">None yet.</p>'}
</section>
<details class="card set" id="set" ${setOpen?'open':''}><summary><h2>Invoice settings</h2></summary>
  <div class="grp"><h3>Your details</h3>${detailsFields(s)}
    <div class="row2"><label>Next invoice no. <small>(optional)</small><input id="s_inv" value="${esc(s.nextNo)}"></label>
    <div class="logo-ed"><span class="flab">Logo <small>(optional)</small></span>
      <div class="btns"><label class="sec filebtn">${LOGO?'Change':'Add'} logo<input type="file" id="s_logo" accept="image/*"></label>${LOGO?'<button type="button" class="danger sm" id="s_nologo">Remove</button>':''}</div></div></div>
    <button type="button" class="pri" id="s_save">Save details</button></div>
  <div class="grp"><h3>Fees</h3>${['yoga','pilates'].map(k=>`<div class="tiers" data-kind="${k}"><div class="flab">${KINDS[k]} classes</div>
    ${sortT(s[k]).map((t,i,a)=>`<div class="tier">${t.upTo==null?`<span class="tl">${i?esc(a[i-1].upTo+1)+' or more':'Any number'}</span>`
      :`<span>Up to</span><input type="number" min="1" data-f="upTo" data-i="${i}" value="${esc(t.upTo)}" aria-label="Up to attendees"><span>people</span>`}<span class="dol">$</span>
      <input type="number" min="0" step="0.01" data-f="fee" data-i="${i}" value="${esc(t.fee)}" aria-label="Fee">
      ${a.length>1?`<button type="button" class="x" data-rm="${i}" aria-label="Remove price break">×</button>`:''}</div>`).join('')}
    <button type="button" class="sec sm" data-addt="${k}">Add price break</button></div>`).join('')}
    <p class="hint">Workshops have no set rate – you enter the fee each time. Any fee can be changed when you log a class.</p></div>
  <div class="grp"><h3>Classes</h3><ul class="cls">${s.classes.map((c,i)=>`<li>
    <input data-ci="${i}" data-cf="name" value="${esc(c.name)}" aria-label="Class name">
    <select data-ci="${i}" data-cf="studio" aria-label="Studio">${Object.keys(STUDIOS).map(k=>`<option value="${k}"${c.studio===k?' selected':''}>${STUDIOS[k]}</option>`).join('')}</select>
    <select data-ci="${i}" data-cf="kind" aria-label="Fee type">${Object.keys(KINDS).map(k=>`<option value="${k}"${c.kind===k?' selected':''}>${KINDS[k]}</option>`).join('')}</select>
    <button type="button" class="x" data-crm="${i}" aria-label="Remove ${esc(c.name)}">×</button></li>`).join('')}</ul>
    <div class="btns"><button type="button" class="sec sm" id="c_add">Add class</button><button type="button" class="sec sm" id="c_reset">Reset to Tri Shine list</button></div></div>
  <div class="grp"><h3>Usual times</h3><textarea id="s_tm" rows="3" aria-label="Usual times, one per line">${esc(s.times.join('\n'))}</textarea>
    <p class="hint">One per line, like 17:30. They show as quick-pick buttons.</p></div>
  <div class="grp"><h3>Backup</h3><p class="hint">Keep a copy of everything, or move it to another phone.</p>
    <div class="btns"><button type="button" class="sec sm" id="b_out">Download backup</button><label class="sec sm filebtn">Restore backup<input type="file" id="b_in" accept=".json,application/json"></label></div></div>
</details>
<p class="foot">${mode==='cloud'?'Your entries are private to you and sync wherever you open this.':mode==='device'?'Saved on this phone. Download a backup now and then.':mode==='local'?'Your entries are saved on this device only.':'This view can’t save – open the app to keep entries.'}</p>
</main>`;
  bind();
}

function setKind(k){kindSel=k;$$('#kseg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===k));
  $('#feehint').textContent=tierText(k)+(k==='workshop'?'':' · you can change the fee');
  $('#fno').required=k!=='workshop';autoFee()}
function autoFee(){if(feeTouched)return;const n=$('#fno').value;
  if(kindSel==='workshop'){$('#famt').value='';return}
  $('#famt').value=n===''?'':fee(kindSel,Number(n))}
function pickClass(name){$('#fdesc').value=name;const c=findClass(name);if(c&&c.name===name)setKind(c.kind);mark()}
function mark(){$$('#tchips .chip').forEach(b=>b.classList.toggle('on',b.dataset.t===$('#ftime').value));
  $$('#cchips .chip').forEach(b=>b.classList.toggle('on',b.dataset.c===$('#fdesc').value))}
function fillForm(e){
  $('#fdate').value=e?e.date:todayISO();
  if(e){$('#ftime').value=e.time;$('#fdesc').value=e.desc;$('#fno').value=e.no??'';$('#famt').value=e.amt;feeTouched=true;setKind(e.kind||'yoga')}
  else applySuggest();
  mark();
}
function applySuggest(){const g=suggest($('#fdate').value);
  $('#ftime').value=g?g.time:'';$('#fdesc').value=g?g.desc:'';$('#fno').value='';$('#famt').value='';feeTouched=false;setKind(g?g.kind||'yoga':'yoga');mark()}

function bind(){
  fillForm(editing&&S.current.entries.find(e=>e.id===editing));
  $('#fdate').onchange=()=>{if(!editing)applySuggest()};
  $('#ftime').oninput=mark;
  $('#fdesc').oninput=()=>{const c=findClass($('#fdesc').value);if(c&&c.name.toLowerCase()===$('#fdesc').value.trim().toLowerCase())setKind(c.kind);mark()};
  $('#tchips').onclick=ev=>{const b=ev.target.closest('.chip');if(b){$('#ftime').value=b.dataset.t;mark()}};
  $('#cchips').onclick=ev=>{const b=ev.target.closest('.chip');if(b)pickClass(b.dataset.c)};
  $$('[data-fl]').forEach(b=>b.onclick=()=>{filter=b.dataset.fl;$$('[data-fl]').forEach(x=>x.setAttribute('aria-pressed',x===b));
    const s=S.settings;$('#cchips').innerHTML=s.classes.filter(c=>filter==='all'||c.studio===filter||c.studio==='any').map(c=>`<button type="button" class="chip k-${c.kind}" data-c="${esc(c.name)}">${esc(c.name)}</button>`).join('');mark()});
  $$('#kseg button').forEach(b=>b.onclick=()=>{feeTouched=false;setKind(b.dataset.k)});
  $('#fno').oninput=autoFee;$('#famt').oninput=()=>{feeTouched=true};
  $('#f').onsubmit=ev=>{ev.preventDefault();
    const no=$('#fno').value===''?null:Number($('#fno').value),amt=Number($('#famt').value);
    const e={date:$('#fdate').value,time:$('#ftime').value,desc:$('#fdesc').value.trim(),kind:kindSel,no,amt};
    if(!e.date||!e.time||!e.desc||$('#famt').value==='')return;
    const auto=fee(kindSel,no||0);e.over=kindSel!=='workshop'&&auto!=null&&auto!==amt;
    if(editing){Object.assign(S.current.entries.find(x=>x.id===editing),e);editing=null;toast('Updated')}
    else{S.current.entries.push({id:uid(),...e});toast('Added '+e.desc+' · '+money(e.amt))}
    render();save()};
  $$('.ent').forEach(b=>b.onclick=()=>{editing=b.dataset.id;render();$('.add').scrollIntoView({behavior:'smooth'})});
  if(editing){$('#cancel').onclick=()=>{editing=null;render()};
    $('#del').onclick=()=>{const i=S.current.entries.findIndex(x=>x.id===editing);const [gone]=S.current.entries.splice(i,1);editing=null;render();save();
      toast('Removed '+gone.desc,()=>{S.current.entries.push(gone);render();save()})}}
  $('#invdate').onchange=ev=>{S.current.invDate=ev.target.value;save()};
  $('#pdf').onclick=()=>makePdf(S.current.entries,S.current.invDate||todayISO(),S.settings.nextNo);
  $('#finish').onclick=finish;
  $$('[data-hpdf]').forEach(b=>b.onclick=()=>{const h=S.history.find(x=>x.id===b.dataset.hpdf);makePdf(h.entries,h.date,h.no,h.snap)});
  $$('[data-hopen]').forEach(b=>b.onclick=()=>reopen(b.dataset.hopen));
  /* settings */
  $('#set').ontoggle=ev=>{setOpen=ev.target.open};
  const s=S.settings;
  $('#s_save').onclick=()=>{readDetails(s);s.nextNo=$('#s_inv').value.trim();if(!s.name){toast('Add your name or business name');return}render();save();toast('Details saved')};
  $('#s_logo').onchange=ev=>{const f=ev.target.files[0];if(f)loadLogo(f)};
  if(LOGO)$('#s_nologo').onclick=()=>{setLogo('');saveLogo();render()};
  $$('.tiers').forEach(box=>{const k=box.dataset.kind;
    box.onchange=ev=>{const i=ev.target.dataset.i,f=ev.target.dataset.f;if(i==null)return;const t=sortT(s[k]);t[i][f]=Number(ev.target.value);s[k]=t;save();render()};
    box.onclick=ev=>{const t=sortT(s[k]);
      if(ev.target.dataset.rm!=null){t.splice(Number(ev.target.dataset.rm),1);if(!t.some(x=>x.upTo==null))t[t.length-1].upTo=null;s[k]=t;save();render()}
      else if(ev.target.dataset.addt){const last=t[t.length-1],prev=t.length>1?t[t.length-2].upTo:0;
        t.splice(t.length-1,0,{upTo:(prev||0)+5,fee:last.fee});s[k]=t;save();render()}}});
  $('.cls').onchange=ev=>{const i=ev.target.dataset.ci;if(i==null)return;s.classes[i][ev.target.dataset.cf]=ev.target.value.trim?ev.target.value.trim():ev.target.value;save();render()};
  $('.cls').onclick=ev=>{if(ev.target.dataset.crm!=null){const [g]=s.classes.splice(Number(ev.target.dataset.crm),1);save();render();
    toast('Removed '+g.name,()=>{s.classes.push(g);save();render()})}};
  $('#c_add').onclick=()=>{s.classes.push({name:'New class',studio:'mat',kind:'yoga'});save();render();const ins=$$('.cls input');ins[ins.length-1].select()};
  $('#c_reset').onclick=async()=>{if(await ask('Reset the class list?','Your class list goes back to the classes on the Tri Shine website. Classes you’ve already logged aren’t changed.','Reset')){s.classes=clone(SITE_CLASSES);save();render()}};
  $('#s_tm').onchange=ev=>{s.times=ev.target.value.split('\n').map(x=>x.trim()).filter(x=>/^\d{1,2}:\d{2}$/.test(x)).map(x=>x.padStart(5,'0')).sort();save();render()};
  $('#b_out').onclick=()=>saveFile('Class invoices backup '+todayISO()+'.json',new Blob([JSON.stringify({app:'class-invoices',state:S,logo:LOGO})],{type:'application/json'}),'Backup saved');
  $('#b_in').onchange=async ev=>{const f=ev.target.files[0];if(!f)return;
    try{const j=JSON.parse(await f.text());if(!j.state||!j.state.settings)throw 0;
      if(!await ask('Restore this backup?','It replaces everything in the app now with what’s in the backup.','Restore'))return;
      S=norm(j.state);setLogo(typeof j.logo==='string'&&j.logo.startsWith('data:image/')?j.logo:'');saveLogo();render();save();toast('Backup restored')}
    catch(e){toast('That file isn’t a backup from this app')}};
}

function loadLogo(file){
  const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{
    const sc=Math.min(1,600/im.width,340/im.height),c=document.createElement('canvas');c.width=Math.round(im.width*sc);c.height=Math.round(im.height*sc);
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);
    setLogo(c.toDataURL('image/jpeg',0.85));saveLogo();render();toast('Logo added')};im.onerror=()=>toast('Couldn’t read that image');im.src=fr.result};
  fr.readAsDataURL(file);
}

async function finish(){
  const cur=S.current.entries,date=S.current.invDate||todayISO();
  if(!await ask('Finish this invoice?',`${cur.length} classes, ${money(sum(cur))}, dated ${long(date)}. It moves to Past invoices (you can still download or reopen it) and a fresh invoice starts.`,'Finish invoice'))return;
  const s=S.settings;
  S.history.push({id:uid(),date,no:s.nextNo,entries:cur,snap:clone({name:s.name,abn:s.abn,email:s.email,phone:s.phone,bank:s.bank,billTo:s.billTo})});
  if(/^\d+$/.test(s.nextNo))s.nextNo=String(Number(s.nextNo)+1);
  S.current={entries:[]};editing=null;render();save();toast('Invoice finished – new one started');
}
async function reopen(id){
  const h=S.history.find(x=>x.id===id);
  if(!await ask('Reopen this invoice?',`Its ${h.entries.length} classes move back into the current invoice so you can fix them.`+(S.current.entries.length?' They’ll be merged with the classes already logged.':''),'Reopen'))return;
  S.current.entries=[...S.current.entries,...h.entries];S.current.invDate=h.date;S.history=S.history.filter(x=>x!==h);render();save();
}

async function saveFile(name,blob,okMsg){
  if(CAP){try{const b64=await new Promise((ok,no)=>{const fr=new FileReader();fr.onload=()=>ok(String(fr.result).split(',')[1]);fr.onerror=no;fr.readAsDataURL(blob)});
      const w=await CAP.Filesystem.writeFile({path:name,data:b64,directory:'CACHE'});
      await CAP.Share.share({title:name,dialogTitle:'Send or save '+(name.endsWith('.pdf')?'invoice':'backup'),files:[w.uri]})}
    catch(e){if(!/cancel/i.test(String(e&&e.message||e)))toast('Couldn’t share the file')}return}
  const dl=window.claude?await use('downloads'):null;
  if(dl){try{await dl.save({filename:name,data:blob});toast(okMsg)}catch(e){if(e&&e.code!=='declined')toast(e.code==='host_unavailable'?'Can’t save files in this app – open it in a browser':'Couldn’t save the file')}return}
  if(window.claude){toast('Saving files isn’t available here – open the app in a browser');return}
  const type=name.endsWith('.pdf')?'application/pdf':'application/json';
  try{const file=new File([blob],name,{type});
    if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[file]})){
      try{await navigator.share({files:[file],title:name})}catch(e){if(e&&e.name!=='AbortError')toast('Couldn’t share the file')}return}}catch(e){}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast(okMsg);
}

async function makePdf(entries,dateISO,no,snap){
  if(!window.jspdf){toast('PDF maker still loading – try again in a moment');return}
  const s=Object.assign({},S.settings,snap||{}),bank=Object.assign({},DEF.bank,s.bank||{}),rows=sortE(entries),total=sum(rows);
  const doc=new window.jspdf.jsPDF({unit:'pt',format:'a4'});
  const R=547,L=47,TOP=220,BOT=712,span=BOT-TOP;let rowH=31.5,chunk=rows.length;
  if(rows.length*rowH>span+10)rowH=Math.max(18,span/rows.length);
  if(rows.length*rowH>span+10)chunk=Math.floor(span/18)+1;
  const pages=[];for(let i=0;i<rows.length;i+=chunk)pages.push(rows.slice(i,i+chunk));
  const line=(y,w=0.6)=>{doc.setLineWidth(w);doc.setDrawColor(0);doc.line(L-2,y,R+5,y)};
  const pay=['Payment details',bank.bank&&'Bank: '+bank.bank,bank.accName&&'Name: '+bank.accName,bank.bsb&&'BSB: '+bank.bsb,bank.accNo&&'Account No: '+bank.accNo,...(s.payment||[])].filter(Boolean);
  pages.forEach((pg,pi)=>{
    if(pi)doc.addPage();
    doc.setFont('helvetica','normal');doc.setTextColor(0);
    if(LOGO){const sc=Math.min(185/LOGO_WH[0],88/LOGO_WH[1]),w=LOGO_WH[0]*sc,h=LOGO_WH[1]*sc;doc.addImage(LOGO,'JPEG',297.6-w/2,94-h-2,w,h)}
    else if(s.name){doc.setFont('helvetica','bold');doc.setFontSize(20);doc.text(s.name,297.6,70,{align:'center',maxWidth:420});doc.setFont('helvetica','normal')}
    doc.setFontSize(10);doc.setCharSpace(3.2);doc.text('INVOICE',L-2,100);doc.setCharSpace(0);
    if(s.abn)doc.text('ABN '+s.abn,R+5,100,{align:'right'});line(106);
    doc.setFontSize(8.5);(s.billTo||[]).slice(0,4).forEach((t,i)=>doc.text(t,L-2,124+i*16));
    doc.setFontSize(9);doc.text('DATE:',423,121);doc.text('NO.:',435,140);doc.text(long(dateISO),469,124);if(no)doc.text(String(no),469,140);
    line(184,0.8);[['DATE',L],['TIME',122],['DESCRIPTION',187],['NO.',383]].forEach(([t,x])=>doc.text(t,x,195));doc.text('SUBTOTAL',538,195,{align:'right'});
    doc.setFontSize(rowH<24?10.5:12.5);
    pg.forEach((e,i)=>{const y=TOP+i*rowH;doc.text(short(e.date),L,y);doc.text(e.time,122,y);doc.text(String(e.desc).slice(0,34),189,y);
      if(e.no!=null&&e.no!=='')doc.text(String(e.no),384,y);doc.text(money(e.amt),R,y,{align:'right'})});
    if(pi<pages.length-1){doc.setFontSize(9);doc.text('Continued on next page',R,BOT+14,{align:'right'});return}
    doc.setFontSize(9);doc.text('Total (GST free)',385,725);doc.text(money(total),R,722,{align:'right'});line(733,0.8);
    doc.setFontSize(13);doc.text('Thank you',L,762);doc.setFontSize(10);
    if(s.email){doc.text(s.email,72,786);doc.setLineWidth(0.6);doc.rect(L+1,779,10,7);doc.line(L+1,779,L+6,783.5);doc.line(L+11,779,L+6,783.5)}
    if(s.phone){doc.text(s.phone,72,801);doc.roundedRect(L+3,793,6,10,1.5,1.5)}
    doc.setFontSize(8);pay.forEach((t,i)=>doc.text(t,395,758+i*12));
  });
  const name=((s.name||'Class')+' invoice '+long(dateISO)).replace(/[\\/:*?"<>|]+/g,' ')+'.pdf';
  saveFile(name,doc.output('blob'),'Invoice saved');
}

$('#root').innerHTML='<p class="loading">Loading your invoices…</p>';
(async()=>{try{await initStore()}catch(e){
  if(e&&e.code==='timeout'){$('#root').innerHTML='<p class="loading">Can’t reach your saved invoices right now. Check your connection, then close and reopen the app.</p>';return}
  try{const r=localStorage.getItem(KEY);S=r?norm(JSON.parse(r)):null;mode='local'}catch(x){mode='memory'}}
  statusMsg=mode==='cloud'?'':mode==='device'?'Saved on this phone':mode==='local'?'Saved on this device':'';render()})();
}

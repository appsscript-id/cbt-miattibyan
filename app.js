const state={token:null,profile:null,adminData:null,exam:null,questionIndex:0,timer:null,remaining:0,saveQueue:Promise.resolve(),list:{},edit:{},importPrev:null,importRes:null,hasilFilter:{jadwalId:'',kelasId:''}};
const $=id=>document.getElementById(id);

/* ---------- Simpan sesi login agar refresh / tarik layar ke bawah tidak keluar ke menu login ---------- */
const SK='cbt_sess',SK_PAGE='cbt_page',SK_EXAM='cbt_exam',sessMs=p=>((p&&p.role==='SISWA')?3:6)*3600*1000-60000;   // siswa 3 jam, admin 6 jam
function saveSess(){try{localStorage.setItem(SK,JSON.stringify({token:state.token,profile:state.profile,at:Date.now()}))}catch(e){}}
function clearSess(){state.setData=null;state._setJalan=null;try{localStorage.removeItem(SK);localStorage.removeItem(SK_PAGE);localStorage.removeItem(SK_EXAM);localStorage.removeItem('cbt_setcache')}catch(e){}}
function saveExamInfo(id,tok){try{localStorage.setItem(SK_EXAM,JSON.stringify({jadwalId:id,token:tok,qi:0}))}catch(e){}}
function saveExamQi(i){try{const o=JSON.parse(localStorage.getItem(SK_EXAM)||'null');if(o&&o.jadwalId){o.qi=i;localStorage.setItem(SK_EXAM,JSON.stringify(o))}}catch(e){}}
function clearExamInfo(){try{localStorage.removeItem(SK_EXAM)}catch(e){}}

/* ---------- Kamera ujian ----------
   aktif : kamera dinyalakan saat siswa masuk ujian (tampil pratinjau kecil di pojok layar)
   wajib : true  = ujian tidak bisa dimulai / dilanjutkan bila kamera tidak aktif
           false = jika kamera gagal, ujian tetap berjalan
   foto  : true  = foto kecil diambil tiap +-intervalDetik detik dan disimpan di Google Drive (butuh Kamera.gs di server) */
const KAMERA={aktif:true,wajib:true,tanpaKameraBoleh:true,foto:true,intervalDetik:120};   // tanpaKameraBoleh: perangkat TANPA kamera (NotFoundError) tetap boleh ujian; izin ditolak/kamera dipakai aplikasi lain tetap diblokir   // foto: kirim foto berkala ke server (dilihat admin)
const cam={stream:null,err:null,absent:false};
/** Terapkan MODE_KAMERA dari pengaturan admin: WAJIB | TANPA_KAMERA_BOLEH | TIDAK_WAJIB */
function applyKameraMode(m){
  m=String(m||'').toUpperCase();
  if(m!=='WAJIB'&&m!=='TIDAK_WAJIB')m='TANPA_KAMERA_BOLEH';
  KAMERA.wajib=m!=='TIDAK_WAJIB';KAMERA.tanpaKameraBoleh=m!=='WAJIB';
}
async function refreshKameraMode(){
  try{const r=await call('apiPublicSettings');if(r&&r.modeKamera){applyKameraMode(r.modeKamera);try{localStorage.setItem('cbt_modekamera',r.modeKamera)}catch(e){}return}}catch(e){}
  try{const c=localStorage.getItem('cbt_modekamera');if(c)applyKameraMode(c)}catch(e){}
}
const camLive=()=>!!(cam.stream&&cam.stream.getVideoTracks().some(t=>t.readyState==='live'));
async function camStart(){
  if(!KAMERA.aktif)return true;
  if(camLive())return true;
  cam.err=null;
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){cam.err={name:'NoApi'};return false}
  try{
    const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
    cam.stream=st;
    const v=$('camVideo');v.srcObject=st;try{const pr=v.play();if(pr&&pr.catch)pr.catch(()=>{})}catch(e){}
    st.getVideoTracks().forEach(t=>{t.onended=camLost});
    $('camBox').classList.remove('hidden');dockCam();
    return true;
  }catch(e){cam.err=e;return false}
}
function camStop(){
  fotoStop();
  if(cam.stream){cam.stream.getTracks().forEach(t=>{t.onended=null;try{t.stop()}catch(e){}})}
  cam.stream=null;const v=$('camVideo');if(v)v.srcObject=null;
  const b=$('camBox');if(b)b.classList.add('hidden');
}
function camMsg(){
  const n=(cam.err&&cam.err.name)||'';
  if(n==='NotAllowedError'||n==='SecurityError')return 'Izin kamera ditolak. Izinkan akses kamera pada browser (ikon gembok di samping alamat), lalu coba lagi.';
  if(n==='NotFoundError'||n==='OverconstrainedError')return 'Kamera tidak ditemukan di perangkat ini.';
  if(n==='NotReadableError')return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.';
  return 'Kamera tidak dapat diaktifkan di perangkat ini.';
}
const fotoSt={timer:null};
function fotoCapture(){
  const v=$('camVideo');if(!v||!v.videoWidth||document.hidden)return null;
  const w=240,h=Math.round(w*v.videoHeight/v.videoWidth);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  try{c.getContext('2d').drawImage(v,0,0,w,h);return c.toDataURL('image/jpeg',0.55)}catch(e){return null}
}
async function fotoKirim(sesi){
  const ex=state.exam;
  if(!KAMERA.foto||!ex||ex.sessionId!==sesi||guard.submitting||!camLive())return;
  const d=fotoCapture();if(!d)return;
  try{await call('apiSaveFoto',state.token,ex.sessionId,ex.accessToken,d)}catch(e){}   // gagal kirim foto tidak mengganggu ujian
}
function fotoMulai(){
  fotoStop();
  if(!KAMERA.aktif||!KAMERA.foto||!state.exam)return;
  const sesi=state.exam.sessionId;
  const loop=()=>{
    const jeda=KAMERA.intervalDetik*1000*(0.7+Math.random()*0.6);   // waktu acak agar tidak bisa ditebak
    fotoSt.timer=setTimeout(async()=>{if(!state.exam||state.exam.sessionId!==sesi)return;await fotoKirim(sesi);if(state.exam&&state.exam.sessionId===sesi)loop()},jeda);
  };
  fotoSt.timer=setTimeout(async()=>{await fotoKirim(sesi);if(state.exam&&state.exam.sessionId===sesi)loop()},4000+Math.random()*3000);   // foto pertama beberapa detik setelah mulai
}
function fotoStop(){clearTimeout(fotoSt.timer);fotoSt.timer=null}
/** Dipanggil sebelum ujian dimulai. false = batalkan masuk ujian. */
async function camPrepare(){
  cam.absent=false;
  if(!KAMERA.aktif)return true;
  const ok=await camStart();
  if(ok)return true;
  const n=(cam.err&&cam.err.name)||'';
  if(KAMERA.tanpaKameraBoleh&&(n==='NotFoundError'||n==='DevicesNotFoundError')){cam.absent=true;toast('Perangkat ini tidak memiliki kamera. Ujian tetap dilanjutkan tanpa pemantauan kamera.');return true}
  if(KAMERA.wajib){toast(camMsg());return false}
  toast('Kamera tidak aktif, ujian tetap dilanjutkan.');return true;
}
function camLost(){
  if(!KAMERA.aktif||!KAMERA.wajib||cam.absent||!state.exam||guard.submitting||$('examView').classList.contains('hidden'))return;
  guard.camNeed=true;
  showGuard('Kamera terputus','Aktifkan kembali kamera untuk melanjutkan ujian. Waktu ujian tetap berjalan.','Aktifkan kamera');
}
function show(id){['loginView','adminView','studentView','examView'].forEach(x=>$(x).classList.add('hidden'));$(id).classList.remove('hidden')}
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3500)}
const API_URL='https://script.google.com/macros/s/AKfycbwc79e30TT28ngUuIyLBgqoee0s3LCqdu9hP5wD4bY2RQlL96p3IMkmovgYKXBF4w0d/exec';
/* Fungsi yang boleh dipanggil tanpa token login. Selain ini, panggilan tanpa token dibatalkan di browser
   (tidak dikirim ke server) agar tidak muncul error "Sesi login tidak ditemukan" di log Apps Script. */
const TANPA_TOKEN=['apiLogin','apiPublicSettings'];
function guardToken(fn,args){
  if(TANPA_TOKEN.indexOf(fn)>=0)return;
  if(!args[0]){const e=new Error('Sesi berakhir. Silakan login kembali.');e.noToken=true;throw e}
}
async function call(fn,...args){
  guardToken(fn,args);
  let res;
  try{res=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({fn,args}),redirect:'follow'})}
  catch(e){throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet.')}
  let out;try{out=await res.json()}catch(e){throw new Error('Respon server tidak valid. Pastikan web app sudah di-deploy dengan akses Anyone.')}
  if(!out.ok)throw new Error(out.error||'Terjadi kesalahan pada server.');
  return out.data;
}
/* Seperti call(), tetapi koneksi diputus bila server tidak menjawab dalam ms milidetik (untuk data dashboard). */
async function callTO(ms,fn,...args){
  guardToken(fn,args);
  const ac=typeof AbortController!=='undefined'?new AbortController():null,tm=setTimeout(()=>{if(ac)ac.abort()},ms);
  const lambat=()=>new Error('Server terlalu lama merespons ('+Math.round(ms/1000)+' dtk).');
  let res;
  try{res=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({fn,args}),redirect:'follow',signal:ac?ac.signal:undefined})}
  catch(e){clearTimeout(tm);throw (e&&e.name==='AbortError')?lambat():new Error('Tidak dapat terhubung ke server. Periksa koneksi internet.')}
  let out;
  try{out=await res.json()}
  catch(e){clearTimeout(tm);throw (e&&e.name==='AbortError')?lambat():new Error('Respon server tidak valid. Pastikan web app sudah di-deploy dengan akses Anyone.')}
  clearTimeout(tm);
  if(!out.ok)throw new Error(out.error||'Terjadi kesalahan pada server.');
  return out.data;
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function dateText(v){if(!v)return '-';const d=new Date(v);if(isNaN(d))return String(v);const p=n=>String(n).padStart(2,'0');return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear()+' '+p(d.getHours())+':'+p(d.getMinutes())}
/* ---------- Input tanggal: selalu dd/mm/yyyy, tidak mengikuti pengaturan bahasa komputer ----------
   Input date / datetime-local diganti kolom teks bermasker; input aslinya disembunyikan dan tetap
   menyimpan nilai ISO (yyyy-mm-dd / yyyy-mm-ddThh:mm) sehingga kode lain tidak berubah. */
function tglParse(txt,waktu){
  const m=String(txt).match(waktu?/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/:/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if(!m)return null;
  const d=+m[1],mo=+m[2],y=+m[3],h=waktu?+m[4]:0,mi=waktu?+m[5]:0,t=new Date(y,mo-1,d,h,mi);
  if(y<1900||t.getFullYear()!==y||t.getMonth()!==mo-1||t.getDate()!==d||h>23||mi>59)return null;
  const p=n=>String(n).padStart(2,'0');
  return y+'-'+p(mo)+'-'+p(d)+(waktu?'T'+p(h)+':'+p(mi):'');
}
function tglTampil(iso,waktu){
  const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  return m?m[3]+'/'+m[2]+'/'+m[1]+(waktu&&m[4]?' '+m[4]+':'+m[5]:''):'';
}
function tglMask(v,waktu){
  const g=String(v).replace(/\D/g,'').slice(0,waktu?12:8);
  let o=g.slice(0,2);
  if(g.length>2)o+='/'+g.slice(2,4);
  if(g.length>4)o+='/'+g.slice(4,8);
  if(g.length>8)o+=' '+g.slice(8,10);
  if(g.length>10)o+=':'+g.slice(10,12);
  return o;
}
function tglPasang(inp){
  const waktu=inp.type==='datetime-local',tipe=inp.type,fmt=waktu?'dd/mm/yyyy jj:mm':'dd/mm/yyyy';
  const wrap=document.createElement('div');wrap.className='dtx';
  const tx=document.createElement('input');
  tx.type='text';tx.inputMode='numeric';tx.autocomplete='off';tx.placeholder=fmt;tx.maxLength=waktu?16:10;tx.required=inp.required;
  tx.defaultValue=tx.value=tglTampil(inp.value,waktu);
  const nat=document.createElement('input');
  nat.type=tipe;nat.tabIndex=-1;nat.className='dtx-nat';nat.setAttribute('aria-hidden','true');nat.value=inp.value;
  const bt=document.createElement('button');
  bt.type='button';bt.className='dtx-btn';bt.title='Pilih dari kalender';bt.textContent='📅';
  if(!('showPicker' in HTMLInputElement.prototype))bt.hidden=true;
  bt.onclick=()=>{try{nat.value=inp.value||'';nat.showPicker()}catch(e){}};
  tx.addEventListener('input',()=>{
    tx.value=tglMask(tx.value,waktu);
    const iso=tglParse(tx.value,waktu);
    inp.value=iso||'';
    tx.setCustomValidity(tx.value&&!iso?'Format tanggal: '+fmt:'');
  });
  nat.addEventListener('change',()=>{inp.value=nat.value;tx.value=tglTampil(nat.value,waktu);tx.setCustomValidity('')});
  inp.required=false;
  inp.type='hidden';
  inp.parentNode.insertBefore(wrap,inp);
  wrap.append(tx,bt,nat,inp);
}
function tglScan(){document.querySelectorAll('input[type=date],input[type=datetime-local]').forEach(i=>{if(!i.closest('.dtx'))tglPasang(i)})}
(function(){let w=0;new MutationObserver(()=>{if(w)return;w=1;requestAnimationFrame(()=>{w=0;tglScan()})}).observe(document.body,{childList:true,subtree:true});tglScan()})();
function toLocalInput(v){const d=new Date(v);if(isNaN(d))return '';const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`}
function opt(value,label,selected){return `<option value="${esc(value)}"${selected?' selected':''}>${esc(label)}</option>`}
function randomToken(){const c='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let t='';const a=new Uint32Array(6);crypto.getRandomValues(a);a.forEach(x=>t+=c[x%c.length]);return t}
/* Status jadwal otomatis dari tanggal: tidak mengubah data di sheet. NONAKTIF manual tetap diutamakan. */
function pillJadwal(j){
  const now=Date.now(),mu=new Date(j.TanggalMulai).getTime(),se=new Date(j.TanggalSelesai).getTime();
  if(se<now)return '<span class="pill" style="background:#eef1f6;color:#66728a">SELESAI</span>';
  if(String(j.Status)==='NONAKTIF')return pillStatus('NONAKTIF');
  if(mu>now)return '<span class="pill warn">TERJADWAL</span>';
  return '<span class="pill">BERLANGSUNG</span>';
}
function pillStatus(s){return `<span class="pill ${String(s)==='NONAKTIF'?'off':''}">${esc(s||'-')}</span>`}
/* ---------- Rumus (KaTeX), gambar, modal ---------- */
const MATH_OPT={delimiters:[{left:'$$',right:'$$',display:true},{left:'\\[',right:'\\]',display:true},{left:'\\(',right:'\\)',display:false},{left:'$',right:'$',display:false}],throwOnError:false,macros:{'\\frac':'\\dfrac'},ignoredTags:['script','noscript','style','textarea','pre','code','option','select','input']};
function math(el,tries=0){if(!el)return;if(window.renderMathInElement){try{renderMathInElement(el,MATH_OPT)}catch(e){}}else if(tries<10)setTimeout(()=>math(el,tries+1),400)}
function driveUrl(u){u=String(u||'').trim();const m=u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/);return m?'https://lh3.googleusercontent.com/d/'+m[1]:u}
function img(url,cls){return String(url||'').trim()?`<img class="${cls||'q-img'}" src="${esc(driveUrl(url))}" alt="" loading="lazy">`:''}
function pj(s,d){try{const v=JSON.parse(s||'');return v==null?d:v}catch(e){return d}}
function debounce(fn,ms){let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms)}}
function openModal(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;$('modal').classList.remove('hidden');document.body.classList.add('no-scroll');$('modalBody').scrollTop=0;math($('modalBody'))}
function closeModal(){if(state.confirmRes){const f=state.confirmRes;state.confirmRes=null;f(false);return}$('modal').classList.add('hidden');state.importRes=null;$('modal').classList.remove('modal-token','modal-dlg','modal-qdlg','modal-narrow');document.body.classList.remove('no-scroll');$('modalBody').innerHTML='';state.modalData=null}
$('modalClose').onclick=closeModal;$('modal').addEventListener('click',e=>{if(e.target.id==='modal'&&!$('modal').classList.contains('modal-qdlg'))closeModal()});   // dialog soal/import: klik latar tidak menutup (cegah isian hilang)
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('modal').classList.contains('hidden'))closeModal()});


/* ---------- Unduh / baca file tabel ---------- */
function downloadTable(name,rows){
  if(window.XLSX){
    const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet(rows);
    ws['!cols']=rows[0].map((_,i)=>({wch:Math.min(40,Math.max(...rows.map(r=>String(r[i]??'').length))+2)}));
    XLSX.utils.book_append_sheet(wb,ws,'Data');XLSX.writeFile(wb,name+'.xlsx');return;
  }
  const csv=rows.map(r=>r.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));a.download=name+'.csv';document.body.appendChild(a);a.click();a.remove();
}
function parseCSV(text){
  text=text.replace(/^\uFEFF/,'');
  const first=text.split(/\r?\n/)[0]||'';
  const cnt={',':first.split(',').length,';':first.split(';').length,'\t':first.split('\t').length};
  const delim=Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a])[0];
  const rows=[];let row=[],cell='',q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else q=false}else cell+=c}
    else if(c==='"')q=true;
    else if(c===delim){row.push(cell);cell=''}
    else if(c==='\n'){row.push(cell);rows.push(row);row=[];cell=''}
    else if(c!=='\r')cell+=c;
  }
  if(cell!==''||row.length){row.push(cell);rows.push(row)}
  return rows;
}
async function readFileRows(file){
  if(/\.csv$/i.test(file.name))return parseCSV(await file.text());
  if(!window.XLSX)throw new Error('Pustaka Excel belum termuat. Simpan file sebagai CSV atau muat ulang halaman.');
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''});
}

/* ---------- Identitas sekolah (menu Pengaturan) ---------- */
state.sekolah={namaSekolah:'',logo:'',tahunAjaran:'',npsn:'',alamat:''};
function applyBranding(){
  const S=state.sekolah,nama=S.namaSekolah||'';
  document.querySelectorAll('[data-brand-logo]').forEach(el=>{el.innerHTML=S.logo?`<img src="${esc(driveUrl(S.logo))}" alt="Logo">`:'CBT';el.classList.toggle('has-logo',!!S.logo)});
  document.querySelectorAll('[data-school-name]').forEach(el=>el.textContent=nama||(el.closest('.sidebar')?'Panel Sekolah':''));
  document.querySelectorAll('[data-school-name-eyebrow]').forEach(el=>el.textContent=nama?nama.toUpperCase():'COMPUTER BASED TEST');
  document.querySelectorAll('[data-school-name-exam]').forEach(el=>el.textContent=nama||'CBT TKA SD');
  document.querySelectorAll('[data-school-meta]').forEach(el=>el.textContent=[S.tahunAjaran?'Tahun ajaran '+S.tahunAjaran:'',S.npsn?'NPSN '+S.npsn:''].filter(Boolean).join(' · '));
  document.title=nama?'CBT TKA SD · '+nama:'CBT TKA SD';
}
async function loadBranding(){
  try{const c=JSON.parse(localStorage.getItem('cbt_sekolah')||'null');if(c){state.sekolah=c;applyBranding()}}catch(e){}
  try{const r=await call('apiPublicSettings');if(r){state.sekolah=r;applyBranding();try{localStorage.setItem('cbt_sekolah',JSON.stringify(r))}catch(e){}}}catch(e){}
}
loadBranding();

/* ---------- Konfirmasi dalam halaman (tidak memakai confirm() agar layar penuh tidak keluar) ---------- */
const DLG_ICO={ask:'<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8M12 16.6h.01"/>',warn:'<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.3h.01"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'};
function dlgHtml(kind,title,html,actions){return `<div class="dlg ${kind==='warn'?'is-danger':''}"><div class="dlg-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${DLG_ICO[kind]||DLG_ICO.ask}</svg></div><h3 class="dlg-title">${esc(title)}</h3><div class="dlg-body">${html}</div><div class="dlg-actions">${actions}</div></div>`}
function confirmBox(title,html,okText='Ya, lanjutkan',danger){
  return new Promise(res=>{
    openModal(title,dlgHtml(danger?'warn':'ask',title,html,`<button type="button" class="btn light" data-cf="0">Batal</button><button type="button" class="btn ${danger?'danger-solid':'primary'}" data-cf="1">${esc(okText)}</button>`));$('modal').classList.add('modal-dlg');
    state.confirmRes=v=>{state.confirmRes=null;closeModal();res(v)};
  });
}

/* ---------- Tema tampilan (disimpan per perangkat/browser) ---------- */
const THEMES=[['biru','Biru Klasik','Tampilan awal: sidebar gelap dengan aksen biru.','t-blue'],['violet','Violet Modern','Sidebar putih, aksen ungu, dan kartu statistik berwarna.','t-violet']];
function getTheme(){let t='';try{t=localStorage.getItem('cbt_tema')||''}catch(e){}return THEMES.some(x=>x[0]===t)?t:'biru'}
function applyTheme(t){const h=document.documentElement;if(t&&t!=='biru')h.setAttribute('data-theme',t);else h.removeAttribute('data-theme');try{const m=document.querySelector('meta[name=theme-color]');if(m)m.content=t==='violet'?'#6d28d9':'#2457d6'}catch(e){}}
function setTheme(t){try{localStorage.setItem('cbt_tema',t)}catch(e){}applyTheme(t)}
applyTheme(getTheme());

/* ---------- Dialog dalam halaman: pengganti alert() & prompt() bawaan browser ---------- */
function alertBox(title,html,okText='OK'){
  return new Promise(res=>{
    openModal(title,dlgHtml('info',title,html,`<button type="button" class="btn primary" data-cf="1">${esc(okText)}</button>`));$('modal').classList.add('modal-dlg');
    state.confirmRes=()=>{state.confirmRes=null;closeModal();res()};
  });
}
function promptBox(title,html,placeholder='',okText='OK'){
  return new Promise(res=>{
    openModal(title,`<form id="pbForm">${dlgHtml('ask',title,`<div>${html}</div><input id="pbInput" class="dlg-input" type="text" autocomplete="off" placeholder="${esc(placeholder)}">`,`<button type="button" class="btn light" data-cf="0">Batal</button><button type="submit" class="btn primary">${esc(okText)}</button>`)}</form>`);$('modal').classList.add('modal-dlg');
    state.confirmRes=()=>{state.confirmRes=null;closeModal();res(null)};
    const f=$('pbForm'),i=$('pbInput');
    f.addEventListener('submit',e=>{e.preventDefault();const v=i.value;state.confirmRes=null;closeModal();res(v)});
    setTimeout(()=>{try{i.focus()}catch(e){}},50);
  });
}

/* Pengaman: dialog bawaan browser apa pun dialihkan ke toast */
window.alert=m=>{try{toast(String(m))}catch(e){}};
/* ---------- Login / logout ---------- */
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();try{const r=await call('apiLogin',$('username').value,$('password').value,$('loginRole').value);state.token=r.token;state.profile=r.profile;saveSess();if(r.profile.role==='SISWA'){await loadStudent(r);}else{ applyRoleUI();$('adminName').textContent=r.profile.nama;$('adminAvatar').textContent=(r.profile.nama||'A').charAt(0).toUpperCase();show('adminView');await adminPage('dashboard');}}catch(err){toast(err.message)}});
$('adminLogout').onclick=logout;$('studentLogout').onclick=logout;
$('studentPw').onclick=()=>openModal('Ganti password',`<form id="spwForm" class="form-grid one-col"><div><label>Password lama</label><input type="password" name="lama" required autocomplete="current-password"></div><div><label>Password baru (min. 6 karakter)</label><input type="password" name="baru" required minlength="6" autocomplete="new-password"></div><div><label>Ulangi password baru</label><input type="password" name="baru2" required minlength="6" autocomplete="new-password"></div><div class="form-actions"><button class="btn primary">Simpan password</button></div></form>`);
async function logout(){try{await call('apiLogout',state.token)}catch(e){}clearSess();camStop();hbStop();state.token=null;state.profile=null;state.exam=null;state.dash=null;state.hasil=null;state.hasilCache={};state._guruPre=null;state.adminData=null;state.list={};SEL.soal.clear();state.edit={};state.importPrev=null;state.importRes=null;state.hasilFilter={jadwalId:'',kelasId:''};state.qImportPrev=null;state.qImportRes=null;state.pkg=null;state.kartu=null;state.lastActive=null;state.jrCache={};state.jrBusy={};state.jrErr={};state.jrStart={};state.navTicket=(state.navTicket||0)+1;state.dashBusy=0;closeModal();clearInterval(state.timer);clearInterval(state.dashTimer);guardStop();show('loginView');$('loginForm').reset()}
$('adminNav').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b)adminPage(b.dataset.page)});
/* ---------- Navigasi HP: menu bawah + panel semua menu ---------- */
function sheetMenu(open){const m=$('menuSheet');if(!m)return;m.classList.toggle('open',open);document.body.classList.toggle('no-scroll',open);if(open){$('sheetName').textContent=$('adminName').textContent;$('sheetAvatar').textContent=$('adminAvatar').textContent}}
$('bottomNav').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b)adminPage(b.dataset.page);else if(e.target.closest('#moreBtn'))sheetMenu(!$('menuSheet').classList.contains('open'))});
$('menuSheet').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b){adminPage(b.dataset.page);return}if(e.target.closest('[data-close]'))sheetMenu(false)});
$('sheetLogout').onclick=()=>{sheetMenu(false);$('adminLogout').click()};
document.addEventListener('keydown',e=>{if(e.key==='Escape')sheetMenu(false)});

/* ---------- Navigasi admin ---------- */
/* Ambil data admin yang belum ada. Permintaan yang sedang berjalan dipakai ulang, tidak dikirim dua kali.
   Hasil ditaruh di objek data saat permintaan dibuat, jadi balasan lama tidak menimpa data yang sudah dimuat ulang. */
const AMBIL_JALAN=new WeakMap();
function ambilAdmin(keys){
  const ad=state.adminData=state.adminData||{};
  let J=AMBIL_JALAN.get(ad);if(!J)AMBIL_JALAN.set(ad,J={});
  const need=keys.filter(k=>!(k in ad)),baru=need.filter(k=>!J[k]);
  if(baru.length){
    const p=call('apiGetAdminData',state.token,baru)
      .then(r=>{if(!r)throw new Error('Data dari server kosong. Deploy ulang web app dengan versi baru.');Object.assign(ad,r);if(r.me&&isGuru()){state.profile.mapel=r.me.mapel||[];saveSess();applyRoleUI()}})
      .finally(()=>baru.forEach(k=>delete J[k]));
    baru.forEach(k=>J[k]=p);
  }
  return Promise.all(need.map(k=>J[k]));
}
async function adminPage(page,force){
  if(isGuru()&&GURU_PAGES.indexOf(page)<0)page='dashboard';
  try{localStorage.setItem(SK_PAGE,page)}catch(e){}
  document.querySelectorAll('#adminView [data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$('moreBtn').classList.toggle('active',!['dashboard','students','schedules','results'].includes(page));sheetMenu(false);window.scrollTo(0,0);
  const names={dashboard:'Dashboard',students:'Data Siswa',classes:'Data Kelas',questions:'Bank Soal',stimulus:'Teks Bacaan',packages:'Paket Ujian',schedules:'Jadwal Ujian',results:'Hasil Ujian',cards:'Kartu Peserta',settings:'Pengaturan',account:isGuru()?'Akun Saya':'Akun Admin',teachers:'Data Guru'};
  $('pageTitle').textContent=names[page]||'Dashboard';
  try{
    const PD={dashboard:['siswa','kelas','jadwal','paket'],students:['siswa','kelas'],classes:['kelas','siswa'],questions:['soal','opsi','stimulus'],stimulus:['stimulus','soal'],packages:['paket','soal','stimulus','jadwal'],schedules:['paket','jadwal'],results:['jadwal','kelas','siswa','paket'],cards:['kelas','siswa'],teachers:['soal','paket','stimulus']};
    const tk=state.navTicket=(state.navTicket||0)+1;clearInterval(state.dashTimer);
    /* setelah simpan/hapus, hanya data yang berubah yang diambil ulang */
    const UBAH={students:['siswa'],classes:['kelas'],questions:['soal','opsi','stimulus'],stimulus:['stimulus'],packages:['paket'],schedules:['jadwal']};
    if(!state.adminData)state.adminData={};
    else if(force){
      const sisa={...state.adminData};
      (UBAH[page]||Object.keys(sisa)).forEach(k=>delete sisa[k]);
      state.adminData=sisa;
    }
    if(page==='dashboard'&&!state.dash&&!state._silent)$('adminContent').innerHTML='<div class="empty">Memuat data...</div>';
    if(page==='dashboard'){state._dashPre=callTO(45000,'apiAdminDashboard',state.token);state._dashPre.catch(()=>{})}   // dimuat bersamaan dengan data admin, tidak berurutan
    const need=(PD[page]||[]).filter(k=>!(k in state.adminData));
    const guruAwal=(page==='teachers'&&!isGuru()&&!state.adminData.guru)?mintaGuru():null;   // daftar guru diminta bersamaan dengan data lain
    if(need.length){
      if(!state._silent)$('adminContent').innerHTML='<div class="empty">Memuat data...</div>';   // saat tarik-untuk-segarkan, tampilan lama dipertahankan
      const hasilAwal=page==='results'?mintaHasil():null;   // daftar hasil diminta bersamaan, tidak menunggu data lain
      await ambilAdmin(need);
      if(tk!==state.navTicket)return;
      state._hasilPre=hasilAwal;
    }
    state._guruPre=guruAwal;
    if(page==='dashboard')await renderDashboard(tk);
    if(page==='students')renderStudents();
    if(page==='classes')renderClasses();
    if(page==='questions')renderQuestions();
    if(page==='stimulus')renderStimulus();
    if(page==='packages')renderPackages();
    if(page==='schedules')renderSchedules();
    if(page==='results')await loadResults(true);
    if(page==='account')renderAccount();
    if(page==='cards')renderCards();
    if(page==='teachers')await renderTeachers(tk);
    if(page==='settings')await renderSettings(tk);
    if(page==='dashboard'&&tk===state.navTicket){
      ambilAdmin(['soal','opsi','stimulus']).catch(()=>{});   // siapkan Bank Soal di belakang layar
      prefetchAdmin();                                        // siapkan Data Guru & Hasil Ujian di belakang layar
    }
  }catch(e){toast(e.message)}
}
function prefetchAdmin(){
  const ad=state.adminData;if(!ad)return;
  if(!isGuru()&&!setCacheGet())mintaSettings().catch(()=>{});
  if(!isGuru()&&!ad.guru)mintaGuru().then(l=>{ad.guru=l}).catch(()=>{});
  const HC=state.hasilCache=state.hasilCache||{},key=hasilKey();
  if(!HC[key])mintaHasil().then(r=>{if(r&&r.rows)HC[key]={rows:r.rows,total:r.total}}).catch(()=>{});
}
function chartBars(items,opt={}){
  const max=Math.max(1,...items.map(x=>x.v)),showVal=items.length<=14;
  return `<div class="vchart" role="img" aria-label="${esc(opt.label||'')}">${items.map(x=>`<div class="vcol" data-tip="${esc(x.tip||(x.l+': '+x.v))}"><span class="vval">${showVal&&x.v?x.v:''}</span><span class="vbar" style="height:${x.v?Math.max(2,x.v/max*100):0}%"></span><span class="vlab">${esc(x.l)}</span></div>`).join('')}</div>`;
}
function chartHBars(items,max){
  if(!items.length)return '<div class="empty">Belum ada data.</div>';
  return `<div class="hchart">${items.map(x=>`<div class="hrow" data-tip="${esc(x.tip||'')}"><span class="hlab">${esc(x.l)}</span><span class="htrack"><span class="hbar" style="width:${Math.max(1,x.v/(max||100)*100)}%"></span></span><b class="hval">${x.v}</b></div>`).join('')}</div>`;
}
function sisaText(ms){if(ms<=0)return '<span class="pill off">habis</span>';const m=Math.floor(ms/60000),d=Math.floor(ms%60000/1000);return `${m}:${String(d).padStart(2,'0')}`}
/* ---------- Dashboard: sapaan, kartu ujian berlangsung, belum selesai & susulan, berita acara ---------- */
const normKey=(n,k)=>String(n||'').trim().toLowerCase()+'|'+String(k||'').trim().toLowerCase();
const pad2=n=>String(n).padStart(2,'0');
function hms(ms){ms=Math.max(0,Math.floor(ms/1000));return pad2(Math.floor(ms/3600))+':'+pad2(Math.floor(ms%3600/60))+':'+pad2(ms%60)}
function clockNow(){const n=new Date();return{d:n.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}),t:pad2(n.getHours())+':'+pad2(n.getMinutes())+':'+pad2(n.getSeconds())}}
function greetText(){const h=new Date().getHours();return h<4?'Selamat malam':h<11?'Selamat pagi':h<15?'Selamat siang':h<18?'Selamat sore':'Selamat malam'}
/* Jadwal yang dianggap "sedang berlangsung" untuk kartu dashboard. Kartu tidak boleh hilang selama ujian masih jalan:
   1) jadwal dari server, 2) jadwal yang jendela waktunya sedang berjalan (jaga-jaga data server tertinggal/ter-cache),
   3) jadwal yang jendelanya sudah ditutup tetapi masih ada siswa yang mengerjakan. */
function activeJadwal(d){
  d=d||{};
  const off=dOff(d),now=Date.now()+off,out=[],seen={};
  const add=x=>{if(x&&x.nama&&!seen[x.nama]){seen[x.nama]=1;out.push(x)}};
  (d.jadwalAktif||[]).forEach(add);
  const J=((state.adminData||{}).jadwal)||[];
  J.filter(j=>j.Status==='AKTIF'&&new Date(j.TanggalMulai).getTime()<=now&&new Date(j.TanggalSelesai).getTime()>=now)
    .forEach(j=>add({nama:j.NamaJadwal,token:j.TokenUjian||'',selesai:j.TanggalSelesai}));
  const last={};(d.live||[]).forEach(l=>{if(l&&l.jadwal)last[l.jadwal]=Math.max(last[l.jadwal]||0,Number(l.selesaiMs)||0)});
  Object.keys(last).forEach(n=>{if(!seen[n]){const j=J.find(r=>r.NamaJadwal===n);add({nama:n,token:j?(j.TokenUjian||''):'',selesai:new Date(last[n]||now).toISOString()})}});
  return out;
}
function helloHtml(d){
  const c=clockNow(),n=activeJadwal(d).length,nm=($('adminName')||{}).textContent||'Administrator';
  return `<div class="dash-hello"><div class="dh-text"><h3>${greetText()}, ${esc(nm)} 👋</h3><p>Selamat datang di panel CBT. Kelola ujian dan pantau aktivitas peserta dengan mudah.</p><span class="dh-status${n?' on':''}"><i></i>${n?n+' ujian sedang berlangsung':'Tidak ada ujian yang sedang berlangsung'}</span></div><div class="dh-clock"><b id="dhTime">${c.t}</b><span id="dhDate">${esc(c.d)}</span></div></div>`;
}
/* Status peserta: Aktif / Idle / Offline. Offline hanya bisa dipastikan bila server mengirim waktu aktivitas terakhir. */
const liveTs=x=>x.terakhir||'';
function trackLive(d){
  const now=Date.now(),A=state.dashAct=state.dashAct||{},seen={};
  (d.live||[]).forEach(x=>{const k=normKey(x.nama,x.kelas)+'|'+x.jadwal;seen[k]=1;const a=A[k];if(!a||a.t!==x.terjawab)A[k]={t:x.terjawab,since:now}});
  Object.keys(A).forEach(k=>{if(!seen[k])delete A[k]});
}
const IDLE_MS=3*60000,OFFLINE_MS=2*60000;
/* Offset jam server (dihitung sekali per data dashboard agar hitung mundur tidak bergeser) */
function dOff(d){if(d._off===undefined)d._off=(d.serverNow||Date.now())-Date.now();return d._off}
/* offline = tidak ada sinyal > 2 menit; idle = tersambung tetapi tidak ada jawaban baru > 3 menit */
function liveState(x,off){
  const now=Date.now()+(off||0),ts=Number(x.terakhir)||0;
  if(ts&&now-ts>OFFLINE_MS)return 'offline';
  if(x.aktivitas!==undefined){const act=Math.max(Number(x.aktivitas)||0,new Date(x.mulai).getTime()||0);return act&&now-act>IDLE_MS?'idle':'aktif'}
  const a=(state.dashAct||{})[normKey(x.nama,x.kelas)+'|'+x.jadwal];
  return a&&Date.now()-a.since>IDLE_MS?'idle':'aktif';
}
function agoText(ms){ms=Math.max(0,ms);return ms<60000?Math.floor(ms/1000)+' dtk lalu':Math.floor(ms/60000)+' mnt lalu'}
function statusPill(x,off){
  const st=liveState(x,off),T={aktif:['Aktif','pill'],idle:['Idle','pill warn'],offline:['Offline','pill off']}[st];
  const ago=x.terakhir?agoText(Date.now()+(off||0)-Number(x.terakhir)):'';
  return `<span class="${T[1]}">${T[0]}</span>${ago?` <span class="tiny muted">${ago}</span>`:''}`;
}
function findJadwal(x){const J=(state.adminData||{}).jadwal||[];return J.find(r=>(x.id&&r.JadwalID===x.id)||(x.JadwalID&&r.JadwalID===x.JadwalID))||J.find(r=>r.NamaJadwal===(x.nama||x.NamaJadwal))||null}
function activeStudents(){return((state.adminData||{}).siswa||[]).filter(s=>s.Status!=='NONAKTIF')}
/* Hasil (siswa yang sudah selesai) per jadwal, dengan cache singkat */
async function jadwalResults(jid,force,ttl){
  const C=state.jrCache=state.jrCache||{},c=C[jid];
  if(c&&!force&&Date.now()-c.t<(ttl||25000))return c.rows;
  const B=state.jrBusy=state.jrBusy||{},E=state.jrErr=state.jrErr||{},T=state.jrStart=state.jrStart||{};
  if(B[jid])return B[jid];                       // jangan menumpuk permintaan yang sama ke server
  T[jid]=Date.now();
  const load=async()=>{
    let rows=[];const tok=state.token;
    for(let i=0;i<40;i++){
      if(!tok||state.token!==tok)throw new Error('Sesi berakhir. Silakan login kembali.');   // sudah logout: hentikan, jangan kirim ke server
      const r=await callTO(30000,'apiHasilPage',tok,100,rows.length,{jadwalId:jid,kelasId:''});
      if(!r||!r.rows||!r.rows.length)break;
      rows=rows.concat(r.rows);if(rows.length>=(r.total||0))break;
    }
    C[jid]={t:Date.now(),rows};return rows;
  };
  const batas=new Promise((_,rej)=>setTimeout(()=>rej(new Error('Server terlalu lama merespons.')),90000));
  const p=Promise.race([load(),batas])
    .then(rows=>{E[jid]='';return rows})
    .catch(e=>{E[jid]=(e&&e.message)||'Data tidak dapat dimuat.';throw e})
    .finally(()=>{delete B[jid];delete T[jid]});
  B[jid]=p;return p;
}
/* Teks status pemuatan data per jadwal: pesan galat + tombol coba lagi, atau "Memuat data..." */
function jrWait(j){
  const err=j&&(state.jrErr||{})[j.JadwalID];
  return err?`<div class="empty">Data belum dapat dimuat: ${esc(err)}<div style="margin-top:10px"><button type="button" class="btn light small-btn" onclick="retryDash()">↻ Coba lagi</button></div></div>`:`<div class="empty">Memuat data... <span class="tiny" data-jr-since="${(state.jrStart||{})[j&&j.JadwalID]||Date.now()}"></span></div>`;
}
function retryDash(){
  const d=state.dash;if(!d)return;state.jrErr={};
  [paintSkor,paintBelum].forEach(fn=>{try{fn(d)}catch(e){console.error(fn.name,e)}});
  enrichDashboard(d);
}
/* Status tiap siswa aktif untuk satu jadwal: selesai / mengerjakan / belum */
function rosterOf(j,rows,live){
  const ad=state.adminData||{},kn=id=>String(((ad.kelas||[]).find(k=>k.KelasID===id)||{}).NamaKelas||'-');   // String(): nama kelas seperti "6" dibaca Sheets sebagai angka, .localeCompare akan error
  const byId={},byKey={};
  (rows||[]).forEach(r=>{if(r.SiswaID)byId[r.SiswaID]=r;byKey[normKey(r.namaSiswa,r.namaKelas)]=r});
  const lv={};(live||[]).filter(l=>l.jadwal===j.NamaJadwal).forEach(l=>{lv[normKey(l.nama,l.kelas)]=l});
  const c={selesai:0,mengerjakan:0,belum:0};
  const list=activeStudents().map(s=>{
    const kelas=kn(s.KelasID),kk=normKey(s.NamaSiswa,kelas),row=byId[s.SiswaID]||byKey[kk]||null,l=lv[kk]||null;
    const st=row?'selesai':l?'mengerjakan':'belum';c[st]++;
    return{s,kelas,st,row,live:l};
  }).sort((a,b)=>a.kelas.localeCompare(b.kelas)||String(a.s.NamaSiswa).localeCompare(String(b.s.NamaSiswa)));
  return{list,c};
}
function liveCardHtml(d,x,off,noRoster){
  const j=findJadwal(x),ad=state.adminData||{},P=activeStudents().length;
  const paket=j?((ad.paket||[]).find(p=>p.PaketID===j.PaketID)||{}):{};
  const live=(d.live||[]).filter(l=>l.jadwal===x.nama),cnt={aktif:0,idle:0,offline:0};
  live.forEach(l=>cnt[liveState(l,off)]++);
  const cache=j&&(state.jrCache||{})[j.JadwalID],R=(cache&&!noRoster)?rosterOf(j,cache.rows,d.live):null;
  const sel=R?R.c.selesai:null,pctLive=live.reduce((a,l)=>a+(l.total?l.terjawab/l.total*100:0),0);
  const avg=P?Math.min(100,Math.round(((sel||0)*100+pctLive)/P)):0;
  const hasOff=!!d.hbOn||live.some(l=>liveTs(l)),pc=n=>P?Math.round(n/P*100)+'%':'0%';
  const tile=(cls,n,lab,sub,tip)=>`<div class="lc-cnt ${cls}" title="${esc(tip||'')}"><b>${n}</b><span>${lab}</span><small>${sub}</small></div>`;
  const endMs=new Date(x.selesai).getTime()-off,id=j?esc(j.JadwalID):'';
  return `<div class="panel live-card"><div class="lc-main"><span class="lc-badge"><i></i>UJIAN SEDANG BERLANGSUNG</span><h3>${esc(x.nama)}</h3>
    <p class="muted tiny">👥 ${P} peserta · ⏱ ${esc(paket.DurasiMenit||'-')} menit${paket.MataPelajaran?' · '+esc(paket.MataPelajaran):''}</p>
    <div class="lc-prog"><span class="tiny muted">PROGRES RATA-RATA PESERTA</span><div class="lc-bar"><span style="width:${avg}%"></span></div><b>${avg}%</b></div>
    <div class="lc-actions"><button type="button" class="btn primary small-btn" onclick="monitorNow()">● Monitor sekarang</button>${j?`<button type="button" class="btn light small-btn" onclick="detailUjian('${id}')">Lihat detail ujian →</button><button type="button" class="btn light small-btn" onclick="beritaAcara('${id}')">🖨 Berita acara</button>`:''}</div></div>
    <div class="lc-side"><div class="lc-time"><span class="tiny muted">WAKTU TERSISA</span><b data-until-hms="${endMs}">${hms(endMs-Date.now())}</b></div>
    <div class="lc-cnts">${tile('c-ok',cnt.aktif,'Aktif',pc(cnt.aktif),'Sedang mengerjakan dan aktif')}${tile('c-idle',cnt.idle,'Idle',pc(cnt.idle),'Tersambung, tetapi belum ada jawaban baru lebih dari 3 menit')}${tile('c-off',hasOff?cnt.offline:'–','Offline',hasOff?pc(cnt.offline):'',hasOff?'Tidak ada sinyal dari perangkat siswa lebih dari 2 menit':'Perlu pembaruan Apps Script (heartbeat)')}${tile('c-done',sel===null?((j&&(state.jrErr||{})[j.JadwalID])?'–':'…'):sel,'Selesai',sel===null?'':pc(sel),'Sudah mengumpulkan ujian')}</div></div></div>`;
}
/* Jadwal HARI INI yang belum waktunya mulai: ditampilkan samar di dashboard admin dengan tanda waktu mulai. */
function soonJadwal(d){
  const off=dOff(d),now=Date.now()+off,n=new Date(now),out=[];
  const day=t=>{const x=new Date(t);return x.getFullYear()+'-'+x.getMonth()+'-'+x.getDate()};
  const today=day(now),paketAda=(state.adminData||{}).paket||[];
  ((state.adminData||{}).jadwal||[]).forEach(j=>{
    const st=new Date(j.TanggalMulai).getTime();
    if(j.Status!=='AKTIF'||isNaN(st)||st<=now||day(st)!==today)return;
    const pk=paketAda.find(p=>p.PaketID===j.PaketID);
    if(pk&&pk.Status==='NONAKTIF')return;
    out.push({j,pk:pk||{},start:st});
  });
  return out.sort((a,b)=>a.start-b.start);
}
function soonCardHtml(x,off){
  const j=x.j,pk=x.pk,P=activeStudents().length;
  const jam=new Date(x.start).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}).replace('.',':');
  const startLocal=x.start-off;
  return `<div class="panel live-card is-soon"><div class="lc-main"><span class="lc-badge soon"><i></i>BELUM DIMULAI</span><h3>${esc(j.NamaJadwal)}</h3>
    <p class="muted tiny">👥 ${P} peserta · ⏱ ${esc(pk.DurasiMenit||'-')} menit${pk.MataPelajaran?' · '+esc(pk.MataPelajaran):''}</p>
    <p class="soon-note">Kartu ini otomatis berubah menjadi “Ujian sedang berlangsung” saat waktu mulai tiba.</p>
    <div class="lc-actions"><button type="button" class="btn light small-btn" onclick="adminPage('schedules')">Lihat jadwal</button></div></div>
    <div class="lc-side"><div class="lc-time soon"><span class="tiny muted">DIMULAI PUKUL</span><b>${jam}</b><span class="tiny muted">Mulai dalam <span data-soon="${startLocal}">${hms(startLocal-Date.now())}</span></span></div></div></div>`;
}
function paintLiveCards(d){
  const box=$('dashLiveCards');if(!box)return;
  const off=dOff(d);
  let act=activeJadwal(d);
  /* Kartu tidak boleh hilang selama jadwal masih berjalan: pakai daftar terakhir bila data baru sempat kosong. */
  if(act.length)state.lastActive=act.map(x=>({...x}));
  else if(state.lastActive&&state.lastActive.length){
    const nowS=Date.now()+off;
    act=state.lastActive.filter(x=>new Date(x.selesai).getTime()>nowS);
    if(!act.length)state.lastActive=null;
  }
  let soonHtml='';
  try{soonHtml=soonJadwal(d).slice(0,3).map(x=>soonCardHtml(x,off)).join('')}catch(e){console.error('soonCardHtml',e)}
  box.innerHTML=act.slice(0,3).map(x=>{
    try{return liveCardHtml(d,x,off)}
    catch(e){console.error('liveCardHtml',e);
      try{return liveCardHtml(d,x,off,true)}catch(e2){console.error('liveCardHtml (tanpa roster)',e2)}   // coba lagi tanpa hitungan "Selesai"
      return `<div class="panel live-card"><div class="lc-main"><span class="lc-badge"><i></i>UJIAN SEDANG BERLANGSUNG</span><h3>${esc(x.nama)}</h3><p class="muted tiny">Detail kartu gagal dimuat: ${esc(e&&e.message||e)}</p><div class="lc-actions"><button type="button" class="btn light small-btn" onclick="refreshDashboard(true)">↻ Muat ulang</button></div></div></div>`}
  }).join('')+soonHtml;
}
function monitorNow(){const el=$('dashLive');if(el)el.scrollIntoView({behavior:'smooth',block:'start'});else toast('Belum ada peserta yang sedang mengerjakan.')}
function detailUjian(id){state.hasilFilter={jadwalId:id,kelasId:''};adminPage('results')}
/* ---------- Dashboard: Perlu Perhatian, Quick Actions, Papan Skor ---------- */
/** Jadwal yang sedang dipilih di dashboard (berlaku untuk panel skor, belum selesai, dan quick actions). */
function dashSelJadwal(d){
  d=d||state.dash||{};const ad=state.adminData||{};
  const J=(ad.jadwal||[]).filter(j=>j.Status!=='NONAKTIF').sort((a,b)=>new Date(b.TanggalMulai)-new Date(a.TanggalMulai));
  if(!J.length)return{J,j:null};
  const act=activeJadwal(d).map(findJadwal).filter(Boolean),now=Date.now();
  const j=J.find(r=>r.JadwalID===state.dashJadwal)||act[0]||J.find(r=>new Date(r.TanggalSelesai)<now)||J[0];
  state.dashJadwal=j.JadwalID;
  return{J,j};
}
function selectDashJadwal(id,d){state.dashJadwal=id;[paintSkor,paintBelum,paintQuick].forEach(fn=>{try{fn(d)}catch(e){console.error(fn.name,e)}});enrichDashboard(d)}
function durText(t){t=Number(t)||0;return t?Math.floor(t/60)+' mnt '+pad2(t%60)+' dtk':'-'}

/* Daftar siswa yang perlu perhatian pengawas. sev: 3 = mendesak, 2 = waspada, 1 = ringan */
function attnItems(d){
  const off=dOff(d),now=Date.now()+off,items=[];
  (d.live||[]).forEach(x=>{
    const why=[];let sev=0;const add=(s,cls,t)=>{why.push({cls,t});sev=Math.max(sev,s)};
    const st=liveState(x,off),plg=Number(x.pelanggaran)||0;
    if(st==='offline')add(3,'off','Offline · '+agoText(now-Number(x.terakhir)));
    else if(st==='idle'){const act=Math.max(Number(x.aktivitas)||0,new Date(x.mulai).getTime()||0);add(1,'grey','Idle · '+Math.max(3,Math.floor((now-act)/60000))+' mnt tanpa jawaban')}
    if(plg>=2)add(plg>=3?3:2,plg>=3?'off':'warn',plg+'× pelanggaran');
    const sisa=Number(x.selesaiMs)-now;
    if(sisa>0&&sisa<10*60000&&x.total&&x.terjawab/x.total<.5)add(2,'warn','Sisa '+Math.max(1,Math.ceil(sisa/60000))+' mnt, baru '+x.terjawab+'/'+x.total+' terjawab');
    if(sev)items.push({x,why,sev});
  });
  return items.sort((a,b)=>b.sev-a.sev||(Number(b.x.pelanggaran)||0)-(Number(a.x.pelanggaran)||0)||String(a.x.nama).localeCompare(String(b.x.nama)));
}
const DASH_IC={
  alert:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/></svg>',
  bolt:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/></svg>',
  check:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 9.5"/></svg>',
  clock:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  monitor:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M8 20h8M12 16v4M7.5 11.5l2.5-2.5 2 2 3.5-3.5"/></svg>',
  chart:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16"/><rect x="6" y="11" width="3" height="7" rx="1"/><rect x="10.5" y="5" width="3" height="13" rx="1"/><rect x="15" y="13" width="3" height="5" rx="1"/></svg>',
  print:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V4h10v5"/><path d="M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2"/><rect x="7" y="14" width="10" height="6" rx="1"/></svg>',
  download:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/></svg>',
  card:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.4 1.7-2 3-2s2.4.6 3 2M14 10h4M14 13.5h4"/></svg>',
  chev:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'
};
/* Kartu dashboard dibuat tahan-galat: jika ada data aneh, kartu tetap tampil (tidak hilang). */
function dashCardFail(id,title,icoCls,ico,fn){
  return `<div class="panel dash-card"><div class="dc-head"><span class="dc-ico ${icoCls}">${ico}</span><div class="dc-title"><h3>${title}</h3><p>Gagal memuat kartu ini</p></div></div><div class="dc-empty"><small>Coba muat ulang dashboard.</small><button type="button" class="btn light small-btn" onclick="${fn}">↻ Muat ulang</button></div></div>`;
}
function paintAttn(d){
  const box=$('dashAttn');if(!box)return;d=d||state.dash||{};
  try{
    const items=attnItems(d),running=activeJadwal(d).length>0||(d.live||[]).length>0;
    const sub=items.length?items.length+' peserta perlu dipantau':running?'Semua peserta berjalan normal':'Menunggu ujian dimulai';
    const head=`<div class="dc-head"><span class="dc-ico warn">${DASH_IC.alert}</span><div class="dc-title"><h3>Perlu perhatian</h3><p>${sub}</p></div>${items.length?`<span class="pill off dc-count">${items.length} siswa</span>`:''}</div>`;
    const li=it=>{const c=it.sev>=3?'hi':it.sev===2?'mid':'lo',nm=String(it.x.nama||'?').trim();
      return `<li class="at-${c}"><span class="dc-av">${esc(nm.charAt(0).toUpperCase()||'?')}</span><div class="at-who"><b>${esc(nm)}</b><small>${esc(it.x.kelas||'-')} · ${esc(it.x.jadwal||'-')}</small></div><div class="at-why">${it.why.map(w=>`<span class="pill ${w.cls}">${esc(w.t)}</span>`).join('')}</div></li>`};
    const body=items.length
      ?`<ul class="dc-list">${items.slice(0,8).map(li).join('')}</ul>${items.length>8?`<p class="tiny muted dc-more">dan ${items.length-8} siswa lainnya, lihat tabel &quot;Sedang ujian&quot;.</p>`:''}`
      :running
        ?`<div class="dc-empty ok"><i>${DASH_IC.check}</i><b>Tidak ada masalah yang perlu ditangani</b><small>Peserta yang offline, idle, atau melanggar aturan akan muncul di sini.</small></div>`
        :`<div class="dc-empty"><i>${DASH_IC.clock}</i><b>Belum ada ujian berlangsung</b><small>Peserta yang perlu dipantau akan muncul di sini saat ujian dimulai.</small></div>`;
    box.innerHTML=`<div class="panel dash-card dc-attn">${head}<div class="dc-body">${body}</div></div>`;
  }catch(e){
    console.error('paintAttn',e);
    box.innerHTML=dashCardFail('dashAttn','Perlu perhatian','warn',DASH_IC.alert,'refreshDashboard(true)');
  }
}
function quickAnalisis(){const id=state.dashJadwal;if(!id){toast('Belum ada jadwal ujian.');return}state.hasilFilter={jadwalId:id,kelasId:''};analisisSoal()}
function quickExport(){const id=state.dashJadwal;if(!id){toast('Belum ada jadwal ujian.');return}state.hasilFilter={jadwalId:id,kelasId:''};exportHasil()}
function quickBA(){const id=state.dashJadwal;if(!id){toast('Belum ada jadwal ujian.');return}beritaAcara(id)}
function paintQuick(d){
  const box=$('dashQuick');if(!box)return;
  try{
    const {j}=dashSelJadwal(d||state.dash||{});
    const Q=[['blue',DASH_IC.monitor,'Monitoring ujian','Pantau peserta secara langsung','monitorNow()'],
      ['violet',DASH_IC.chart,'Analisis soal','Statistik dan evaluasi butir soal','quickAnalisis()'],
      ['green',DASH_IC.print,'Cetak berita acara','Rekapitulasi pelaksanaan ujian','quickBA()'],
      ['amber',DASH_IC.download,'Ekspor hasil (Excel)','Unduh nilai seluruh peserta','quickExport()'],
      ['rose',DASH_IC.card,'Kartu peserta','Cetak kartu login siswa',"adminPage('cards')"]].filter(q=>!isGuru()||q[4].indexOf('cards')<0);
    box.innerHTML=`<div class="panel dash-card dc-quick"><div class="dc-head"><span class="dc-ico bolt">${DASH_IC.bolt}</span><div class="dc-title"><h3>Aksi cepat</h3><p>Pintasan untuk tugas yang sering dipakai</p></div></div>${j?`<div class="dc-chip" title="${esc(j.NamaJadwal)}"><span>Jadwal dipilih</span><b>${esc(j.NamaJadwal)}</b></div>`:''}<div class="dc-tiles">${Q.map(q=>`<button type="button" class="dc-tile t-${q[0]}" onclick="${q[4]}"><i>${q[1]}</i><span><b>${q[2]}</b><small>${q[3]}</small></span><em>${DASH_IC.chev}</em></button>`).join('')}</div></div>`;
  }catch(e){
    console.error('paintQuick',e);
    box.innerHTML=dashCardFail('dashQuick','Aksi cepat','bolt',DASH_IC.bolt,'refreshDashboard(true)');
  }
}
function noJadwalCard(title){
  const memuat=((state.adminData||{}).jadwal)===undefined;
  return `<div class="panel table-panel dash-block"><div class="list-head"><h3>${title}</h3></div><div class="empty">${memuat?'Memuat daftar jadwal...':'Belum ada jadwal ujian.'}</div></div>`;
}
function paintSkor(d){
  const box=$('dashSkor');if(!box)return;d=d||state.dash||{};
  const {j}=dashSelJadwal(d);if(!j){box.innerHTML=noJadwalCard('🏆 Papan skor tertinggi');return}
  const cache=(state.jrCache||{})[j.JadwalID],medal=['🥇','🥈','🥉'];
  let body;
  if(!cache)body=jrWait(j);
  else{
    const top=cache.rows.map(r=>({n:r.namaSiswa,k:r.namaKelas,v:Number(r.Nilai),t:Number(r.DurasiDetik)||0})).filter(x=>!isNaN(x.v))
      .sort((a,b)=>b.v-a.v||a.t-b.t||String(a.n).localeCompare(String(b.n))).slice(0,5);
    body=top.length?`<ol class="sk-list">${top.map((x,i)=>`<li><span class="sk-rank">${medal[i]||i+1}</span><div class="sk-who"><b>${esc(x.n)}</b><small>${esc(x.k)} · ${durText(x.t)}</small></div><b class="sk-val">${x.v}</b></li>`).join('')}</ol>`:'<div class="empty">Belum ada siswa yang menyelesaikan ujian ini.</div>';
  }
  box.innerHTML=`<div class="panel table-panel"><div class="list-head"><h3>🏆 Papan skor tertinggi</h3></div><p class="tiny muted chart-sub">${esc(j.NamaJadwal)}</p>${body}</div>`;
}

function paintBelum(d){
  const box=$('dashBelum');if(!box)return;
  d=d||state.dash||{};const ad=state.adminData||{},now=Date.now();
  const {J,j}=dashSelJadwal(d);if(!j){box.innerHTML=noJadwalCard('Siswa belum selesai &amp; susulan');return}
  const ended=new Date(j.TanggalSelesai)<now,ongoing=new Date(j.TanggalMulai)<=now&&!ended;
  const cache=(state.jrCache||{})[j.JadwalID];
  const opts=J.map(r=>opt(r.JadwalID,r.NamaJadwal,r.JadwalID===j.JadwalID)).join('');
  const head=(t,extra='')=>`<div class="list-head"><h3>${t}</h3><div class="inline-field"><select id="dbJadwal" style="max-width:260px">${opts}</select>${extra}</div></div>`;
  if(!cache){
    box.innerHTML=`<div class="panel table-panel dash-block">${head('Siswa belum selesai &amp; susulan')}${jrWait(j)}</div>`;
    $('dbJadwal').onchange=e=>selectDashJadwal(e.target.value,d);
    return;
  }
  const R=rosterOf(j,cache.rows,d.live),sisa=R.list.filter(x=>x.st!=='selesai');
  const lab=x=>x.st==='mengerjakan'?(x.live?statusPill(x.live,dOff(d)).replace(/>(Aktif|Idle)</,'>Mengerjakan<'):'<span class="pill info">Mengerjakan</span>'):(ended?'<span class="pill off">Susulan</span>':'<span class="pill grey">Belum mulai</span>');
  const prog=x=>x.live&&x.live.total?`<div class="mini-prog"><span style="width:${Math.round(x.live.terjawab/x.live.total*100)}%"></span></div><span class="tiny">${x.live.terjawab}/${x.live.total}</span>`:'<span class="muted">-</span>';
  const title=ended?'Daftar susulan':ongoing?'Siswa belum selesai':'Siswa belum mengerjakan';
  const btns=`<button type="button" class="btn light small-btn" id="dbExcel"${sisa.length?'':' disabled'}>⬇ Excel</button><button type="button" class="btn light small-btn" onclick="beritaAcara('${esc(j.JadwalID)}')">🖨 Berita acara</button>`;
  box.innerHTML=`<div class="panel table-panel dash-block">${head(title,btns)}
    <div class="bl-sum"><span class="pill">${R.list.length} peserta</span><span class="pill info">${R.c.selesai} selesai</span><span class="pill grey">${R.c.mengerjakan} mengerjakan</span><span class="pill ${ended&&R.c.belum?'off':'grey'}">${R.c.belum} ${ended?'perlu susulan':'belum mulai'}</span></div>
    ${sisa.length?`<div class="bl-scroll">${table(['No','Nama siswa','Kelas','Status','Progres'],sisa.map((x,i)=>[i+1,esc(x.s.NamaSiswa),esc(x.kelas),lab(x),prog(x)]))}</div>`:'<div class="empty">✓ Semua siswa sudah menyelesaikan ujian ini.</div>'}</div>`;
  $('dbJadwal').onchange=e=>selectDashJadwal(e.target.value,d);
  const xb=$('dbExcel');if(xb)xb.onclick=()=>downloadTable((ended?'susulan_':'belum_selesai_')+String(j.NamaJadwal).replace(/[^\w-]+/g,'_'),[['No','Nama','NISN','Kelas','Username','Status'],...sisa.map((x,i)=>[i+1,x.s.NamaSiswa,x.s.NISN||'',x.kelas,x.s.Username,x.st==='mengerjakan'?'Mengerjakan':(ended?'Susulan':'Belum mulai')])]);
}
async function enrichDashboard(d){
  const tk=state.navTicket;d=d||state.dash;if(!d)return;
  const ids={};activeJadwal(d).forEach(x=>{const j=findJadwal(x);if(j)ids[j.JadwalID]=50000});
  if(state.dashJadwal&&!(state.dashJadwal in ids))ids[state.dashJadwal]=ids[state.dashJadwal]||120000;
  await Promise.all(Object.keys(ids).map(id=>jadwalResults(id,false,ids[id]).catch(e=>console.error('jadwalResults',id,e))));
  if(tk!==state.navTicket||!$('dashLiveCards'))return;
  [paintLiveCards,paintBelum,paintSkor,paintAttn].forEach(fn=>{try{fn(d)}catch(e){console.error(fn.name,e)}});
}
async function ensureAdminKeys(keys){
  await ambilAdmin(keys);
  return state.adminData||{};
}
/* ---------- Berita acara pelaksanaan ujian (cetak) ---------- */
function printHtmlA4(html,withMath,fileName,tanpaNomor){
  const pa=$('printArea');pa.innerHTML=html;if(withMath)math(pa);
  let ps=$('pageSizeStyle');if(!ps){ps=document.createElement('style');ps.id='pageSizeStyle';document.head.appendChild(ps)}
  ps.textContent=tanpaNomor?'@media print{@page{size:A4 portrait;margin:15mm 15mm 18mm}}':'@media print{@page{size:A4 portrait;margin:15mm 15mm 18mm;@bottom-center{content:"Halaman " counter(page) " dari " counter(pages);font:9pt Arial,sans-serif;color:#667}}}';
  const imgs=[...pa.querySelectorAll('img')];
  /* judul dokumen = nama file bawaan saat "Simpan sebagai PDF" */
  const judulAsal=document.title;
  if(fileName){document.title=String(fileName).replace(/[\\\/:*?"<>|]+/g,' ').trim().replace(/\s+/g,'_').slice(0,90);
    const balik=()=>{document.title=judulAsal;window.removeEventListener('afterprint',balik)};window.addEventListener('afterprint',balik);setTimeout(balik,120000)}
  Promise.all(imgs.map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r;setTimeout(r,2500)}))).then(()=>window.print());
}
/* Gaya berita acara khusus untuk pembuatan PDF */
function gayaBaPdf(){
  if($('baPdfStyle'))return;
  const s=document.createElement('style');s.id='baPdfStyle';
  s.textContent=`
  #pdfStage .ba-doc{font:11pt/1.45 Arial,sans-serif;color:#000;text-align:left}
  #pdfStage .ba-kop{display:flex;align-items:center;justify-content:center;gap:12px;text-align:center;border-bottom:3px double #000;padding-bottom:8px;margin-bottom:12px}
  #pdfStage .ba-kop img{width:70px;height:70px;object-fit:contain}
  #pdfStage .ba-doc h2{font-size:14pt;text-align:center;margin:8px 0 2px}
  #pdfStage .ba-doc h3{font-size:12pt;text-align:center;margin:8px 0 2px}
  #pdfStage .ba-doc h4{font-size:11pt;margin:12px 0 6px}
  #pdfStage .ba-doc p{margin:6px 0}
  #pdfStage .ba-sub{text-align:center}
  #pdfStage .ba-tab{width:100%;border-collapse:collapse;margin:4px 0 8px}
  #pdfStage .ba-tab th,#pdfStage .ba-tab td{border:1px solid #000;padding:4px 6px;font-size:10pt}
  #pdfStage .ba-tab th,#pdfStage .ba-tab .tot{background:#eee;font-weight:bold}
  #pdfStage .ba-tab .c{text-align:center}
  #pdfStage .ba-kv td:first-child{width:45%}
  #pdfStage .ba-lines i{display:block;height:26px;border-bottom:1px dotted #000}
  #pdfStage .ba-sign{display:flex;justify-content:space-between;text-align:center;margin-top:24px}
  #pdfStage .ba-sign>div{width:45%}
  #pdfStage .ba-gap{height:70px}`;
  document.head.appendChild(s);
}
function pilihBeritaAcara(html,nama){
  openModal('Berita acara',`<p>Pilih keluaran untuk berita acara. Ukuran kertas <b>A4</b>.</p>
    <div class="form-actions"><button type="button" class="btn primary" id="baCetak">🖨 Cetak</button><button type="button" class="btn light" id="baPdf">⬇ Simpan PDF</button></div>`);
  $('baCetak').onclick=()=>{closeModal();printHtmlA4(html,false,nama)};
  $('baPdf').onclick=()=>{closeModal();gayaBaPdf();simpanNaskahPdf(html,nama)};
}
async function beritaAcara(jid){
  try{
    jid=jid||(state.hasilFilter||{}).jadwalId;
    if(!jid){toast('Pilih jadwal terlebih dahulu.');return}
    toast('Menyiapkan berita acara...');
    const ad=await ensureAdminKeys(['siswa','kelas','jadwal','paket']);
    const j=(ad.jadwal||[]).find(r=>r.JadwalID===jid);if(!j){toast('Jadwal tidak ditemukan.');return}
    const [rows,st]=await Promise.all([jadwalResults(jid,true),call('apiGetSettings',state.token).catch(()=>({}))]);
    const S=state.sekolah||{},set=st||{},R=rosterOf(j,rows,(state.dash&&state.dash.live)||[]);
    const paket=(ad.paket||[]).find(p=>p.PaketID===j.PaketID)||{};
    const nama=set.NAMA_SEKOLAH&&set.NAMA_SEKOLAH!=='Nama Sekolah'?set.NAMA_SEKOLAH:(S.namaSekolah||'Nama Sekolah');
    const alamat=set.ALAMAT_SEKOLAH||S.alamat||'',npsn=set.NPSN||S.npsn||'',ta=set.TAHUN_AJARAN||S.tahunAjaran||'',kota=set.KOTA||'';
    const logo=set.LOGO_URL||S.logo||'';
    const mu=new Date(j.TanggalMulai),se=new Date(j.TanggalSelesai);
    const dt=(d,o)=>isNaN(d)?'-':d.toLocaleDateString('id-ID',o);
    const tm=d=>isNaN(d)?'-':pad2(d.getHours())+'.'+pad2(d.getMinutes());
    const hari=dt(mu,{weekday:'long'}),tgl=dt(mu,{day:'numeric',month:'long',year:'numeric'});
    const hadirN=R.c.selesai+R.c.mengerjakan,tdk=R.list.filter(x=>x.st==='belum');
    const nilai=rows.map(r=>Number(r.Nilai)).filter(n=>!isNaN(n)),sum=nilai.reduce((a,b)=>a+b,0);
    const rata=nilai.length?(sum/nilai.length).toFixed(1):'-',mx=nilai.length?Math.max(...nilai):'-',mn=nilai.length?Math.min(...nilai):'-';
    const plg=rows.reduce((a,r)=>a+(Number(r.Pelanggaran)||0),0),plgSiswa=rows.filter(r=>Number(r.Pelanggaran)>0).length;
    const per={};R.list.forEach(x=>{const o=per[x.kelas]=per[x.kelas]||{t:0,s:0,m:0,b:0};o.t++;if(x.st==='selesai')o.s++;else if(x.st==='mengerjakan')o.m++;else o.b++});
    const kelasRows=Object.keys(per).sort().map(k=>`<tr><td>${esc(k)}</td><td class="c">${per[k].t}</td><td class="c">${per[k].s}</td><td class="c">${per[k].m}</td><td class="c">${per[k].b}</td></tr>`).join('');
    const stLab=x=>x.st==='selesai'?'Selesai':x.st==='mengerjakan'?'Belum selesai':'Tidak hadir';
    const kop=`<div class="ba-kop">${logo?`<img src="${esc(driveUrl(logo))}" alt="">`:''}<div><b>${esc(nama.toUpperCase())}</b>${alamat?`<div>${esc(alamat)}</div>`:''}${npsn?`<div>NPSN: ${esc(npsn)}</div>`:''}</div></div>`;
    const html=`<div class="ba-doc">${kop}
      <h2>BERITA ACARA PELAKSANAAN UJIAN</h2><p class="ba-sub">${esc(j.NamaJadwal)}${ta?' · Tahun Ajaran '+esc(ta):''}</p>
      <p>Pada hari ini <b>${esc(hari)}</b>, tanggal <b>${esc(tgl)}</b>, bertempat di <b>${esc(nama)}</b>, telah dilaksanakan <b>${esc(j.NamaJadwal)}</b>${paket.MataPelajaran?' mata pelajaran <b>'+esc(paket.MataPelajaran)+'</b>':''} dengan sistem <i>Computer Based Test</i> (CBT), mulai pukul <b>${tm(mu)}</b> sampai dengan pukul <b>${tm(se)}</b> WIB${paket.DurasiMenit?', durasi pengerjaan '+esc(paket.DurasiMenit)+' menit':''}${paket.JumlahSoal?', jumlah soal '+esc(paket.JumlahSoal)+' butir':''}.</p>
      <h4>A. Rekapitulasi kehadiran peserta</h4>
      <table class="ba-tab"><thead><tr><th>Kelas</th><th>Terdaftar</th><th>Selesai</th><th>Belum selesai</th><th>Tidak hadir</th></tr></thead><tbody>${kelasRows||'<tr><td colspan="5" class="c">-</td></tr>'}<tr class="tot"><td>Jumlah</td><td class="c">${R.list.length}</td><td class="c">${R.c.selesai}</td><td class="c">${R.c.mengerjakan}</td><td class="c">${R.c.belum}</td></tr></tbody></table>
      <p>Jumlah peserta hadir <b>${hadirN}</b> dari <b>${R.list.length}</b> peserta terdaftar; peserta tidak hadir <b>${tdk.length}</b>.</p>
      <h4>B. Ringkasan hasil</h4>
      <table class="ba-tab ba-kv"><tbody><tr><td>Rata-rata nilai</td><td>${rata}</td></tr><tr><td>Nilai tertinggi</td><td>${mx}</td></tr><tr><td>Nilai terendah</td><td>${mn}</td></tr><tr><td>Pelanggaran tercatat</td><td>${plg} kali (${plgSiswa} siswa)</td></tr></tbody></table>
      <h4>C. Peserta tidak hadir / belum mengerjakan</h4>
      ${tdk.length?`<table class="ba-tab"><thead><tr><th style="width:36px">No</th><th>Nama</th><th>Kelas</th><th>Keterangan</th></tr></thead><tbody>${tdk.map((x,i)=>`<tr><td class="c">${i+1}</td><td>${esc(x.s.NamaSiswa)}</td><td>${esc(x.kelas)}</td><td></td></tr>`).join('')}</tbody></table>`:'<p>— Tidak ada —</p>'}
      <h4>D. Catatan selama pelaksanaan ujian</h4><div class="ba-lines"><i></i><i></i><i></i><i></i></div>
      <p>Demikian berita acara ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.</p>
      <div class="ba-sign"><div><br>Pengawas Ujian<div class="ba-gap"></div>( ................................ )</div><div>${esc(kota?kota+', ':'')}${esc(tgl)}<br>Kepala Sekolah<div class="ba-gap"></div><b><u>${esc(set.KEPALA_SEKOLAH||'................................')}</u></b>${set.NIP_KEPALA?'<br>NIP. '+esc(set.NIP_KEPALA):''}</div></div>
      <div class="ba-break"></div>${kop}<h3>Lampiran: Daftar peserta</h3><p class="ba-sub">${esc(j.NamaJadwal)}</p>
      <table class="ba-tab"><thead><tr><th style="width:34px">No</th><th>Nama</th><th>Kelas</th><th>Status</th><th>Nilai</th><th>Pelanggaran</th></tr></thead><tbody>${R.list.map((x,i)=>`<tr><td class="c">${i+1}</td><td>${esc(x.s.NamaSiswa)}</td><td>${esc(x.kelas)}</td><td>${stLab(x)}</td><td class="c">${x.row?esc(x.row.Nilai):'-'}</td><td class="c">${x.row&&Number(x.row.Pelanggaran)?Number(x.row.Pelanggaran)+'×':'-'}</td></tr>`).join('')}</tbody></table></div>`;
      pilihBeritaAcara(html,'Berita Acara '+j.NamaJadwal);
  }catch(e){toast(e.message)}
}

function paintDashboard(d){
  trackLive(d);
  const off=dOff(d),ada=d.totalHasil>0;
  const jad=(d.jadwalAktif||[]).length?`<div class="panel table-panel dash-block"><div class="list-head"><h3>Jadwal berlangsung</h3><span class="muted tiny">Bacakan token ini kepada peserta</span></div><div class="token-grid">${d.jadwalAktif.map(j=>`<div class="token-card"><div class="muted tiny">${esc(j.nama)}</div><div class="token-big">${esc(j.token||'—')}</div><div class="muted tiny">${j.token?'':'tanpa token · '}selesai ${dateText(j.selesai)}</div></div>`).join('')}</div></div>`:'';
  const live=(d.live||[]).length?`<div id="dashLive" class="panel table-panel dash-block"><div class="list-head"><h3>Sedang ujian (${d.live.length})</h3><button class="btn light small-btn" onclick="refreshDashboard(true)">↻ Muat ulang</button></div>${table(['Nama','Kelas','Jadwal','Status','Progres','Sisa waktu','Pelanggaran','Aksi'],d.live.map(x=>[esc(x.nama),esc(x.kelas),esc(x.jadwal),statusPill(x,off),`<div class="mini-prog"><span style="width:${x.total?Math.round(x.terjawab/x.total*100):0}%"></span></div><span class="tiny">${x.terjawab}/${x.total}</span>`,`<span data-until="${x.selesaiMs-off}">${sisaText(x.selesaiMs-(Date.now()+off))}</span>`,x.pelanggaran?`<span class="pill off">${x.pelanggaran}×</span>`:'<span class="muted">0</span>',isGuru()?'-':`<button type="button" class="btn light mini" onclick="tambahWaktu('${esc(x.sesiId)}')">+ Waktu</button>`]))}<p class="tiny muted">Diperbarui otomatis tiap 30 detik.</p></div>`:'';
  const S=['0–9','10–19','20–29','30–39','40–49','50–59','60–69','70–79','80–89','90–100'];
  const H=(d.harian||[]).map(x=>{const [y,mo,da]=String(x.tanggal).slice(0,10).split('-').map(Number),t=new Date(y,mo-1,da);return {l:String(da),v:x.n,tip:t.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long'})+': '+x.n+' ujian selesai'}});
  const charts=ada?`<div class="chart-grid">
    <div class="panel table-panel"><h3>Sebaran nilai</h3><p class="tiny muted chart-sub">Jumlah hasil ujian per rentang nilai · ${d.totalHasil} hasil</p>${chartBars((d.sebaran||[]).map((v,i)=>({l:S[i],v,tip:'Nilai '+S[i]+': '+v+' hasil'})),{label:'Sebaran nilai'})}</div>
    <div class="panel table-panel"><h3>Ujian selesai per hari</h3><p class="tiny muted chart-sub">14 hari terakhir · angka di bawah = tanggal</p>${chartBars(H,{label:'Ujian per hari'})}</div>
    <div class="panel table-panel"><h3>Rata-rata nilai per kelas</h3><p class="tiny muted chart-sub">Skala 0–100</p>${chartHBars((d.perKelas||[]).map(x=>({l:x.label,v:x.rata,tip:x.label+': rata-rata '+x.rata+' dari '+x.n+' hasil'})),100)}</div>
    <div class="panel table-panel"><h3>Rata-rata per mata pelajaran</h3><p class="tiny muted chart-sub">Rata-rata keseluruhan ${d.rata}</p><div class="mapel-tiles">${(d.perMapel||[]).map(x=>`<div class="mapel-tile"><span class="muted tiny">${esc(x.label)}</span><strong>${x.rata}</strong><span class="muted tiny">${x.n} hasil</span></div>`).join('')||'<div class="empty">Belum ada data.</div>'}</div></div>
  </div>`:'<div class="panel empty dash-block">Grafik akan muncul setelah ada siswa yang menyelesaikan ujian.</div>';
  $('adminContent').innerHTML=`${helloHtml(d)}<div id="dashLiveCards"></div><div class="dash-2col"><div id="dashAttn"></div><div id="dashQuick"></div></div><div class="page-head"><div><h3>Ringkasan aktivitas</h3><p>Pantau data peserta dan pelaksanaan ujian sekolah.</p></div><button class="btn light small-btn" onclick="refreshDashboard(true)">↻ Muat ulang</button></div><div class="stats">${[['Total Siswa',d.siswa,'♙'],['Bank Soal',d.soal,'✎'],['Paket Ujian',d.paket,'▣'],['Sesi Berlangsung',d.sesiAktif,'◷']].map(x=>`<div class="panel stat"><span class="stat-icon">${x[2]}</span><span>${x[0]}</span><strong>${x[1]}</strong></div>`).join('')}</div>${jad}${live}<div class="dash-2col sk"><div id="dashSkor"></div><div id="dashBelum"></div></div>${charts}<div class="panel table-panel dash-block"><h3>Hasil ujian terbaru</h3>${table(['Nama Siswa','Mata Pelajaran','Nilai','Waktu'],d.hasilTerbaru.map(x=>[esc(x.nama),esc(x.mapel),x.nilai,dateText(x.tanggal)]))}</div>`;
  /* Satu kartu error tidak boleh menggagalkan kartu lain (penyebab kartu kadang tidak muncul). */
  [paintAttn,paintQuick,paintLiveCards,paintSkor,paintBelum].forEach(fn=>{try{fn(d)}catch(e){console.error(fn.name,e)}});
  try{enrichDashboard(d)}catch(e){console.error('enrichDashboard',e)}
}
async function renderDashboard(tk){
  if(state.dash)paintDashboard(state.dash);
  const pre=state._dashPre;state._dashPre=null;
  const d=await (pre||callTO(45000,'apiAdminDashboard',state.token));dOff(d);state.dash=d;if(tk!==state.navTicket)return;paintDashboard(d);
  clearInterval(state.dashTimer);
  state.dashTimer=setInterval(()=>{if(tk!==state.navTicket||$('adminView').classList.contains('hidden')){clearInterval(state.dashTimer);return}
    document.querySelectorAll('[data-until]').forEach(el=>el.innerHTML=sisaText(Number(el.dataset.until)-Date.now()));
    document.querySelectorAll('[data-until-hms]').forEach(el=>el.textContent=hms(Number(el.dataset.untilHms)-Date.now()));
    let mulai=false;
    document.querySelectorAll('[data-soon]').forEach(el=>{const sisa=Number(el.dataset.soon)-Date.now();el.textContent=hms(sisa);if(sisa<=0)mulai=true});
    if(mulai&&state.dash&&!state.soonBusy){state.soonBusy=1;try{paintLiveCards(state.dash)}catch(e){console.error(e)}refreshDashboard(true,true);setTimeout(()=>{state.soonBusy=0},4000)}
    document.querySelectorAll('[data-jr-since]').forEach(el=>{const n=Math.max(0,Math.floor((Date.now()-Number(el.dataset.jrSince))/1000));el.textContent='('+n+' dtk'+(n>=15?', server sedang lambat, mohon tunggu':'')+')'});
    const ck=$('dhTime');if(ck){const c=clockNow();ck.textContent=c.t;const cd=$('dhDate');if(cd)cd.textContent=c.d}
    if((state.dashTick=(state.dashTick||0)+1)%30===0)refreshDashboard(!!(state.dash&&state.dash.live&&state.dash.live.length),true);
  },1000);
}
async function refreshDashboard(force,silent){
  if(!state.token)return;
  const tk=state.navTicket;
  if(state.dashBusy&&Date.now()-state.dashBusy<60000){if(!silent)toast('Dashboard masih dimuat, mohon tunggu sebentar.');return}   // jangan menumpuk permintaan berat
  if(silent&&document.hidden)return;                                                                                                  // tab tidak terlihat: hemat server
  state.dashBusy=Date.now();
  try{const d=await callTO(45000,'apiAdminDashboard',state.token,!!force);dOff(d);state.dash=d;if(tk===state.navTicket&&!$('adminContent').querySelector('form'))paintDashboard(d);if(!silent)toast('Dashboard diperbarui')}
  catch(e){if(!silent)toast(e.message)}
  finally{state.dashBusy=0}
}
function table(headers,rows){if(!rows.length)return '<div class="empty">Belum ada data.</div>';return `<div class="table-wrap"><table class="data-table"><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(x=>`<td>${x??'-'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}
function pageHead(title,desc,button=''){return `<div class="page-head"><div><h3>${title}</h3><p>${desc}</p></div>${button}</div>`}

/* ---------- Daftar dengan pencarian & halaman ---------- */
const LISTS={};
const SEL={soal:new Set()};   // pilihan massal (kotak centang) per daftar
function listFiltered(key){
  const D=LISTS[key],L=state.list[key],q=L.q.trim().toLowerCase();
  let a=q?D.items.filter(it=>D.textFn(it).toLowerCase().includes(q)):D.items;
  if(D.pred)a=a.filter(it=>D.pred(it,L));
  if(D.sortFn)a=D.sortFn(a,L);
  return a;
}
function bulkBarHtml(key){
  const n=SEL[key].size,dis=n?'':' disabled',a=`data-act="bulk" data-k="${key}"`;
  return `<div class="bulk-bar" id="bulk_${key}"><span class="bulk-count"><b>${n}</b> dipilih</span><button type="button" class="btn light mini" ${a} data-b="selall">Pilih semua hasil (${listFiltered(key).length})</button><button type="button" class="btn light mini" ${a} data-b="clear"${dis}>Kosongkan</button><button type="button" class="btn light mini" ${a} data-b="on"${dis}>Aktifkan terpilih</button><button type="button" class="btn light mini" ${a} data-b="off"${dis}>Nonaktifkan terpilih</button><button type="button" class="btn danger mini" ${a} data-b="del"${dis}>Hapus terpilih</button></div>`;
}
function updateBulk(key){
  const bar=$('bulk_'+key),bb=$('lb_'+key);if(!bar||!bb)return;
  bar.outerHTML=bulkBarHtml(key);
  const boxes=[...bb.querySelectorAll('input[data-sel]')],all=bb.querySelector('input[data-selall]');
  if(all){all.checked=boxes.length>0&&boxes.every(x=>x.checked);all.indeterminate=!all.checked&&boxes.some(x=>x.checked)}
}
function listPanel(key,title,headers,items,textFn,rowFn,opts){
  opts=opts||{};
  LISTS[key]={title,headers,items,textFn,rowFn,pred:opts.pred,sortFn:opts.sortFn,isFilt:opts.isFilt,afterPaint:opts.afterPaint};
  const L=state.list[key]=state.list[key]||{q:'',p:1};
  return `<div class="panel table-panel"><div class="list-head"><h3 id="lt_${key}"></h3><input class="search" data-search="${key}" placeholder="Cari..." value="${esc(L.q)}"></div>${opts.filterHtml||''}<div id="lb_${key}"></div></div>`;
}
function paintList(key){
  const D=LISTS[key],L=state.list[key],tt=$('lt_'+key),bb=$('lb_'+key);if(!D||!tt||!bb)return;
  const q=L.q.trim().toLowerCase(),f=listFiltered(key),aktif=!!q||!!(D.isFilt&&D.isFilt(L));
  const per=25,pages=Math.max(1,Math.ceil(f.length/per));if(L.p>pages)L.p=pages;if(L.p<1)L.p=1;
  tt.textContent=D.title+' ('+f.length+(aktif?' dari '+D.items.length:'')+')';
  const pager=pages>1?`<div class="pager"><button class="btn light small-btn" data-lk="${key}" data-go="${L.p-1}" ${L.p<=1?'disabled':''}>‹ Sebelumnya</button><span class="muted tiny">Halaman ${L.p} dari ${pages}</span><button class="btn light small-btn" data-lk="${key}" data-go="${L.p+1}" ${L.p>=pages?'disabled':''}>Berikutnya ›</button></div>`:'';
  bb.innerHTML=(SEL[key]?bulkBarHtml(key):'')+table(D.headers,f.slice((L.p-1)*per,L.p*per).map(D.rowFn))+pager;math(bb);
  if(SEL[key])updateBulk(key);
  if(D.afterPaint)D.afterPaint();
}
function actBtns(t,id,status,extra=''){
  const off=String(status)==='NONAKTIF',a=`data-t="${t}" data-id="${esc(id)}"`;
  return `<div class="actions"><button class="btn light mini" data-act="edit" ${a}>Edit</button>${extra}<button class="btn light mini" data-act="status" ${a} data-to="${off?'AKTIF':'NONAKTIF'}">${off?'Aktifkan':'Nonaktifkan'}</button><button class="btn danger mini" data-act="del" ${a}>Hapus</button></div>`;
}
const TBL={
  siswa:{key:'siswa',id:'SiswaID',page:'students',name:r=>r.NamaSiswa},
  kelas:{key:'kelas',id:'KelasID',page:'classes',name:r=>r.NamaKelas},
  soal:{key:'soal',id:'SoalID',page:'questions',name:r=>String(r.Pertanyaan).slice(0,50)},
  paket:{key:'paket',id:'PaketID',page:'packages',name:r=>r.NamaPaket},
  jadwal:{key:'jadwal',id:'JadwalID',page:'schedules',name:r=>r.NamaJadwal},
  stimulus:{key:'stimulus',id:'StimulusID',page:'stimulus',name:r=>r.Judul},
  guru:{key:'guru',id:'id',page:'teachers',name:r=>r.nama}
};
function formTitle(t,label){return state.edit[t]?`Edit ${label}`:`Tambah ${label}`}
function cancelBtn(t){return state.edit[t]?`<button type="button" class="btn light" data-act="cancel" data-t="${t}">Batal edit</button>`:''}

/* ---------- Filter tambahan Bank Soal ---------- */
const SOAL_F0={mapel:'',tipe:'',level:'',status:'',sumber:'',d1:'',d2:'',qd:'',sort:'new',gambar:0,bacaan:0,nopemb:0};
const BLN=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
function fS(){const L=state.list.soal=state.list.soal||{q:'',p:1};return L.f=L.f||{...SOAL_F0}}
function ymd(v){if(!v)return '';const d=new Date(v);if(isNaN(d))return '';return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function tglID(y){const p=String(y||'').split('-');return p.length===3?(+p[2])+' '+BLN[+p[1]-1]+' '+p[0]:'-'}
function srcSoal(q){return q.SumberSoal==='IMPORT'?'imp':q.SumberSoal==='MANUAL'?'manual':'lama'}
function soalIsFilt(L){const f=L.f||{};return !!(f.mapel||f.tipe||f.level||f.status||f.sumber||f.d1||f.d2||f.gambar||f.bacaan||f.nopemb)}
function soalPred(q,L){
  const f=L.f||SOAL_F0,s=srcSoal(q),y=ymd(q.DibuatPada);
  if(f.mapel&&q.MataPelajaran!==f.mapel)return false;
  if(f.tipe&&(q.TipeSoal||'PG')!==f.tipe)return false;
  if(f.level&&(q.TingkatKesulitan||'Sedang')!==f.level)return false;
  if(f.status&&String(q.Status||'AKTIF')!==f.status)return false;
  if(f.sumber){if(f.sumber.indexOf('b:')===0){if(q.BatchImport!==f.sumber.slice(2))return false}else if(s!==f.sumber)return false}
  if(f.d1&&(!y||y<f.d1))return false;
  if(f.d2&&(!y||y>f.d2))return false;
  if(f.gambar&&!String(q.GambarURL||'').trim())return false;
  if(f.bacaan&&!q.StimulusID)return false;
  if(f.nopemb&&String(q.Pembahasan||'').trim())return false;
  return true;
}
function soalSort(a,L){
  const k=(L.f||SOAL_F0).sort,b=a.slice(),t=x=>String(x||'');
  if(k==='az')return b.sort((x,y)=>t(x.Pertanyaan).localeCompare(t(y.Pertanyaan)));
  if(k==='old')return b.sort((x,y)=>t(x.DibuatPada).localeCompare(t(y.DibuatPada)));
  if(k==='mod')return b.sort((x,y)=>t(y.DiubahPada||y.DibuatPada).localeCompare(t(x.DiubahPada||x.DibuatPada)));
  return b.sort((x,y)=>t(y.DibuatPada).localeCompare(t(x.DibuatPada)));
}
function soalFilterHtml(items){
  const f=fS(),mp=[...new Set(items.map(q=>q.MataPelajaran).filter(Boolean))].sort(),bt={};
  items.forEach(q=>{if(q.SumberSoal==='IMPORT'&&q.BatchImport){const b=bt[q.BatchImport]=bt[q.BatchImport]||{id:q.BatchImport,n:0,t:''};b.n++;const y=ymd(q.DibuatPada);if(y&&(!b.t||y<b.t))b.t=y}});
  const bs=Object.values(bt).sort((a,b)=>b.t.localeCompare(a.t)||b.id.localeCompare(a.id));
  const sel=(k,lbl,o)=>`<div><label>${lbl}</label><select data-flt="${k}">${o}</select></div>`;
  const baru='<span class="sf-new">baru</span>';
  return `<div class="sf">
    <div class="sf-grid">
      ${sel('mapel','Mata pelajaran',opt('','Semua',!f.mapel)+mp.map(m=>opt(m,m,f.mapel===m)).join(''))}
      ${sel('tipe','Tipe soal',opt('','Semua',!f.tipe)+['PG','PGK','BS'].map(m=>opt(m,m,f.tipe===m)).join(''))}
      ${sel('level','Tingkat kesulitan',opt('','Semua',!f.level)+['Mudah','Sedang','Sulit'].map(m=>opt(m,m,f.level===m)).join(''))}
      ${sel('status','Status',opt('','Semua',!f.status)+opt('AKTIF','Aktif',f.status==='AKTIF')+opt('NONAKTIF','Nonaktif',f.status==='NONAKTIF'))}
    </div>
    <div class="sf-grid r2">
      ${sel('sumber','Sumber soal'+baru,opt('','Semua',!f.sumber)+opt('manual','Dibuat manual',f.sumber==='manual')+opt('imp','Semua hasil import',f.sumber==='imp')+bs.map(b=>opt('b:'+b.id,'Import '+tglID(b.t)+' ('+b.n+' soal)',f.sumber==='b:'+b.id)).join('')+opt('lama','Data lama (sumber tidak tercatat)',f.sumber==='lama'))}
      <div><label>Dibuat dari${baru}</label><input type="date" data-flt="d1" value="${esc(f.d1)}"></div>
      <div><label>Dibuat sampai</label><input type="date" data-flt="d2" value="${esc(f.d2)}"></div>
      ${sel('sort','Urutkan'+baru,opt('new','Terbaru dibuat',f.sort==='new')+opt('old','Terlama dibuat',f.sort==='old')+opt('mod','Terakhir diubah',f.sort==='mod')+opt('az','Pertanyaan A–Z',f.sort==='az'))}
    </div>
    <div class="sf-quick"><span class="t">Cepat</span>
      <button type="button" class="sf-chip" data-fq="0">Hari ini</button><button type="button" class="sf-chip" data-fq="7">7 hari terakhir</button><button type="button" class="sf-chip" data-fq="30">30 hari terakhir</button>
      <span class="sf-sep"></span>
      <button type="button" class="sf-chip" data-fk="gambar">Ada gambar</button><button type="button" class="sf-chip" data-fk="bacaan">Ada bacaan</button><button type="button" class="sf-chip" data-fk="nopemb">Belum ada pembahasan</button>
    </div>
    <div class="sf-act" id="sfAct"></div></div>`;
}
function paintSoalAct(){
  const box=$('sfAct');if(!box)return;
  const f=fS(),c=[],add=(k,t)=>c.push(`<button type="button" class="sf-chip on x" data-frm="${k}">${esc(t)}</button>`);
  const so=document.querySelector('[data-flt="sumber"]');
  if(f.mapel)add('mapel','Mapel: '+f.mapel);
  if(f.tipe)add('tipe','Tipe: '+f.tipe);
  if(f.level)add('level','Tingkat: '+f.level);
  if(f.status)add('status','Status: '+(f.status==='AKTIF'?'Aktif':'Nonaktif'));
  if(f.sumber)add('sumber','Sumber: '+(so&&so.selectedIndex>=0?so.options[so.selectedIndex].text:f.sumber));
  if(f.d1||f.d2)add('tgl','Dibuat: '+(f.d1?tglID(f.d1):'…')+' – '+(f.d2?tglID(f.d2):'…'));
  if(f.gambar)add('gambar','Ada gambar');
  if(f.bacaan)add('bacaan','Ada bacaan');
  if(f.nopemb)add('nopemb','Belum ada pembahasan');
  box.innerHTML=c.length?c.join('')+'<button type="button" class="sf-chip" data-freset="1">Reset semua</button>':'<span class="muted tiny">Belum ada filter aktif.</span>';
  document.querySelectorAll('[data-fk]').forEach(x=>x.classList.toggle('on',!!f[x.dataset.fk]));
  document.querySelectorAll('[data-fq]').forEach(x=>x.classList.toggle('on',f.qd===x.dataset.fq));
}
function syncFlt(){const f=fS();document.querySelectorAll('[data-flt]').forEach(e=>{e.value=f[e.dataset.flt]||''})}
function setFlt(k,v){const f=fS();f[k]=v;if(k==='d1'||k==='d2')f.qd='';state.list.soal.p=1;paintList('soal')}
$('adminContent').addEventListener('click',e=>{
  const b=e.target.closest('[data-fq],[data-fk],[data-frm],[data-freset]');if(!b||!$('sfAct'))return;
  const f=fS(),d=b.dataset;
  if(d.fq!==undefined){const x=new Date();x.setDate(x.getDate()-Number(d.fq));f.d1=ymd(x);f.d2=ymd(new Date());f.qd=d.fq}
  else if(d.fk)f[d.fk]=f[d.fk]?0:1;
  else if(d.frm){if(d.frm==='tgl'){f.d1='';f.d2='';f.qd=''}else f[d.frm]=SOAL_F0[d.frm]}
  else if(d.freset){const so=f.sort;Object.assign(f,SOAL_F0);f.sort=so;state.list.soal.q='';const si=document.querySelector('[data-search="soal"]');if(si)si.value=''}
  state.list.soal.p=1;syncFlt();paintList('soal');
});

/* ---------- Mesin filter umum (siswa, kelas, bacaan, paket, jadwal, guru) ---------- */
const GF={};
const nat=(a,b)=>String(a==null?'':a).localeCompare(String(b==null?'':b),undefined,{numeric:true});
const tglDesc=k=>(a,b)=>String(b[k]||'').localeCompare(String(a[k]||''));
const dayOff=n=>{const x=new Date();x.setDate(x.getDate()+n);return ymd(x)};
const QUICK=[['Hari ini',0,0],['7 hari terakhir',-7,0],['30 hari terakhir',-30,0]];
function gS(key){const L=state.list[key]=state.list[key]||{q:'',p:1};return L.f=L.f||{sel:{},d1:'',d2:'',qd:'',tog:{},sort:(GF[key]&&GF[key].sorts[0][0])||''}}
function gHtml(key){
  const c=GF[key],f=gS(key);
  const sels=c.fields.map(x=>`<div><label>${esc(x.label)}</label><select data-gf="${key}" data-gk="${x.k}">${opt('','Semua',!f.sel[x.k])+x.opts.map(o=>opt(o[0],o[1],f.sel[x.k]===o[0])).join('')}</select></div>`).join('');
  const dt=c.date?`<div><label>${esc(c.date.label)} dari</label><input type="date" data-gf="${key}" data-gk="d1" value="${esc(f.d1)}"></div><div><label>${esc(c.date.label)} sampai</label><input type="date" data-gf="${key}" data-gk="d2" value="${esc(f.d2)}"></div>`:'';
  const so=`<div><label>Urutkan</label><select data-gf="${key}" data-gk="sort">${c.sorts.map(z=>opt(z[0],z[1],f.sort===z[0])).join('')}</select></div>`;
  const quick=(c.date?c.date.quick.map((q,i)=>`<button type="button" class="sf-chip" data-gkey="${key}" data-gq="${i}">${esc(q[0])}</button>`).join(''):'')
    +((c.date&&c.toggles.length)?'<span class="sf-sep"></span>':'')+c.toggles.map(t=>`<button type="button" class="sf-chip" data-gkey="${key}" data-gt="${t.k}">${esc(t.label)}</button>`).join('');
  return `<div class="sf"><div class="sf-grid auto">${sels}${dt}${so}</div>${quick?`<div class="sf-quick"><span class="t">Cepat</span>${quick}</div>`:''}<div class="sf-act" id="gAct_${key}"></div></div>`;
}
function gPred(key,it,L){
  const c=GF[key],f=L.f;if(!f)return true;
  for(const x of c.fields){const v=f.sel[x.k];if(v&&!x.test(it,v))return false}
  if(c.date&&(f.d1||f.d2)){const y=ymd(c.date.get(it));if(!y||(f.d1&&y<f.d1)||(f.d2&&y>f.d2))return false}
  for(const t of c.toggles){if(f.tog[t.k]&&!t.test(it))return false}
  return true;
}
function gIsFilt(key,L){const f=L.f;if(!f)return false;return Object.keys(f.sel).some(k=>f.sel[k])||!!f.d1||!!f.d2||Object.keys(f.tog).some(k=>f.tog[k])}
function gAct(key){
  const box=$('gAct_'+key);if(!box)return;
  const c=GF[key],f=gS(key),ch=[],add=(k,t)=>ch.push(`<button type="button" class="sf-chip on x" data-gkey="${key}" data-gx="${k}">${esc(t)}</button>`);
  c.fields.forEach(x=>{const v=f.sel[x.k];if(v){const o=x.opts.find(z=>z[0]===v);add('sel:'+x.k,x.label+': '+(o?o[1]:v))}});
  if(c.date&&(f.d1||f.d2))add('date',c.date.label+': '+(f.d1?tglID(f.d1):'…')+' – '+(f.d2?tglID(f.d2):'…'));
  c.toggles.forEach(t=>{if(f.tog[t.k])add('tog:'+t.k,t.label)});
  box.innerHTML=ch.length?ch.join('')+`<button type="button" class="sf-chip" data-gkey="${key}" data-gr="1">Reset semua</button>`:'<span class="muted tiny">Belum ada filter aktif.</span>';
  document.querySelectorAll(`[data-gkey="${key}"][data-gt]`).forEach(b=>b.classList.toggle('on',!!f.tog[b.dataset.gt]));
  document.querySelectorAll(`[data-gkey="${key}"][data-gq]`).forEach(b=>b.classList.toggle('on',f.qd===b.dataset.gq));
}
function gSync(key){const f=gS(key);document.querySelectorAll(`[data-gf="${key}"]`).forEach(e=>{const k=e.dataset.gk;e.value=(k==='d1'||k==='d2')?f[k]:k==='sort'?f.sort:(f.sel[k]||'')})}
function gSet(key,k,v){const f=gS(key);if(k==='d1'||k==='d2'){f[k]=v;f.qd=''}else if(k==='sort')f.sort=v;else f.sel[k]=v;state.list[key].p=1;paintList(key)}
function gOpts(key,cfg){
  GF[key]=cfg;
  return {filterHtml:gHtml(key),pred:(it,L)=>gPred(key,it,L),isFilt:L=>gIsFilt(key,L),afterPaint:()=>gAct(key),
    sortFn:(a,L)=>{const z=cfg.sorts.find(s=>s[0]===(L.f?L.f.sort:cfg.sorts[0][0]));return z&&z[2]?a.slice().sort(z[2]):a}};
}
$('adminContent').addEventListener('click',e=>{
  const b=e.target.closest('[data-gkey]');if(!b)return;
  const key=b.dataset.gkey,c=GF[key],f=gS(key),d=b.dataset;if(!c)return;
  if(d.gq!==undefined){const q=c.date.quick[Number(d.gq)];f.d1=dayOff(q[1]);f.d2=dayOff(q[2]);f.qd=d.gq}
  else if(d.gt)f.tog[d.gt]=!f.tog[d.gt];
  else if(d.gx){const [t,k]=d.gx.split(':');if(t==='sel')f.sel[k]='';else if(t==='tog')f.tog[k]=false;else{f.d1='';f.d2='';f.qd=''}}
  else if(d.gr){f.sel={};f.tog={};f.d1='';f.d2='';f.qd='';state.list[key].q='';const si=document.querySelector(`[data-search="${key}"]`);if(si)si.value=''}
  state.list[key].p=1;gSync(key);paintList(key);
});

/* konfigurasi filter per menu */
const jmlPer=(arr,k)=>{const m={};(arr||[]).forEach(x=>{m[x[k]]=(m[x[k]]||0)+1});return m};
const uniqOpts=(arr,fn)=>[...new Set((arr||[]).map(fn).filter(Boolean))].sort(nat).map(v=>[v,v]);
const SA=[['AKTIF','Aktif'],['NONAKTIF','Nonaktif']],stOk=(x,v)=>String(x.Status||'AKTIF')===v;
function gcSiswa(d){
  const kn={};(d.kelas||[]).forEach(k=>kn[k.KelasID]=k.NamaKelas);const cn=jmlPer(d.siswa,'KelasID');
  return {fields:[
    {k:'kelas',label:'Kelas',opts:(d.kelas||[]).slice().sort((a,b)=>nat(a.NamaKelas,b.NamaKelas)).map(k=>[k.KelasID,k.NamaKelas+' ('+(cn[k.KelasID]||0)+')']),test:(s,v)=>s.KelasID===v},
    {k:'status',label:'Status',opts:SA,test:stOk},
    {k:'jk',label:'Jenis kelamin',opts:[['L','Laki-laki'],['P','Perempuan'],['-','Belum diisi']],test:(s,v)=>v==='-'?!s.JenisKelamin:s.JenisKelamin===v},
    {k:'kartu',label:'Password kartu',opts:[['ada','Password awal masih tersimpan'],['tidak','Sudah diganti / belum ada']],test:(s,v)=>v==='ada'?!!s.AdaPwKartu:!s.AdaPwKartu}],
    date:{label:'Ditambahkan',get:s=>s.DibuatPada,quick:QUICK},
    toggles:[{k:'nonisn',label:'Belum ada NISN',test:s=>!String(s.NISN||'').trim()}],
    sorts:[['asli','Urutan input',null],['nama','Nama A–Z',(a,b)=>nat(a.NamaSiswa,b.NamaSiswa)],['new','Terbaru ditambahkan',tglDesc('DibuatPada')],['kelas','Kelas lalu nama',(a,b)=>nat(kn[a.KelasID],kn[b.KelasID])||nat(a.NamaSiswa,b.NamaSiswa)]]};
}
function gcKelas(d){
  const cn=jmlPer(d.siswa,'KelasID');
  return {fields:[
    {k:'tahun',label:'Tahun ajaran',opts:uniqOpts(d.kelas,k=>k.TahunAjaran).reverse(),test:(k,v)=>String(k.TahunAjaran)===v},
    {k:'status',label:'Status',opts:SA,test:stOk},
    {k:'isi',label:'Isi kelas',opts:[['ada','Sudah ada siswa'],['kosong','Belum ada siswa']],test:(k,v)=>v==='ada'?(cn[k.KelasID]||0)>0:!(cn[k.KelasID]>0)},
    {k:'wali',label:'Wali kelas',opts:[['ada','Sudah diisi'],['kosong','Belum diisi']],test:(k,v)=>v==='ada'?!!String(k.WaliKelas||'').trim():!String(k.WaliKelas||'').trim()}],
    date:null,toggles:[],
    sorts:[['asli','Urutan input',null],['nama','Nama kelas',(a,b)=>nat(a.NamaKelas,b.NamaKelas)],['jml','Siswa terbanyak',(a,b)=>(cn[b.KelasID]||0)-(cn[a.KelasID]||0)]]};
}
function gcStimulus(d,cnt){
  return {fields:[
    {k:'mapel',label:'Mata pelajaran',opts:uniqOpts(d.stimulus,s=>s.MataPelajaran),test:(s,v)=>s.MataPelajaran===v},
    {k:'status',label:'Status',opts:SA,test:stOk},
    {k:'pakai',label:'Pemakaian',opts:[['dipakai','Dipakai soal'],['belum','Belum dipakai soal']],test:(s,v)=>v==='dipakai'?(cnt[s.StimulusID]||0)>0:!(cnt[s.StimulusID]>0)}],
    date:{label:'Dibuat',get:s=>s.DibuatPada,quick:QUICK},
    toggles:[{k:'gbr',label:'Ada gambar',test:s=>!!String(s.GambarURL||'').trim()}],
    sorts:[['new','Terbaru dibuat',tglDesc('DibuatPada')],['old','Terlama dibuat',(a,b)=>String(a.DibuatPada||'').localeCompare(String(b.DibuatPada||''))],['az','Judul A–Z',(a,b)=>nat(a.Judul,b.Judul)],['pakai','Paling banyak dipakai',(a,b)=>(cnt[b.StimulusID]||0)-(cnt[a.StimulusID]||0)]]};
}
function gcPaket(d){
  const jp=jmlPer(d.jadwal,'PaketID'),sm=p=>pj(p.SoalJSON,[]).length?'pilih':pj(p.FilterMateri,[]).length?'materi':'semua';
  return {fields:[
    {k:'mapel',label:'Mata pelajaran',opts:uniqOpts(d.paket,p=>p.MataPelajaran),test:(p,v)=>p.MataPelajaran===v},
    {k:'jenis',label:'Jenis',opts:[['LATIHAN','Latihan'],['SIMULASI','Simulasi ujian']],test:(p,v)=>(p.JenisPaket==='SIMULASI'?'SIMULASI':'LATIHAN')===v},
    {k:'status',label:'Status',opts:SA,test:stOk},
    {k:'pemb',label:'Pembahasan',opts:Object.keys(PEMBAHASAN).map(k=>[k,PEMBAHASAN[k]]),test:(p,v)=>String(p.TampilkanPembahasan||'TIDAK')===v},
    {k:'sumber',label:'Sumber soal',opts:[['semua','Semua soal aktif mapel'],['materi','Filter per materi'],['pilih','Soal dipilih satu per satu']],test:(p,v)=>sm(p)===v},
    {k:'pakai',label:'Pemakaian',opts:[['dipakai','Dipakai jadwal'],['belum','Belum dipakai jadwal']],test:(p,v)=>v==='dipakai'?(jp[p.PaketID]||0)>0:!(jp[p.PaketID]>0)}],
    date:{label:'Dibuat',get:p=>p.DibuatPada,quick:QUICK},
    toggles:[{k:'kom',label:'Pakai komposisi tingkat',test:p=>!!pj(p.KomposisiLevel,null)},{k:'acak',label:'Soal diacak',test:p=>p.AcakSoal==='YA'}],
    sorts:[['new','Terbaru dibuat',tglDesc('DibuatPada')],['az','Nama A–Z',(a,b)=>nat(a.NamaPaket,b.NamaPaket)],['dur','Durasi terlama',(a,b)=>(Number(b.DurasiMenit)||0)-(Number(a.DurasiMenit)||0)]]};
}
function jStat(j){const n=Date.now(),mu=new Date(j.TanggalMulai).getTime(),se=new Date(j.TanggalSelesai).getTime();return se<n?'selesai':String(j.Status)==='NONAKTIF'?'nonaktif':mu>n?'terjadwal':'berlangsung'}
function gcJadwal(d){
  const pk={};(d.paket||[]).forEach(p=>pk[p.PaketID]=p);
  return {fields:[
    {k:'paket',label:'Paket ujian',opts:(d.paket||[]).slice().sort((a,b)=>nat(a.NamaPaket,b.NamaPaket)).map(p=>[p.PaketID,p.NamaPaket]),test:(j,v)=>j.PaketID===v},
    {k:'mapel',label:'Mata pelajaran',opts:uniqOpts(d.paket,p=>p.MataPelajaran),test:(j,v)=>((pk[j.PaketID]||{}).MataPelajaran)===v},
    {k:'stat',label:'Status jadwal',opts:[['berlangsung','Berlangsung'],['terjadwal','Terjadwal'],['selesai','Selesai'],['nonaktif','Nonaktif']],test:(j,v)=>jStat(j)===v},
    {k:'token',label:'Token',opts:[['ada','Memakai token'],['tidak','Tanpa token']],test:(j,v)=>v==='ada'?!!String(j.TokenUjian||'').trim():!String(j.TokenUjian||'').trim()}],
    date:{label:'Mulai',get:j=>j.TanggalMulai,quick:[['Hari ini',0,0],['7 hari ke depan',0,7],['7 hari terakhir',-7,0],['30 hari terakhir',-30,0]]},
    toggles:[],
    sorts:[['new','Mulai terbaru',tglDesc('TanggalMulai')],['old','Mulai terlama',(a,b)=>String(a.TanggalMulai||'').localeCompare(String(b.TanggalMulai||''))],['az','Nama A–Z',(a,b)=>nat(a.NamaJadwal,b.NamaJadwal)]]};
}
function gcGuru(list){
  const mp=[...new Set((list||[]).flatMap(g=>g.mapel||[]))].sort(nat).map(m=>[m,m]);
  return {fields:[
    {k:'mapel',label:'Mata pelajaran',opts:mp,test:(g,v)=>(g.mapel||[]).indexOf(v)>=0},
    {k:'status',label:'Status',opts:SA,test:(g,v)=>String(g.status||'AKTIF')===v}],
    date:null,toggles:[],
    sorts:[['asli','Urutan input',null],['nama','Nama A–Z',(a,b)=>nat(a.nama,b.nama)]]};
}

$('adminContent').addEventListener('change',e=>{
  const t=e.target;if(!t.dataset)return;
  if(t.dataset.gf){gSet(t.dataset.gf,t.dataset.gk,t.value)}
  else if(t.dataset.flt){setFlt(t.dataset.flt,t.value)}
  else if(t.dataset.sel){const k=t.dataset.sel;t.checked?SEL[k].add(t.value):SEL[k].delete(t.value);updateBulk(k)}
  else if(t.dataset.selall){const k=t.dataset.selall,bb=$('lb_'+k);bb.querySelectorAll('input[data-sel]').forEach(x=>{x.checked=t.checked;t.checked?SEL[k].add(x.value):SEL[k].delete(x.value)});updateBulk(k)}
});
$('adminContent').addEventListener('input',e=>{const k=e.target.dataset&&e.target.dataset.search;if(k){state.list[k].q=e.target.value;state.list[k].p=1;paintList(k)}});
$('adminContent').addEventListener('click',async e=>{
  const b=e.target.closest('[data-act],[data-go]');if(!b||b.disabled)return;
  if(b.dataset.go!==undefined){state.list[b.dataset.lk].p=Number(b.dataset.go);paintList(b.dataset.lk);return}
  const act=b.dataset.act,t=b.dataset.t,id=b.dataset.id,T=TBL[t];
  try{
    if(t==='guru'&&(act==='status'||act==='del')){await aksiGuru(act,id,b.dataset.to);return}
    if(t==='siswa'&&act==='edit'){studentDialog(state.adminData.siswa.find(r=>String(r.SiswaID)===id)||null);return}
    if(t==='paket'&&act==='edit'){packageDialog(state.adminData.paket.find(r=>String(r.PaketID)===id)||null);return}
    if(t==='jadwal'&&act==='edit'){scheduleDialog(state.adminData.jadwal.find(r=>String(r.JadwalID)===id)||null);return}
    if(t==='soal'&&act==='edit'){questionDialog(state.adminData.soal.find(r=>String(r.SoalID)===id)||null);return}
    if(act==='edit'){state.edit[t]=state.adminData[T.key].find(r=>String(r[T.id])===id)||null;await adminPage(T.page);window.scrollTo({top:0,behavior:'smooth'})}
    else if(act==='cancel'){state.edit[t]=null;await adminPage(TBL[t].page)}
    else if(act==='status'){
      const rec=state.adminData[T.key].find(r=>String(r[T.id])===id),to=b.dataset.to;
      if(to==='NONAKTIF'&&!await confirmBox('Nonaktifkan data',`Nonaktifkan <b>${esc(T.name(rec))}</b>? Data tetap tersimpan dan bisa diaktifkan lagi.`,'Nonaktifkan',true))return;
      await call('apiSetStatus',state.token,t,id,to);toast(to==='AKTIF'?'Data diaktifkan':'Data dinonaktifkan');await adminPage(T.page,true);
    }
    else if(act==='del'){
      const rec=state.adminData[T.key].find(r=>String(r[T.id])===id);
      if(!await confirmBox('Hapus permanen',`Hapus permanen <b>${esc(T.name(rec))}</b>? Tindakan ini tidak dapat dibatalkan.`,'Hapus',true))return;
      await call('apiDeleteData',state.token,t,id);
      if(state.edit[t]&&String(state.edit[t][T.id])===id)state.edit[t]=null;
      toast('Data dihapus');await adminPage(T.page,true);
    }
    else if(act==='bulk'){
      const k=b.dataset.k,bk=b.dataset.b,S=SEL[k];
      if(bk==='selall'){listFiltered(k).forEach(it=>S.add(String(it.SoalID)));paintList(k);return}
      if(bk==='clear'){S.clear();paintList(k);return}
      const ids=[...S];if(!ids.length)return;
      const label={del:'Hapus permanen',off:'Nonaktifkan',on:'Aktifkan'}[bk];
      const msg=bk==='del'?`Hapus permanen <b>${ids.length}</b> soal terpilih beserta opsi jawabannya? Soal yang sudah dipakai ujian siswa tidak dihapus, tetapi dinonaktifkan. Tindakan ini tidak dapat dibatalkan.`:`${label} <b>${ids.length}</b> soal terpilih?`;
      if(!await confirmBox(label+' soal',msg,label,bk!=='on'))return;
      const tot={hapus:0,nonaktif:0,diubah:0};
      for(let i=0;i<ids.length;i+=200){const r=await call('apiBulkSoal',state.token,bk==='del'?'hapus':bk==='off'?'nonaktif':'aktif',ids.slice(i,i+200));tot.hapus+=r.hapus||0;tot.nonaktif+=r.nonaktif||0;tot.diubah+=r.diubah||0}
      S.clear();
      toast(bk==='del'?`Dihapus ${tot.hapus} soal`+(tot.nonaktif?`, ${tot.nonaktif} dinonaktifkan karena sudah dipakai ujian`:''):`${tot.diubah} soal ${bk==='on'?'diaktifkan':'dinonaktifkan'}`);
      await adminPage('questions',true);
    }
    else if(act==='resetpw'){
      const rec=state.adminData.siswa.find(r=>r.SiswaID===id);
      const pw=await promptBox('Reset password',`Password baru untuk <b>${esc(rec.NamaSiswa)}</b> (${esc(rec.Username)}).<br>Kosongkan untuk dibuat acak (6 karakter). Minimal 6 karakter.`,'Kosongkan = acak','Reset password');
      if(pw===null)return;
      const r=await call('apiResetStudentPassword',state.token,id,pw);
      await alertBox('Password baru berhasil dibuat',`<p>Nama: <b>${esc(r.nama)}</b></p><p>Username: <b>${esc(r.username)}</b></p><p>Password: <b style="font-size:18px;letter-spacing:1px;user-select:all">${esc(r.password)}</b></p><p class="muted">Catat sekarang, password tidak dapat dilihat lagi.</p>`);
    }
    else if(act==='dlakun'){downloadAkun()}
    else if(act==='detail'){await detailHasil(id)}
      else if(act==='resetujian'){
      const rec=((state.hasil||{}).rows||[]).find(r=>r.SesiID===id)||{};
      if(!await confirmBox('Reset ujian',`Reset ujian <b>${esc(rec.namaSiswa||'siswa ini')}</b> (${esc(rec.MataPelajaran||'-')}, nilai ${esc(rec.Nilai??'-')})? Hasil ini dihapus dari rekap dan siswa mengerjakan ulang dari awal.`,'Reset ujian',true))return;
      b.disabled=true;
      try{
        const r=await call('apiResetUjian',state.token,id);
        state.hasilCache={};state.jrCache={};state.dash=null;
        await loadResults(true);
        if(r.jadwalTutup)await alertBox('Ujian direset','Jadwalnya sudah berakhir atau nonaktif. Perpanjang waktu selesai di menu <b>Jadwal Ujian</b> agar siswa bisa mengulang.');
        else toast('Ujian direset. Siswa bisa mulai lagi.');
      }finally{b.disabled=false}
    }
    else if(act==='qtpl'){downloadQuestionTemplate()}
    else if(act==='jadd'){scheduleDialog(null)}
    else if(act==='padd'){packageDialog(null)}
    else if(act==='qadd'){questionDialog(null)}
    else if(act==='qimport'){openQImport()}
    else if(act==='sadd'){studentDialog(null)}
    else if(act==='simport'){openStudentImport()}
    else if(act==='tpl'){downloadTable('template_import_siswa',[['Nama','Username','NISN','NIS','Kelas','JK','Password'],['Contoh Siswa','contoh01','0012345678','1234','VI-A','L','']])}
    else if(act==='gentoken'){b.closest('form').elements.token.value=randomToken()}
    else if(act==='regentoken'){const rec=state.adminData.jadwal.find(r=>r.JadwalID===id);if(!await confirmBox('Buat token baru',`Token lama untuk <b>${esc(rec.NamaJadwal)}</b> tidak berlaku lagi. Siswa yang sudah mulai ujian tidak terpengaruh.`,'Buat token baru'))return;const r=await call('apiRegenToken',state.token,id);toast('Token baru: '+r.token);await adminPage('schedules',true)}
    else if(act==='kartuimport'){printCards(state.importRes.ok.map(x=>({nama:x.nama,username:x.username,password:x.password,kelas:x.kelas,nisn:''})),true)}
  }catch(err){toast(err.message)}
});

/* ---------- Siswa ---------- */
function renderStudents(){
  const d=state.adminData;
  const kelasName=id=>(d.kelas.find(k=>k.KelasID===id)||{}).NamaKelas||'-';
  $('adminContent').innerHTML=pageHead('Data peserta didik','Tambah, ubah, nonaktifkan, dan hapus akun siswa.',`<div class="page-actions"><button type="button" class="btn primary small-btn" data-act="sadd">+ Tambah siswa</button><button type="button" class="btn light small-btn" data-act="simport">Import dari Excel</button></div>`)
  +listPanel('siswa','Daftar siswa',['Nama','NISN','Kelas','Username','Status','Aksi'],d.siswa,s=>[s.NamaSiswa,s.NISN,s.Username,kelasName(s.KelasID)].join(' '),
    s=>[esc(s.NamaSiswa),esc(s.NISN),esc(kelasName(s.KelasID)),esc(s.Username),pillStatus(s.Status),actBtns('siswa',s.SiswaID,s.Status,`<button class="btn light mini" data-act="resetpw" data-id="${esc(s.SiswaID)}">Reset PW</button>`)],
    gOpts('siswa',gcSiswa(d)));
  paintList('siswa');
}
function studentDialog(ed){   // ed = siswa yang diedit, atau null untuk siswa baru. Tampil sebagai dialog.
  const d=state.adminData,v=ed||{};
  const kelas=d.kelas.filter(k=>k.Status!=='NONAKTIF'||k.KelasID===v.KelasID);
  openModal(ed?'Edit siswa':'Tambah siswa',`<form id="studentForm" class="dlg-form"><div class="dlg-scroll form-grid">${kelas.length?'':'<div class="wide notice">Buat data kelas terlebih dahulu sebelum menambah siswa.</div>'}<div><label>Nama lengkap *</label><input name="nama" required value="${esc(v.NamaSiswa||'')}"></div><div><label>Username *</label><input name="username" required value="${esc(v.Username||'')}"></div><div><label>NISN</label><input name="nisn" value="${esc(v.NISN||'')}"></div><div><label>NIS</label><input name="nis" value="${esc(v.NIS||'')}"></div><div><label>Kelas *</label><select name="kelasId" required>${kelas.map(k=>opt(k.KelasID,k.NamaKelas,k.KelasID===v.KelasID)).join('')}</select></div><div><label>Jenis kelamin</label><select name="jk">${opt('','Pilih',!v.JenisKelamin)}${opt('L','L',v.JenisKelamin==='L')}${opt('P','P',v.JenisKelamin==='P')}</select></div><div><label>${ed?'Password baru':'Password awal'}</label><input name="password" placeholder="${ed?'Kosongkan = tidak diubah':'Kosongkan = Siswa123!'}"></div></div><div class="dlg-foot"><button type="button" class="btn light" id="sCancel">Batal</button>${ed?'':'<button type="button" class="btn light" id="sSaveNew">Simpan &amp; tambah lagi</button>'}<button class="btn primary">${ed?'Simpan perubahan':'Simpan siswa'}</button></div></form>`);
  $('modal').classList.add('modal-qdlg','modal-narrow');
  const F=$('studentForm');
  const save=async again=>{
    const x=Object.fromEntries(new FormData(F));if(ed)x.id=ed.SiswaID;
    try{
      const r=await call('apiSaveStudent',state.token,x);
      toast(ed?'Perubahan tersimpan':'Siswa tersimpan. '+(r.defaultPassword?'Password awal: '+r.defaultPassword:''));
      if(again){['nama','username','nisn','nis','password'].forEach(n=>F.elements[n].value='');F.elements.nama.focus();adminPage('students',true)}   // kelas & JK dipertahankan
      else{closeModal();await adminPage('students',true)}
    }catch(err){toast(err.message)}
  };
  F.onsubmit=e=>{e.preventDefault();save(false)};
  const sn=$('sSaveNew');if(sn)sn.onclick=()=>{if(F.reportValidity())save(true)};
  $('sCancel').onclick=closeModal;
}
function importResultHtml(res){return `<div class="info-box"><b>Hasil import:</b> ${res.ok.length} berhasil, ${res.fail.length} gagal.${res.ok.length?`<div class="form-actions"><button type="button" class="btn primary small-btn" data-act="dlakun">Unduh daftar akun (username &amp; password)</button><button type="button" class="btn light small-btn" data-act="kartuimport">Cetak kartu peserta</button></div><p class="tiny muted">Simpan file ini. Password tidak dapat dilihat lagi setelah dialog ditutup.</p>`:``}${res.fail.length?table(['Baris','Nama','Penyebab'],res.fail.map(f=>[f.baris,esc(f.nama||'-'),esc(f.error)])):''}</div>`}
function studentImportPanel(kelas){
  return `<div class="dlg-form"><div class="dlg-scroll"><p class="muted tiny">Baris pertama berisi judul kolom: <b>Nama, Username, NISN, NIS, Kelas, JK, Password</b>. Username kosong = memakai NISN. Password kosong = dibuat acak otomatis. Kolom Kelas diisi nama kelas persis seperti di Data Kelas.</p><div class="form-grid"><div><label>File (.xlsx, .xls, .csv)</label><input type="file" id="importFile" accept=".xlsx,.xls,.csv"></div><div><label>Kelas default (jika kolom Kelas kosong)</label><select id="importKelas">${opt('','- tidak ada -',true)}${kelas.map(k=>opt(k.KelasID,k.NamaKelas,false)).join('')}</select></div></div><div id="importInfo"></div></div><div class="dlg-foot"><button type="button" class="btn light" id="importTpl">Unduh template</button><span style="flex:1"></span><button type="button" class="btn light" id="importClose">Tutup</button><button type="button" class="btn primary" id="importGo" disabled>Mulai import</button></div></div>`;
}
function openStudentImport(){
  state.importRes=null;state.importPrev=null;
  const kelas=state.adminData.kelas.filter(k=>k.Status!=='NONAKTIF');
  openModal('Import siswa dari Excel / CSV',studentImportPanel(kelas));
  $('modal').classList.add('modal-qdlg','modal-narrow');
  $('importTpl').onclick=()=>downloadTable('template_import_siswa',[['Nama','Username','NISN','NIS','Kelas','JK','Password'],['Contoh Siswa','contoh01','0012345678','1234','VI-A','L','']]);
  $('importClose').onclick=closeModal;
  $('importInfo').onclick=e=>{const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
    if(a==='dlakun')downloadAkun();
    else if(a==='kartuimport'&&state.importRes)printCards(state.importRes.ok.map(x=>({nama:x.nama,username:x.username,password:x.password,kelas:x.kelas,nisn:''})),true)};
  bindImport();
}
function bindImport(){
  const f=$('importFile'),go=$('importGo');if(!f)return;
  f.onchange=async()=>{
    state.importPrev=null;go.disabled=true;$('importInfo').innerHTML='';
    if(!f.files[0])return;
    try{
      const rows=await readFileRows(f.files[0]);
      const norm=s=>String(s??'').toLowerCase().replace(/[^a-z]/g,'');
      const alias={nama:'nama',namasiswa:'nama',namalengkap:'nama',username:'username',user:'username',nisn:'nisn',nis:'nis',kelas:'kelas',rombel:'kelas',jk:'jk',jeniskelamin:'jk',gender:'jk',password:'password',katasandi:'password',sandi:'password'};
      const head=(rows[0]||[]).map(h=>alias[norm(h)]||'');
      if(head.indexOf('nama')<0)throw new Error('Kolom "Nama" tidak ditemukan di baris pertama. Gunakan template.');
      const items=[];
      rows.slice(1).forEach((r,i)=>{
        if(!r.some(c=>String(c??'').trim()!==''))return;
        const o={baris:i+2};head.forEach((k,j)=>{if(k)o[k]=String(r[j]??'').trim()});
        if(!o.kelas&&$('importKelas').value)o.kelasId=$('importKelas').value;items.push(o);
      });
      if(!items.length)throw new Error('Tidak ada baris data pada file.');
      state.importPrev=items;go.disabled=false;
      $('importInfo').innerHTML=`<div class="info-box"><b>${items.length} baris</b> siap diimport. Contoh 5 baris pertama:${table(['Baris','Nama','Username','NISN','Kelas','Password'],items.slice(0,5).map(x=>[x.baris,esc(x.nama),esc(x.username||x.nisn||'-'),esc(x.nisn||'-'),esc(x.kelas||(x.kelasId?'(kelas default)':'-')),esc(x.password||'(acak)')]))}</div>`;
    }catch(err){toast(err.message)}
  };
  $('importKelas').onchange=()=>{if(state.importPrev)state.importPrev.forEach(x=>{if(!x.kelas){if($('importKelas').value)x.kelasId=$('importKelas').value;else delete x.kelasId}})};
  go.onclick=async()=>{
    const items=state.importPrev;if(!items||!items.length)return;go.disabled=true;f.disabled=true;
    const res={ok:[],fail:[]},size=10;
    for(let i=0;i<items.length;i+=size){
      $('importInfo').innerHTML=`<div class="info-box">Mengimport... ${Math.min(i+size,items.length)} / ${items.length}<div class="progress"><span style="width:${Math.round(Math.min(i+size,items.length)/items.length*100)}%"></span></div></div>`;
      const chunk=items.slice(i,i+size);
      try{
        const r=await call('apiImportStudents',state.token,chunk);
        r.results.forEach(x=>x.ok?res.ok.push(x):res.fail.push(x));
      }catch(err){chunk.forEach(x=>res.fail.push({baris:x.baris,nama:x.nama,error:err.message}))}
    }
    state.importPrev=null;state.importRes=res;toast(`Import selesai: ${res.ok.length} berhasil, ${res.fail.length} gagal`);$('importInfo').innerHTML=importResultHtml(res);f.disabled=false;f.value='';go.disabled=true;adminPage('students',true);
  };
}
function downloadAkun(){
  const r=state.importRes;if(!r||!r.ok.length)return;
  downloadTable('daftar_akun_siswa',[['Nama','Username','Password','Kelas'],...r.ok.map(x=>[x.nama,x.username,x.password,x.kelas||''])]);
}

/* ---------- Kelas ---------- */
function renderClasses(){
  const d=state.adminData,ed=state.edit.kelas,v=ed||{};
  $('adminContent').innerHTML=pageHead('Data kelas','Buat dan kelola rombongan belajar peserta.')
  +`<div class="panel form-panel"><h3>${formTitle('kelas','kelas')}</h3><form id="classForm" class="form-grid"><div><label>Nama kelas *</label><input name="nama" placeholder="Contoh: VI-A" required value="${esc(v.NamaKelas||'')}"></div><div><label>Tahun ajaran</label><input name="tahun" value="${esc(v.TahunAjaran||state.sekolah.tahunAjaran||'2026/2027')}"></div><div><label>Wali kelas</label><input name="wali" value="${esc(v.WaliKelas||'')}"></div><div class="form-actions"><button class="btn primary">${ed?'Simpan perubahan':'Simpan kelas'}</button>${cancelBtn('kelas')}</div></form></div>`
  +listPanel('kelas','Daftar kelas',['Nama Kelas','Tahun Ajaran','Wali Kelas','Siswa','Status','Aksi'],d.kelas,k=>[k.NamaKelas,k.WaliKelas,k.TahunAjaran].join(' '),
    k=>[esc(k.NamaKelas),esc(k.TahunAjaran),esc(k.WaliKelas),((jmlPer(d.siswa,'KelasID')[k.KelasID])||0)+' siswa',pillStatus(k.Status),actBtns('kelas',k.KelasID,k.Status)],
    gOpts('kelas',gcKelas(d)));
  paintList('kelas');
  $('classForm').onsubmit=async e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target));if(ed)x.id=ed.KelasID;try{await call('apiSaveClass',state.token,x);toast(ed?'Perubahan tersimpan':'Kelas tersimpan');state.edit.kelas=null;adminPage('classes',true)}catch(err){toast(err.message)}};
}

/* ---------- Bank soal ---------- */
const MAPEL_DASAR=['Bahasa Indonesia','Matematika'],KODE=['A','B','C','D','E','F'],MAPEL_BARU='__baru';
/** Daftar mapel: bawaan + semua mapel yang sudah ada di soal/paket/bacaan (mis. Fikih setelah diimpor). */
function mapelList(){if(isGuru())return myMapel().slice();const d=state.adminData||{},s=new Set(MAPEL_DASAR);['soal','paket','stimulus'].forEach(k=>(d[k]||[]).forEach(x=>{const m=String(x.MataPelajaran||'').trim();if(m)s.add(m)}));return [...s]}
function mapelOpts(sel){return mapelList().map(m=>opt(m,m,m===sel)).join('')+(isGuru()?'':opt(MAPEL_BARU,'+ Mapel baru...',false))}
document.addEventListener('change',async e=>{
  const s=e.target;if(!s||s.tagName!=='SELECT'||s.value!==MAPEL_BARU)return;
  let n=(await promptBox('Mata pelajaran baru','Nama mata pelajaran baru (contoh: Fikih)','Nama mata pelajaran','Tambah')||'').replace(/\s+/g,' ').trim();
  n=n.split(' ').map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(' ').slice(0,60);
  if(!n){const f=[...s.options].find(o=>o.value!==MAPEL_BARU);s.value=f?f.value:'';return}
  let o=[...s.options].find(x=>x.value===n);if(!o){o=new Option(n,n);s.add(o,s.options[s.options.length-1])}
  s.value=n;s.dispatchEvent(new Event('change',{bubbles:true}));
});
const TIPE={PG:'Pilihan ganda',PGK:'Pilihan ganda kompleks',BS:'Benar / Salah'};
const LEVEL=['Mudah','Sedang','Sulit'];
function materiOf(soal,mapel){return [...new Set(soal.filter(q=>!mapel||q.MataPelajaran===mapel).map(q=>String(q.Materi||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b))}
function formQuestion(F){
  const E=F.elements,t=E.tipe.value;
  return {mapel:E.mapel.value,tipe:t,materi:E.materi.value,level:E.level.value,stimulusId:E.stimulusId.value,pertanyaan:E.pertanyaan.value,gambar:E.gambar.value,pembahasan:E.pembahasan.value,
    opsi:KODE.map(k=>({kode:k,teks:E['opsi'+k].value,gambar:E['gbr'+k].value,benar:t==='BS'?E['bs'+k].value==='B':E['kunci'+k].checked}))};
}
function renderQuestions(){
  const d=state.adminData;
  const stName=id=>(d.stimulus.find(s=>s.StimulusID===id)||{}).Judul||'';
  $('adminContent').innerHTML=pageHead('Bank soal','Pilihan ganda, pilihan ganda kompleks, dan benar/salah. Rumus ditulis di antara tanda $, misalnya $\\frac{3}{4}$, $2^3$, atau $12 \\times 5$.',`<div class="page-actions"><button type="button" class="btn primary small-btn" data-act="qadd">+ Tambah soal</button><button type="button" class="btn light small-btn" data-act="qimport">Import dari Excel</button><button type="button" class="btn light small-btn" onclick="cetakSoal()">Cetak soal (kertas)</button></div>`)

  +listPanel('soal','Daftar soal',['<input type="checkbox" data-selall="soal" title="Pilih semua di halaman ini">','Mapel / materi','Pertanyaan','Tipe · tingkat','Dibuat','Sumber','Status','Aksi'],d.soal,q=>[q.MataPelajaran,q.TipeSoal,q.Materi,q.Pertanyaan,stName(q.StimulusID)].join(' '),
    q=>{const t=String(q.Pertanyaan||''),tg=ymd(q.DibuatPada),sc=srcSoal(q),lencana=(q.GambarURL?'<span class="pill info">Gambar</span> ':'')+(q.StimulusID?`<span class="pill info">📖 ${esc(stName(q.StimulusID)||'bacaan')}</span>`:'');
      const sm=sc==='imp'?`<span class="pill info">Import ${tg?esc(tglID(tg).replace(/ \d{4}$/,'')):''}</span>`:sc==='manual'?'<span class="pill grey">Manual</span>':'<span class="muted tiny">Data lama</span>';
      return [`<input type="checkbox" data-sel="soal" value="${esc(q.SoalID)}"${SEL.soal.has(String(q.SoalID))?' checked':''}>`,`<div>${esc(q.MataPelajaran)}</div><div class="muted tiny">${esc(q.Materi)}</div>`,(lencana?lencana+'<br>':'')+esc(t.length>110?t.slice(0,110)+'…':t),esc(q.TipeSoal||'PG')+' · '+esc(q.TingkatKesulitan||'Sedang'),tg?esc(tglID(tg)):'-',sm,pillStatus(q.Status),actBtns('soal',q.SoalID,q.Status)]},
    {filterHtml:soalFilterHtml(d.soal),pred:soalPred,sortFn:soalSort,isFilt:soalIsFilt,afterPaint:paintSoalAct});
  paintList('soal');
}

function questionDialog(ed){   // ed = soal yang diedit, atau null untuk soal baru. Tampil sebagai dialog.
  const d=state.adminData,v=ed||{};
  const tipe=v.TipeSoal||'PG',mapel=v.MataPelajaran||MAPEL_DASAR[0];
  const ops=ed?d.opsi.filter(o=>o.SoalID===ed.SoalID):[];
  const exOpt=ops.some(o=>['E','F'].includes(String(o.KodeOpsi).toUpperCase())&&(o.TeksOpsi||o.GambarURL));   // E/F tampil otomatis bila sudah terisi
  const op=k=>ops.find(o=>String(o.KodeOpsi).toUpperCase()===k)||{};
  openModal(ed?'Edit soal':'Tambah soal',`<form id="questionForm" class="dlg-form" data-tipe="${tipe}"><div class="dlg-scroll form-grid">
    <div><label>Mata pelajaran *</label><select name="mapel">${mapelOpts(mapel)}</select></div>
    <div><label>Tipe soal *</label><select name="tipe">${Object.keys(TIPE).map(k=>opt(k,TIPE[k],k===tipe)).join('')}</select></div>
    <div><label>Materi</label><input name="materi" list="materiList" placeholder="Contoh: Pecahan" value="${esc(v.Materi||'')}"><datalist id="materiList">${materiOf(d.soal).map(m=>`<option value="${esc(m)}">`).join('')}</datalist></div>
    <div><label>Tingkat kesulitan</label><select name="level">${LEVEL.map(l=>opt(l,l,l===(v.TingkatKesulitan||'Sedang'))).join('')}</select></div>
    <div class="wide"><label>Teks bacaan (opsional)</label><select name="stimulusId"></select><p class="tiny muted field-note">Satu bacaan bisa dipakai beberapa soal. Kelola di menu Teks Bacaan.</p></div>
    <div class="wide"><label>Pertanyaan *</label><textarea name="pertanyaan" rows="3" required>${esc(v.Pertanyaan||'')}</textarea></div>
    <div class="wide"><label>URL gambar soal (opsional)</label><input name="gambar" placeholder="https://... (link Google Drive juga bisa)" value="${esc(v.GambarURL||'')}"></div>
    <div class="wide"><label id="optLabel"></label><div class="opt-rows${exOpt?' show-extra':''}">${KODE.map(k=>{const o=op(k),on=o.IsKunci==='YA';return `<div class="opt-row${k==='E'||k==='F'?' opt-extra':''}"><span class="opt-code">${k}</span><input name="opsi${k}" placeholder="Teks ${k}" value="${esc(o.TeksOpsi||'')}"><input name="gbr${k}" placeholder="URL gambar (opsional)" value="${esc(o.GambarURL||'')}"><label class="key-chk"><input type="checkbox" name="kunci${k}" ${on?'checked':''}> Kunci</label><select name="bs${k}" class="key-bs">${opt('B','Benar',on)}${opt('S','Salah',!on)}</select></div>`}).join('')}</div>${exOpt?'':'<button type="button" class="btn light small-btn" id="optMore" style="margin-top:8px">+ Tambah opsi (E, F)</button>'}</div>
    <div class="wide"><label>Pembahasan (opsional)</label><textarea name="pembahasan" rows="2">${esc(v.Pembahasan||'')}</textarea></div>
    <div class="wide"><label>Pratinjau tampilan siswa</label><div id="qPreview" class="q-preview"></div></div>
    </div><div class="dlg-foot"><button type="button" class="btn light" id="qCancel">Batal</button>${ed?'':'<button type="button" class="btn light" id="qSaveNew">Simpan &amp; tambah lagi</button>'}<button class="btn primary">${ed?'Simpan perubahan':'Simpan soal'}</button></div></form>`);
  $('modal').classList.add('modal-qdlg');
  const F=$('questionForm'),E=F.elements;
  const fillStim=()=>{const m=E.mapel.value,cur=E.stimulusId.value||v.StimulusID||'';E.stimulusId.innerHTML=opt('','- tanpa bacaan -',!cur)+d.stimulus.filter(s=>s.MataPelajaran===m&&(s.Status!=='NONAKTIF'||s.StimulusID===cur)).map(s=>opt(s.StimulusID,s.Judul,s.StimulusID===cur)).join('')};
  const preview=()=>{
    const x=formQuestion(F),s=d.stimulus.find(z=>z.StimulusID===x.stimulusId);
    const opts=x.opsi.filter(o=>String(o.teks).trim()||String(o.gambar).trim());
    $('qPreview').innerHTML=(s?`<div class="stimulus"><div class="stim-title">📖 ${esc(s.Judul)}</div><div class="stim-text">${esc(s.Teks)}</div>${img(s.GambarURL)}</div>`:'')
      +`<div class="question-text">${esc(x.pertanyaan||'(pertanyaan)')}</div>${img(x.gambar,'question-image')}`
      +(x.tipe==='BS'?opts.map(o=>`<div class="bs-row"><span class="bs-text">${esc(o.teks)}${img(o.gambar,'opt-img-v')}</span><span class="pill ${o.benar?'':'off'}">${o.benar?'Benar':'Salah'}</span></div>`).join('')
        :opts.map(o=>`<div class="option ${o.benar?'selected':''}"><span class="option-key">${o.kode}</span><span>${esc(o.teks)}${img(o.gambar,'opt-img-v')}</span></div>`).join(''));
    math($('qPreview'));
  };
  const setTipe=()=>{const t=E.tipe.value;F.dataset.tipe=t;$('optLabel').textContent=t==='BS'?'Pernyataan (minimal 1) — tentukan Benar/Salah tiap pernyataan':t==='PGK'?'Opsi jawaban (minimal 2) — centang SEMUA jawaban yang benar':'Opsi jawaban (minimal 2) — centang SATU kunci jawaban';
    if(t==='PG'){const on=KODE.filter(k=>E['kunci'+k].checked);on.slice(1).forEach(k=>E['kunci'+k].checked=false)}preview()};
  fillStim();setTipe();
  const om=$('optMore');if(om)om.onclick=()=>{F.querySelector('.opt-rows').classList.add('show-extra');om.remove();E.opsiE.focus()};
  E.mapel.addEventListener('change',fillStim);E.tipe.addEventListener('change',setTipe);
  F.addEventListener('change',e=>{if(E.tipe.value==='PG'&&e.target.type==='checkbox'&&e.target.checked)KODE.forEach(k=>{if('kunci'+k!==e.target.name)E['kunci'+k].checked=false});preview()});
  F.addEventListener('input',debounce(preview,300));
  const save=async again=>{
    const x=formQuestion(F);if(ed)x.id=ed.SoalID;
    try{
      await call('apiSaveQuestion',state.token,x);
      toast(ed?'Perubahan tersimpan':'Soal berhasil disimpan');
      if(again){   // kosongkan isian soal, pertahankan mapel/tipe/materi/bacaan agar bisa langsung input berikutnya
        E.pertanyaan.value='';E.gambar.value='';E.pembahasan.value='';
        KODE.forEach(k=>{E['opsi'+k].value='';E['gbr'+k].value='';E['kunci'+k].checked=false;if(E['bs'+k])E['bs'+k].value='S'});
        preview();$('modalBody').querySelector('.dlg-scroll').scrollTop=0;E.pertanyaan.focus();adminPage('questions',true);
      }else{closeModal();await adminPage('questions',true)}
    }catch(err){toast(err.message)}
  };
  F.onsubmit=e=>{e.preventDefault();save(false)};
  const sn=$('qSaveNew');if(sn)sn.onclick=()=>{if(F.reportValidity())save(true)};
  $('qCancel').onclick=closeModal;
}

/* ---------- Import soal ---------- */
const QTPL_HEAD=['Mapel','Materi','Tipe','Bacaan','Teks Bacaan','Pertanyaan','Gambar','A','B','C','D','E','F','Kunci','Level','Pembahasan'];
function qImportResultHtml(res){return `<div class="info-box"><b>Hasil import:</b> ${res.ok} soal berhasil${res.bacaan?`, ${res.bacaan} bacaan baru`:''}, ${res.fail.length} gagal.${res.fail.length?table(['Baris','Pertanyaan','Penyebab'],res.fail.map(f=>[f.baris,esc(f.pertanyaan||'-'),esc(f.error)])):''}</div>`}
function questionImportPanel(){
  return `<div class="dlg-form"><div class="dlg-scroll">
  <p class="muted tiny">Kolom: <b>${QTPL_HEAD.join(', ')}</b>. Kolom gambar opsi opsional: <b>Gambar A</b> … <b>Gambar F</b>.</p>
  <ul class="tiny muted import-help"><li><b>Tipe</b>: PG, PGK (pilihan ganda kompleks), atau BS (benar/salah). Kosong = PG.</li><li><b>Kunci</b>: PG → satu huruf (C). PGK → beberapa huruf (A,C). BS → B/S berurutan sesuai pernyataan A, B, C… (B,S,B).</li><li><b>Bacaan</b>: judul teks bacaan. Isi <b>Teks Bacaan</b> cukup di baris pertama; baris berikutnya dengan judul yang sama memakai bacaan itu. Judul yang sudah ada di menu Teks Bacaan langsung dipakai.</li><li>Rumus ditulis di antara tanda $, misalnya $\\frac{1}{2}$.</li></ul>
  <div class="form-grid"><div><label>File (.xlsx, .xls, .csv)</label><input type="file" id="qImportFile" accept=".xlsx,.xls,.csv"></div><div><label>Mapel default (jika kolom Mapel kosong)</label><select id="qImportMapel">${opt('','- tidak ada -',true)}${mapelOpts('')}</select></div></div>
  <div id="qImportInfo"></div></div>
  <div class="dlg-foot"><button type="button" class="btn light" id="qTplBtn">Unduh template</button><span style="flex:1"></span><button type="button" class="btn light" id="qImportClose">Tutup</button><button type="button" class="btn primary" id="qImportGo" disabled>Mulai import</button></div></div>`;
}
function openQImport(){
  state.qImportRes=null;state.qImportPrev=null;
  openModal('Import soal dari Excel / CSV',questionImportPanel());
  $('modal').classList.add('modal-qdlg','modal-narrow');
  $('qTplBtn').onclick=downloadQuestionTemplate;$('qImportClose').onclick=closeModal;
  bindQuestionImport();
}
function downloadQuestionTemplate(){
  downloadTable('template_import_soal',[QTPL_HEAD,
    ['Matematika','Pecahan','PG','','','Hasil dari $\\frac{1}{2}+\\frac{1}{4}$ adalah ...','','$\\frac{3}{4}$','$\\frac{2}{6}$','$\\frac{1}{6}$','$\\frac{2}{4}$','','','A','Sedang','Samakan penyebut: $\\frac{2}{4}+\\frac{1}{4}=\\frac{3}{4}$'],
    ['Matematika','Bilangan prima','PGK','','','Manakah yang merupakan bilangan prima?','','2','4','7','9','','','A,C','Sedang','2 dan 7 hanya habis dibagi 1 dan dirinya sendiri.'],
    ['Bahasa Indonesia','Ide pokok','PG','Kebun Sekolah','Setiap pagi siswa kelas 6 bergantian menyiram tanaman di kebun sekolah. Mereka menanam cabai, tomat, dan sawi. Hasil panennya dijual di koperasi sekolah.','Ide pokok bacaan tersebut adalah ...','','Siswa menjual sayur','Siswa merawat kebun sekolah','Koperasi sekolah ramai','Tanaman tumbuh subur','','','B','Mudah',''],
    ['Bahasa Indonesia','Informasi bacaan','BS','Kebun Sekolah','','Tentukan benar atau salah pernyataan berikut sesuai bacaan.','','Siswa menyiram tanaman setiap pagi.','Kebun sekolah ditanami padi.','Hasil panen dijual di koperasi sekolah.','','','','B,S,B','Sedang','']
  ]);
}
function bindQuestionImport(){
  const f=$('qImportFile'),go=$('qImportGo');if(!f)return;
  f.onchange=async()=>{
    state.qImportPrev=null;go.disabled=true;$('qImportInfo').innerHTML='';
    if(!f.files[0])return;
    try{
      const rows=await readFileRows(f.files[0]);
      const norm=s=>String(s??'').toLowerCase().replace(/[^a-z]/g,'');
      const alias={mapel:'mapel',matapelajaran:'mapel',materi:'materi',topik:'materi',tipe:'tipe',tipesoal:'tipe',jenis:'tipe',bacaan:'bacaan',judulbacaan:'bacaan',stimulus:'bacaan',teksbacaan:'teksBacaan',isibacaan:'teksBacaan',pertanyaan:'pertanyaan',soal:'pertanyaan',gambar:'gambar',gambarsoal:'gambar',gambarurl:'gambar',kunci:'kunci',kuncijawaban:'kunci',jawaban:'kunci',level:'level',tingkatkesulitan:'level',kesulitan:'level',pembahasan:'pembahasan'};
      KODE.forEach(k=>{const l=k.toLowerCase();alias[l]='o'+k;alias['opsi'+l]='o'+k;alias['pilihan'+l]='o'+k;alias['pernyataan'+l]='o'+k;alias['gambar'+l]='g'+k;alias['gambaropsi'+l]='g'+k});
      const head=(rows[0]||[]).map(h=>alias[norm(h)]||'');
      if(head.indexOf('pertanyaan')<0)throw new Error('Kolom "Pertanyaan" tidak ditemukan di baris pertama. Gunakan template.');
      if(head.indexOf('kunci')<0)throw new Error('Kolom "Kunci" tidak ditemukan di baris pertama. Gunakan template.');
      const defMapel=$('qImportMapel').value,items=[];
      rows.slice(1).forEach((r,i)=>{
        if(!r.some(c=>String(c??'').trim()!==''))return;
        const o={baris:i+2,opsi:[]},g={},t={};
        head.forEach((k,j)=>{if(!k)return;const val=String(r[j]??'').trim();if(k[0]==='o'&&k.length===2)t[k[1]]=val;else if(k[0]==='g'&&k.length===2)g[k[1]]=val;else o[k]=val});
        KODE.forEach(k=>{if(t[k]||g[k])o.opsi.push({kode:k,teks:t[k]||'',gambar:g[k]||''})});
        if(!o.mapel)o.mapel=defMapel;
        items.push(o);
      });
      if(!items.length)throw new Error('Tidak ada baris data pada file.');
      state.qImportPrev=items;go.disabled=false;
      $('qImportInfo').innerHTML=`<div class="info-box"><b>${items.length} soal</b> siap diimport. Contoh 5 baris pertama:${table(['Baris','Mapel','Tipe','Bacaan','Pertanyaan','Opsi','Kunci'],items.slice(0,5).map(x=>[x.baris,esc(x.mapel||'-'),esc(x.tipe||'PG'),esc(x.bacaan||'-'),esc(String(x.pertanyaan||'').slice(0,80)),x.opsi.length,esc(x.kunci||'-')]))}</div>`;
    }catch(err){toast(err.message)}
  };
  $('qImportMapel').onchange=()=>{if(state.qImportPrev)toast('Pilih file ulang agar mapel default diterapkan.')};
  go.onclick=async()=>{
    const items=state.qImportPrev;if(!items||!items.length)return;go.disabled=true;f.disabled=true;
    const res={ok:0,bacaan:0,fail:[]},size=20,batch='IMP-'+new Date().toISOString().replace(/[^0-9]/g,'').slice(0,14);
    for(let i=0;i<items.length;i+=size){
      $('qImportInfo').innerHTML=`<div class="info-box">Mengimport... ${Math.min(i+size,items.length)} / ${items.length}<div class="progress"><span style="width:${Math.round(Math.min(i+size,items.length)/items.length*100)}%"></span></div></div>`;
      const chunk=items.slice(i,i+size);
      try{const r=await call('apiImportQuestions',state.token,chunk,batch);res.ok+=r.berhasil;res.bacaan+=r.bacaanBaru||0;r.results.forEach(x=>{if(!x.ok)res.fail.push(x)})}
      catch(err){chunk.forEach(x=>res.fail.push({baris:x.baris,pertanyaan:String(x.pertanyaan||'').slice(0,60),error:err.message}))}
    }
    state.qImportPrev=null;state.qImportRes=res;toast(`Import selesai: ${res.ok} berhasil, ${res.fail.length} gagal`);$('qImportInfo').innerHTML=qImportResultHtml(res);f.disabled=false;f.value='';go.disabled=true;adminPage('questions',true);
  };
}

/* ---------- Teks bacaan (stimulus) ---------- */
function renderStimulus(){
  const d=state.adminData,ed=state.edit.stimulus,v=ed||{};
  const cnt={};d.soal.forEach(q=>{if(q.StimulusID)cnt[q.StimulusID]=(cnt[q.StimulusID]||0)+1});
  $('adminContent').innerHTML=pageHead('Teks bacaan','Bacaan (stimulus) yang dipakai beberapa soal sekaligus. Saat ujian, soal dengan bacaan yang sama selalu tampil berurutan.')
  +`<div class="panel form-panel"><h3>${formTitle('stimulus','teks bacaan')}</h3><form id="stimForm" class="form-grid">
    <div><label>Mata pelajaran *</label><select name="mapel">${mapelOpts(v.MataPelajaran||MAPEL_DASAR[0])}</select></div>
    <div><label>Judul bacaan *</label><input name="judul" required placeholder="Contoh: Kebun Sekolah" value="${esc(v.Judul||'')}"></div>
    <div class="wide"><label>Teks bacaan</label><textarea name="teks" rows="9">${esc(v.Teks||'')}</textarea></div>
    <div class="wide"><label>URL gambar / tabel / grafik (opsional)</label><input name="gambar" placeholder="https://..." value="${esc(v.GambarURL||'')}"></div>
    <div class="form-actions"><button class="btn primary">${ed?'Simpan perubahan':'Simpan bacaan'}</button>${cancelBtn('stimulus')}</div></form></div>`
  +listPanel('stimulus','Daftar bacaan',['Judul','Mapel','Cuplikan','Dipakai','Status','Aksi'],d.stimulus,s=>[s.Judul,s.MataPelajaran,s.Teks].join(' '),
    s=>{const t=String(s.Teks||'');return [esc(s.Judul),esc(s.MataPelajaran),esc(t.length>90?t.slice(0,90)+'…':t),(cnt[s.StimulusID]||0)+' soal',pillStatus(s.Status),actBtns('stimulus',s.StimulusID,s.Status)]},
    gOpts('stimulus',gcStimulus(d,cnt)));
  paintList('stimulus');
  $('stimForm').onsubmit=async e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target));if(ed)x.id=ed.StimulusID;try{await call('apiSaveStimulus',state.token,x);toast(ed?'Perubahan tersimpan':'Bacaan tersimpan');state.edit.stimulus=null;adminPage('stimulus',true)}catch(err){toast(err.message)}};
}

/* ---------- Paket ---------- */
const PEMBAHASAN={TIDAK:'Tidak ditampilkan',SETELAH_JADWAL:'Setelah jadwal berakhir',LANGSUNG:'Langsung setelah selesai'};
function renderPackages(){
  const d=state.adminData;
  const komTeks=p=>{const k=pj(p.KomposisiLevel,null);return k?`<br><small class="muted">${LEVEL.map(l=>l+' '+(k[l]||0)).join(' · ')}</small>`:''};
  const sumber=p=>{const s=pj(p.SoalJSON,[]),m=pj(p.FilterMateri,[]);return s.length?s.length+' soal dipilih':m.length?'Materi: '+m.join(', '):'Semua soal aktif'};
  $('adminContent').innerHTML=pageHead('Paket ujian','Kelompokkan soal menjadi latihan atau simulasi TKA.',`<div class="page-actions"><button type="button" class="btn primary small-btn" data-act="padd">+ Tambah paket</button></div>`)
  +listPanel('paket','Daftar paket',['Nama Paket','Jenis','Mapel','Durasi','Jumlah Soal','Sumber Soal','Pembahasan','Status','Aksi'],d.paket,p=>[p.NamaPaket,p.JenisPaket,p.MataPelajaran].join(' '),
    p=>[esc(p.NamaPaket),esc(p.JenisPaket),esc(p.MataPelajaran),p.DurasiMenit+' mnt',(p.JumlahSoal>0?esc(p.JumlahSoal):'Semua')+komTeks(p),esc(sumber(p)),esc(PEMBAHASAN[p.TampilkanPembahasan]||PEMBAHASAN.TIDAK),pillStatus(p.Status),actBtns('paket',p.PaketID,p.Status)],
    gOpts('paket',gcPaket(d)));
  paintList('paket');
}
function packageDialog(ed){   // ed = paket yang diedit, atau null untuk paket baru. Tampil sebagai dialog.
  const d=state.adminData,v=ed||{};
  const yn=(name,cur)=>`<select name="${name}">${opt('true','Ya',cur)}${opt('','Tidak',!cur)}</select>`;
  const sel=pj(v.SoalJSON,[]),mat=pj(v.FilterMateri,[]);
  state.pkg={mode:sel.length?'pilih':mat.length?'materi':'semua',pick:sel.slice(),materi:mat.slice(),manual:pj(v.KomposisiLevel,null)?'0':null};
  const kom=pj(v.KomposisiLevel,null)||{};
  openModal(ed?'Edit paket':'Tambah paket',
  `<form id="packageForm" class="dlg-form"><div class="dlg-scroll form-grid"><div><label>Nama paket *</label><input name="nama" required value="${esc(v.NamaPaket||'')}"></div><div><label>Jenis</label><select name="jenis">${opt('LATIHAN','Latihan',v.JenisPaket!=='SIMULASI')}${opt('SIMULASI','Simulasi ujian',v.JenisPaket==='SIMULASI')}</select></div><div><label>Mata pelajaran *</label><select name="mapel">${mapelOpts(v.MataPelajaran||MAPEL_DASAR[0])}</select></div><div><label>Durasi (menit)</label><input name="durasi" type="number" min="1" value="${esc(v.DurasiMenit||60)}"></div><div><label>Jumlah soal (0 = semua)</label><input name="jumlah" type="number" min="0" value="${esc(v.JumlahSoal||0)}"></div><div><label>Acak soal</label>${yn('acak',ed?v.AcakSoal==='YA':true)}</div><div><label>Acak opsi</label>${yn('acakOpsi',ed?v.AcakOpsi==='YA':true)}</div><div><label>Tampilkan nilai ke siswa</label>${yn('tampil',ed?v.TampilkanHasil==='YA':true)}</div><div><label>Pembahasan untuk siswa</label><select name="pembahasan">${Object.keys(PEMBAHASAN).map(k=>opt(k,PEMBAHASAN[k],k===(v.TampilkanPembahasan||'TIDAK'))).join('')}</select></div>
    <div><label>Sumber soal</label><select name="mode">${opt('semua','Semua soal aktif mapel ini',state.pkg.mode==='semua')}${opt('materi','Filter per materi',state.pkg.mode==='materi')}${opt('pilih','Pilih soal satu per satu',state.pkg.mode==='pilih')}</select></div>
    <div class="wide" id="pkgSource"></div>
    <div class="wide"><label>Komposisi tingkat kesulitan (opsional)</label><div class="form-grid">${LEVEL.map(l=>`<div><label>${l} <small class="muted" id="komAda${l}"></small></label><input name="kom${l}" type="number" min="0" step="1" value="${esc(kom[l]||0)}"></div>`).join('')}</div><p class="tiny muted field-note">Isi agar setiap siswa mendapat jumlah soal Mudah, Sedang, dan Sulit yang sama. Jumlah soal dihitung otomatis. Isi 0 semua untuk acak biasa.</p><p class="tiny"><b id="komInfo"></b></p></div>
    <div class="wide"><label>Deskripsi</label><textarea name="deskripsi">${esc(v.Deskripsi||'')}</textarea></div></div><div class="dlg-foot"><button type="button" class="btn light" id="pCancel">Batal</button><button class="btn primary">${ed?'Simpan perubahan':'Simpan paket'}</button></div></form>`);
  $('modal').classList.add('modal-qdlg');
  $('pCancel').onclick=closeModal;
  const F=$('packageForm'),E=F.elements;
  E.mode.onchange=()=>{state.pkg.mode=E.mode.value;paintPkgSource()};
  E.mapel.onchange=paintPkgSource;
  E.jumlah.oninput=pkgCount;
  E.acak.onchange=pkgCount;
  LEVEL.forEach(l=>E['kom'+l].oninput=pkgCount);
  paintPkgSource();
  F.onsubmit=async e=>{e.preventDefault();const P=state.pkg;
    if(P.mode==='materi'&&!P.materi.length){toast('Centang minimal satu materi.');return}
    if(P.mode==='pilih'&&!P.pick.length){toast('Pilih minimal satu soal.');return}
    const K=komInput(),kurang=komKurang(K);
    if(LEVEL.some(l=>K[l]<0||!Number.isInteger(K[l]))){toast('Komposisi harus bilangan bulat 0 atau lebih.');return}
    if(kurang.length){toast('Soal tidak cukup: '+kurang.join('; '));return}
    const x={komposisi:K,nama:E.nama.value,jenis:E.jenis.value,mapel:E.mapel.value,durasi:E.durasi.value,jumlah:E.jumlah.value,acak:E.acak.value==='true',acakOpsi:E.acakOpsi.value==='true',tampil:E.tampil.value==='true',pembahasan:E.pembahasan.value,deskripsi:E.deskripsi.value,
      materi:P.mode==='materi'?P.materi:[],soal:P.mode==='pilih'?P.pick:[]};
    if(ed)x.id=ed.PaketID;try{const r=await call('apiSavePackage',state.token,x);toast(komTotal(K)&&!(r&&r.komposisi)?'Paket tersimpan, tetapi komposisi diabaikan. Perbarui Code.gs lalu deploy versi baru.':ed?'Perubahan tersimpan':'Paket tersimpan');closeModal();adminPage('packages',true)}catch(err){toast(err.message)}};
}
function pkgQuestions(){const F=$('packageForm');const m=F.elements.mapel.value;return state.adminData.soal.filter(q=>q.MataPelajaran===m)}
/* Soal aktif sesuai sumber yang sedang dipilih di form paket */
function pkgPool(){
  const P=state.pkg,qs=pkgQuestions().filter(q=>q.Status!=='NONAKTIF');
  return P.mode==='materi'?qs.filter(q=>P.materi.includes(String(q.Materi||'').trim())):P.mode==='pilih'?qs.filter(q=>P.pick.includes(q.SoalID)):qs;
}
function levelSoal(q){const s=String(q.TingkatKesulitan||'').trim().toLowerCase();return s==='mudah'?'Mudah':(s==='sulit'||s==='sukar')?'Sulit':'Sedang'}
function komInput(){const E=$('packageForm').elements,o={};LEVEL.forEach(l=>o[l]=Number(E['kom'+l].value||0));return o}
function komTotal(k){return LEVEL.reduce((a,l)=>a+k[l],0)}
function komAda(){const o={};LEVEL.forEach(l=>o[l]=0);pkgPool().forEach(q=>o[levelSoal(q)]++);return o}
function komKurang(k){const a=komAda();return LEVEL.filter(l=>k[l]>a[l]).map(l=>`${l} diminta ${k[l]}, tersedia ${a[l]}`)}
function pkgCount(){
  const P=state.pkg,F=$('packageForm');if(!F)return;
  const E=F.elements,K=komInput(),total=komTotal(K),ada=komAda();
  if(total){if(P.manual===null)P.manual=E.jumlah.value;E.jumlah.value=total}
  else if(P.manual!==null){E.jumlah.value=P.manual;P.manual=null}
  E.jumlah.readOnly=!!total;
  LEVEL.forEach(l=>$('komAda'+l).textContent=`(tersedia ${ada[l]})`);
  const kurang=komKurang(K);
  $('komInfo').textContent=!total?'':kurang.length?'⚠ Soal tidak cukup: '+kurang.join('; '):`Total ${total} soal per siswa.`+(E.acak.value==='true'?'':' Pilih "Acak soal: Ya" agar soal tiap siswa berbeda.');
  const el=$('pkCount');if(!el)return;
  const n=pkgPool().length,j=Number(E.jumlah.value)||0;
  el.textContent=(P.mode==='pilih'?n+' soal dipilih':n+' soal aktif cocok')+(j>0?` · tiap siswa mendapat ${Math.min(j,n)} soal`:'')+(j>n?` (jumlah soal ${j} melebihi soal yang tersedia)`:'');
}
function paintPkgSource(){
  const P=state.pkg,box=$('pkgSource');if(!box)return;
  const all=pkgQuestions(),ids=new Set(all.map(q=>q.SoalID));P.pick=P.pick.filter(id=>ids.has(id));
  const qs=all.filter(q=>q.Status!=='NONAKTIF'),mats=materiOf(qs);
  if(P.mode==='semua'){box.innerHTML=`<p class="tiny muted field-note">Semua soal aktif mata pelajaran ini dipakai. <b id="pkCount"></b></p>`;pkgCount();return}
  if(P.mode==='materi'){
    P.materi=P.materi.filter(m=>mats.includes(m));
    box.innerHTML=mats.length?`<label>Pilih materi</label><div class="chips">${mats.map(x=>`<label class="chip"><input type="checkbox" data-mat="${esc(x)}" ${P.materi.includes(x)?'checked':''}> ${esc(x)} <small>(${qs.filter(q=>String(q.Materi||'').trim()===x).length})</small></label>`).join('')}</div><p class="tiny"><b id="pkCount"></b></p>`:'<div class="notice">Belum ada soal aktif dengan kolom Materi terisi untuk mata pelajaran ini.</div>';
    box.onchange=e=>{const m=e.target.dataset.mat;if(m===undefined)return;P.materi=e.target.checked?[...new Set([...P.materi,m])]:P.materi.filter(x=>x!==m);pkgCount()};
    pkgCount();return;
  }
  const stName=id=>(state.adminData.stimulus||[]).find(s=>s.StimulusID===id);
  box.innerHTML=`<label>Pilih soal</label><div class="picker-bar"><select id="pkFm">${opt('','Semua materi',true)}${mats.map(x=>opt(x,x,false)).join('')}</select><input id="pkQ" placeholder="Cari teks soal..."><button type="button" class="btn light small-btn" id="pkAll">Centang yang tampil</button><button type="button" class="btn light small-btn" id="pkNone">Kosongkan</button></div><p class="tiny"><b id="pkCount"></b></p>
    <div class="picker">${qs.length?qs.map(q=>{const st=q.StimulusID&&stName(q.StimulusID);return `<label class="pick-row" data-mat="${esc(String(q.Materi||'').trim())}" data-text="${esc([q.Pertanyaan,q.Materi,st?st.Judul:''].join(' ').toLowerCase())}"><input type="checkbox" data-pick="${esc(q.SoalID)}" ${P.pick.includes(q.SoalID)?'checked':''}><span class="pill">${esc(q.TipeSoal||'PG')}</span><span class="pick-mat">${esc(q.Materi||'-')}</span><span class="pick-q">${st?`<span class="pill info">📖 ${esc(st.Judul)}</span> `:''}${esc(String(q.Pertanyaan||'').slice(0,160))}</span></label>`}).join(''):'<div class="empty">Belum ada soal aktif untuk mata pelajaran ini.</div>'}</div>`;
  const filt=()=>{const m=$('pkFm').value,t=$('pkQ').value.trim().toLowerCase();box.querySelectorAll('.pick-row').forEach(r=>r.classList.toggle('hidden',!!((m&&r.dataset.mat!==m)||(t&&!r.dataset.text.includes(t)))))};
  $('pkFm').onchange=filt;$('pkQ').oninput=filt;
  box.onchange=e=>{const id=e.target.dataset.pick;if(id===undefined)return;P.pick=e.target.checked?[...new Set([...P.pick,id])]:P.pick.filter(x=>x!==id);pkgCount()};
  const setVisible=on=>{box.querySelectorAll('.pick-row:not(.hidden) input[data-pick]').forEach(c=>{c.checked=on;const id=c.dataset.pick;P.pick=on?[...new Set([...P.pick,id])]:P.pick.filter(x=>x!==id)});pkgCount()};
  $('pkAll').onclick=()=>setVisible(true);$('pkNone').onclick=()=>{P.pick=[];box.querySelectorAll('input[data-pick]').forEach(c=>c.checked=false);pkgCount()};
  pkgCount();
}

/* ---------- Jadwal ---------- */
function renderSchedules(){
  const d=state.adminData;
  const pName=id=>(d.paket.find(p=>p.PaketID===id)||{}).NamaPaket||'-';
  $('adminContent').innerHTML=pageHead('Jadwal ujian','Tentukan rentang waktu peserta dapat memulai ujian.',`<div class="page-actions"><button type="button" class="btn primary small-btn" data-act="jadd">+ Tambah jadwal</button></div>`)
  +listPanel('jadwal','Daftar jadwal',['Nama Jadwal','Paket','Mulai','Selesai','Token','Status','Aksi'],d.jadwal,j=>[j.NamaJadwal,pName(j.PaketID)].join(' '),
    j=>[esc(j.NamaJadwal),esc(pName(j.PaketID)),dateText(j.TanggalMulai),dateText(j.TanggalSelesai),esc(j.TokenUjian||'-'),pillJadwal(j),actBtns('jadwal',j.JadwalID,j.Status,`<button class="btn light mini" data-act="regentoken" data-id="${esc(j.JadwalID)}">Token baru</button>`)],
    gOpts('jadwal',gcJadwal(d)));
  paintList('jadwal');
}
function scheduleDialog(ed){   // ed = jadwal yang diedit, atau null untuk jadwal baru. Tampil sebagai dialog.
  const d=state.adminData,v=ed||{};
  const paket=d.paket.filter(p=>p.Status!=='NONAKTIF'||p.PaketID===v.PaketID);
  openModal(ed?'Edit jadwal':'Tambah jadwal',`<form id="scheduleForm" class="dlg-form"><div class="dlg-scroll form-grid">${paket.length?'':'<div class="wide notice">Buat paket ujian terlebih dahulu.</div>'}<div><label>Paket ujian *</label><select name="paketId" required>${paket.map(p=>opt(p.PaketID,p.NamaPaket,p.PaketID===v.PaketID)).join('')}</select></div><div><label>Nama jadwal *</label><input name="nama" required placeholder="Contoh: Simulasi TKA Gelombang 1" value="${esc(v.NamaJadwal||'')}"></div><div><label>Mulai *</label><input name="mulai" type="datetime-local" required value="${ed?toLocalInput(v.TanggalMulai):''}"></div><div><label>Selesai *</label><input name="selesai" type="datetime-local" required value="${ed?toLocalInput(v.TanggalSelesai):''}"></div><div class="wide"><label>Token (opsional)</label><div class="inline-field"><input name="token" value="${esc(ed?(v.TokenUjian||''):randomToken())}" placeholder="Kosongkan = tanpa token"><button type="button" class="btn light small-btn" data-act="gentoken">Acak</button></div></div></div><div class="dlg-foot"><button type="button" class="btn light" id="jCancel">Batal</button><button class="btn primary">${ed?'Simpan perubahan':'Simpan jadwal'}</button></div></form>`);
  $('modal').classList.add('modal-qdlg','modal-narrow');
  $('jCancel').onclick=closeModal;
  $('scheduleForm').onsubmit=async e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target));if(ed)x.id=ed.JadwalID;try{await call('apiSaveSchedule',state.token,x);toast(ed?'Perubahan tersimpan':'Jadwal tersimpan');closeModal();adminPage('schedules',true)}catch(err){toast(err.message)}};
}

/* ---------- Hasil ujian ---------- */
function hasilSF(){
  const F=state.hasilFilter||{},o={jadwalId:F.jadwalId||'',kelasId:F.kelasId||''};
  ['mapel','plg','tgl1','tgl2'].forEach(k=>{if(F[k])o[k]=F[k]});
  ['nilaiMin','nilaiMax'].forEach(k=>{if(F[k]!==undefined&&String(F[k]).trim()!=='')o[k]=F[k]});
  return o;
}
function hasilChips(F,ad){
  const c=[],add=(k,t)=>c.push(`<button type="button" class="sf-chip on x" data-hx="${k}">${esc(t)}</button>`);
  if(F.jadwalId)add('jadwal','Jadwal: '+(((ad.jadwal||[]).find(j=>j.JadwalID===F.jadwalId)||{}).NamaJadwal||'dipilih'));
  if(F.kelasId)add('kelas','Kelas: '+(((ad.kelas||[]).find(k=>k.KelasID===F.kelasId)||{}).NamaKelas||'dipilih'));
  if(String(F.siswa||'').trim())add('siswa','Siswa: '+F.siswa);
  if(F.mapel)add('mapel','Mapel: '+F.mapel);
  const a=String(F.nilaiMin??'').trim(),b=String(F.nilaiMax??'').trim();
  if(a!==''||b!=='')add('nilai','Nilai: '+(a!==''?a:'0')+' – '+(b!==''?b:'100'));
  if(F.plg)add('plg',F.plg==='ada'?'Ada pelanggaran':'Tanpa pelanggaran');
  if(F.tgl1||F.tgl2)add('tgl','Selesai: '+(F.tgl1?tglID(F.tgl1):'…')+' – '+(F.tgl2?tglID(F.tgl2):'…'));
  return c.length?c.join('')+'<button type="button" class="sf-chip" data-hx="all">Reset semua</button>':'<span class="muted tiny">Belum ada filter aktif.</span>';
}
function cocokSiswa(nm){const c=String((state.hasilFilter||{}).siswa||'').trim().toLowerCase();return !c||String(nm||'').toLowerCase().indexOf(c)>=0}
/* Halaman pertama daftar hasil, sesuai filter yang sedang dipilih */
function mintaHasil(){
  const cari=String((state.hasilFilter||{}).siswa||'').trim();
  const p=call('apiHasilPage',state.token,cari?100:30,0,hasilSF());p.catch(()=>{});return p;
}
function hasilKey(){return JSON.stringify(hasilSF())+'|'+String((state.hasilFilter||{}).siswa||'').trim()}
const diHasil=()=>{const b=document.querySelector('#adminView [data-page].active');return !!b&&b.dataset.page==='results'};
async function loadResults(reset,silent){   // silent = segarkan diam-diam (tanpa 'Memuat data...' dan tanpa menampilkan cache lama)
  const awal=state._hasilPre;state._hasilPre=null;
  const HC=state.hasilCache=state.hasilCache||{},key=hasilKey(),baru=!!(reset||!state.hasil),hit=(reset&&!silent)?HC[key]:null;
  let H=baru?{rows:[],total:0}:state.hasil;
  if(baru){
    if(hit){state.hasil={rows:hit.rows.slice(),total:hit.total};paintResults()}      // langsung tampil dari cache, lalu disegarkan
    else if(!silent){state.hasil=H;$('adminContent').innerHTML='<div class="empty">Memuat data...</div>'}
  }
  try{
    const cari=String((state.hasilFilter||{}).siswa||'').trim(),sf=hasilSF();
    let r=await ((reset&&awal)||call('apiHasilPage',state.token,cari?100:30,H.rows.length,sf));
    if(!r)throw new Error('Data dari server kosong. Deploy ulang web app dengan versi baru.');
    H.rows=H.rows.concat(r.rows);H.total=r.total;
    /* filter siswa: ambil semua halaman agar pencarian nama mencakup seluruh hasil */
    for(let g=0;cari&&H.rows.length<H.total&&g<80;g++){
      r=await call('apiHasilPage',state.token,100,H.rows.length,sf);
      if(!r||!r.rows||!r.rows.length)break;
      H.rows=H.rows.concat(r.rows);H.total=r.total;
    }
    if(baru)HC[key]={rows:H.rows.slice(),total:H.total};
    if((hit||silent)&&(key!==hasilKey()||!diHasil()))return;      // pengguna sudah pindah menu / ganti filter saat penyegaran
    state.hasil=H;paintResults();
  }catch(e){if(!hit&&!silent)toast(e.message)}
}
function paintResults(){
  const h=state.hasil,ad=state.adminData||{},F=state.hasilFilter||{};
  const cari=String(F.siswa||'').trim(),rows=cari?h.rows.filter(x=>cocokSiswa(x.namaSiswa)):h.rows;
  const kelasPilih=ad.kelas&&F.kelasId?F.kelasId:'';
  const saran=activeStudents().filter(s=>!kelasPilih||s.KelasID===kelasPilih).slice(0,1500).map(s=>`<option value="${esc(s.NamaSiswa)}"></option>`).join('');
  const filters=`<div class="panel form-panel filters filters3"><div><label>Jadwal</label><select id="fJadwal">${opt('','Semua jadwal',!F.jadwalId)}${(ad.jadwal||[]).map(j=>opt(j.JadwalID,j.NamaJadwal,j.JadwalID===F.jadwalId)).join('')}</select></div><div><label>Kelas</label><select id="fKelas">${opt('','Semua kelas',!F.kelasId)}${(ad.kelas||[]).map(k=>opt(k.KelasID,k.NamaKelas,k.KelasID===F.kelasId)).join('')}</select></div><div><label>Siswa</label><div class="fsiswa-wrap"><input id="fSiswa" type="search" list="fSiswaList" placeholder="Cari nama siswa..." autocomplete="off" value="${esc(F.siswa||'')}"><datalist id="fSiswaList">${saran}</datalist></div></div><div class="filter-actions"><button class="btn light" onclick="loadResults(true)">Muat ulang</button><button class="btn primary" onclick="exportHasil()">Ekspor Excel</button><button class="btn light" onclick="analisisSoal()" ${F.jadwalId?'':'title="Pilih jadwal dulu"'}>Analisis soal</button><button class="btn light" onclick="beritaAcara()" title="Pilih jadwal terlebih dahulu">Berita acara</button><button class="btn light" onclick="tutupSesi()">Tutup sesi kedaluwarsa</button></div></div>`;
  const sf=hasilSF(),terfilter=cari||Object.keys(sf).some(k=>sf[k]!=='');
  const filters2=`<div class="sf"><div class="sf-grid auto"><div><label>Mata pelajaran</label><select id="fMapel">${opt('','Semua',!F.mapel)}${(typeof mapelList==='function'?mapelList():[]).map(m=>opt(m,m,F.mapel===m)).join('')}</select></div><div><label>Nilai dari</label><input id="fNMin" type="number" min="0" max="100" step="any" placeholder="0" value="${esc(F.nilaiMin??'')}"></div><div><label>Nilai sampai</label><input id="fNMax" type="number" min="0" max="100" step="any" placeholder="100" value="${esc(F.nilaiMax??'')}"></div><div><label>Pelanggaran</label><select id="fPlg">${opt('','Semua',!F.plg)}${opt('ada','Ada pelanggaran',F.plg==='ada')}${opt('tidak','Tanpa pelanggaran',F.plg==='tidak')}</select></div><div><label>Selesai dari</label><input id="fT1" type="date" value="${esc(F.tgl1||'')}"></div><div><label>Selesai sampai</label><input id="fT2" type="date" value="${esc(F.tgl2||'')}"></div></div><div class="sf-quick"><span class="t">Cepat</span><button type="button" class="sf-chip" data-hq="0">Hari ini</button><button type="button" class="sf-chip" data-hq="7">7 hari terakhir</button><button type="button" class="sf-chip" data-hq="30">30 hari terakhir</button></div><div class="sf-act">${hasilChips(F,ad)}</div></div>`;
  $('adminContent').innerHTML=pageHead('Hasil ujian','Menampilkan '+rows.length+' dari '+h.total+' hasil'+(terfilter?' (terfilter)':' terbaru')+'. Klik Detail untuk melihat jawaban siswa.')+filters+filters2
  +`<div class="panel table-panel"><h3>Rekap hasil</h3>${table(['Nama Siswa','Kelas','Mata Pelajaran','Benar','Salah','Kosong','Nilai','Pelanggaran','Waktu selesai','Aksi'],rows.map(x=>[esc(x.namaSiswa),esc(x.namaKelas),esc(x.MataPelajaran),x.JumlahBenar,x.JumlahSalah,x.JumlahKosong,x.Nilai,Number(x.Pelanggaran)?`<span class="pill off">${Number(x.Pelanggaran)}×</span>`:'<span class="muted">0</span>',dateText(x.WaktuSelesai),`<button class="btn light mini" data-act="detail" data-id="${esc(x.SesiID)}">Detail</button>`+(isGuru()?'':` <button class="btn danger mini" data-act="resetujian" data-id="${esc(x.SesiID)}">Reset</button>`)]))}${!cari&&h.rows.length<h.total?'<div class="center" style="margin-top:14px"><button class="btn light" onclick="loadResults()">Muat lebih banyak</button></div>':''}</div>`;
  const gather=()=>({jadwalId:$('fJadwal').value,kelasId:$('fKelas').value,siswa:$('fSiswa').value.trim(),mapel:$('fMapel').value,nilaiMin:$('fNMin').value,nilaiMax:$('fNMax').value,plg:$('fPlg').value,tgl1:$('fT1').value,tgl2:$('fT2').value});
  const apply=()=>{state.hasilFilter=gather();loadResults(true)};
  ['fMapel','fNMin','fNMax','fPlg','fT1','fT2'].forEach(id=>{$(id).onchange=apply});
  document.querySelectorAll('[data-hq]').forEach(b=>{b.onclick=()=>{$('fT1').value=dayOff(-Number(b.dataset.hq));$('fT2').value=dayOff(0);apply()}});
  document.querySelectorAll('[data-hx]').forEach(b=>{b.onclick=()=>{
    const k=b.dataset.hx,G=gather();
    if(k==='all'){state.hasilFilter={jadwalId:'',kelasId:'',siswa:''}}
    else{if(k==='nilai'){G.nilaiMin='';G.nilaiMax=''}else if(k==='tgl'){G.tgl1='';G.tgl2=''}else G[{jadwal:'jadwalId',kelas:'kelasId',siswa:'siswa',mapel:'mapel',plg:'plg'}[k]]='';state.hasilFilter=G}
    loadResults(true)}});
  $('fJadwal').onchange=apply;$('fKelas').onchange=apply;
  const fs=$('fSiswa');fs.onchange=apply;fs.onsearch=apply;fs.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();apply()}};
}
async function exportHasil(){
  try{toast('Menyiapkan file...');const r=await call('apiExportHasil',state.token,hasilSF());
    const cari=String((state.hasilFilter||{}).siswa||'').trim();
    if(cari){const ix=(r.header||[]).findIndex(x=>/nama/i.test(String(x)));if(ix>=0)r.rows=r.rows.filter(row=>cocokSiswa(row[ix]))}
    if(!r.rows.length){toast('Tidak ada data untuk diekspor.');return}
    const rapi=v=>typeof v==='string'?v.replace(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/,'$3/$2/$1 $4'):v;
    downloadTable('hasil_ujian_'+new Date().toISOString().slice(0,10),[r.header,...r.rows.map(row=>row.map(rapi))]);
  }catch(e){toast(e.message)}
}
async function tutupSesi(){
  if(!await confirmBox('Tutup sesi kedaluwarsa','Tutup semua sesi ujian yang waktunya sudah habis? Jawaban yang sudah tersimpan akan dinilai.','Tutup sesi'))return;
  try{const r=await call('apiTutupSesiKedaluwarsa',state.token);state.dash=null;toast(r.ditutup+' sesi ditutup');loadResults(true)}catch(e){toast(e.message)}
}
async function detailHasil(sesiId){
  toast('Memuat detail jawaban...');
  const r=await call('apiDetailHasil',state.token,sesiId);
  const JP={PINDAH_TAB:'Pindah tab / aplikasi',KELUAR_LAYAR_PENUH:'Keluar dari layar penuh',KEHILANGAN_FOKUS:'Jendela lain dibuka'};
  const plg=(r.pelanggaran||[]).length?`<details class="plg-log"><summary>⚠ ${r.pelanggaran.length} pelanggaran tercatat</summary>${table(['Waktu','Jenis'],r.pelanggaran.map(x=>[dateText(x.waktu),esc(JP[x.jenis]||x.jenis)]))}</details>`:'';
  const foto=r.fotoCount?`<details class="foto-log" data-sesi="${esc(sesiId)}"><summary>📷 ${r.fotoCount} foto pengawasan kamera</summary><div class="foto-grid"><div class="muted tiny">Memuat foto...</div></div><p class="tiny muted">Klik foto untuk memperbesar.</p></details>`:'';
  state.lembar={d:r,admin:true};openModal('Lembar hasil ujian',lembarHtml(r,true,plg+foto));
}
const kesukaran=p=>p<30?'Sukar':p<=70?'Sedang':'Mudah';
async function analisisSoal(){
  const jid=state.hasilFilter.jadwalId;if(!jid){toast('Pilih jadwal pada filter terlebih dahulu.');return}
  try{
    toast('Menganalisis jawaban...');
    const r=await call('apiAnalisisSoal',state.token,jid);state.modalData=r;
    if(!r.peserta){openModal('Analisis soal — '+r.jadwal,'<div class="empty">Belum ada siswa yang menyelesaikan jadwal ini.</div>');return}
    const dist=s=>Object.keys(s.dist).sort().map(k=>k+': '+s.dist[k]).join('  ');
    const rows=r.soal.map((s,i)=>[i+1,esc(s.materi||'-'),esc(s.tipe),`<div class="an-q">${esc(s.pertanyaan)}</div>`,esc(s.kunci),`<div class="bar"><span class="${s.persen<30?'low':s.persen<=70?'mid':'hi'}" style="width:${s.persen}%"></span></div><b>${s.persen}%</b> <span class="muted">${kesukaran(s.persen)}</span>`,`${s.benar} / ${s.salah} / ${s.kosong}`,esc(dist(s)||'-')]);
    openModal('Analisis soal — '+r.jadwal,`<div class="review-sum"><div>${r.peserta} peserta selesai · rata-rata nilai <b>${r.rata}</b> · ${r.soal.length} butir soal</div><button class="btn primary small-btn" data-mact="exportAnalisis">Ekspor Excel</button></div><p class="tiny muted">Urutan dari soal yang paling sedikit dijawab benar. Kesukaran: di bawah 30% sukar, 30–70% sedang, di atas 70% mudah. Sebaran = jumlah siswa yang memilih tiap opsi (PG/PGK); opsi salah yang banyak dipilih menandakan miskonsepsi.</p>`+table(['No','Materi','Tipe','Pertanyaan','Kunci','% Benar','Benar / Salah / Kosong','Sebaran jawaban'],rows));
  }catch(e){toast(e.message)}
}
function exportAnalisis(){
  const r=state.modalData;if(!r||!r.soal)return;
  downloadTable('analisis_soal_'+String(r.jadwal).replace(/[^\w-]+/g,'_'),[['No','Materi','Tipe','Pertanyaan','Kunci','Peserta','Benar','Salah','Kosong','% Benar','Kesukaran','Sebaran'],
    ...r.soal.map((s,i)=>[i+1,s.materi,s.tipe,s.pertanyaan,s.kunci,s.n,s.benar,s.salah,s.kosong,s.persen,kesukaran(s.persen),Object.keys(s.dist).sort().map(k=>k+': '+s.dist[k]).join(', ')])]);
}
$('modalBody').addEventListener('toggle',async e=>{
  const d=e.target;if(!d.classList||!d.classList.contains('foto-log')||!d.open||d.dataset.loaded)return;
  d.dataset.loaded='1';const grid=d.querySelector('.foto-grid');
  try{
    const list=await call('apiFotoList',state.token,d.dataset.sesi);
    grid.innerHTML=list.map(f=>`<figure data-id="${esc(f.id)}"><div class="foto-ph">···</div><figcaption>${esc(new Date(f.waktu).toLocaleTimeString('id-ID'))}</figcaption></figure>`).join('')||'<div class="muted tiny">Belum ada foto.</div>';
    for(let i=0;i<list.length;i+=6){
      if(!d.isConnected)return;
      const got=await call('apiFotoGet',state.token,list.slice(i,i+6).map(f=>f.id));
      got.forEach(g=>{const fig=grid.querySelector('figure[data-id="'+g.id+'"]');const ph=fig&&fig.querySelector('.foto-ph');if(ph)ph.outerHTML=g.data?`<img src="${g.data}" alt="Foto siswa">`:'<div class="foto-ph">x</div>'});
    }
  }catch(err){grid.innerHTML='<div class="muted tiny">'+esc(err.message)+'</div>';d.dataset.loaded=''}
},true);
$('modalBody').addEventListener('click',e=>{if(e.target.matches&&e.target.matches('.foto-grid img')){e.target.classList.toggle('zoom');return}const c=e.target.closest('[data-cf]');if(c&&state.confirmRes){state.confirmRes(c.dataset.cf==='1');return}const b=e.target.closest('[data-mact]');if(!b)return;if(b.dataset.mact==='exportAnalisis')exportAnalisis();else if(b.dataset.mact==='printLembar')printLembar();else if(b.dataset.mact==='pdfLembar')pdfLembar()});
$('modalBody').addEventListener('submit',async e=>{if(e.target.id!=='spwForm')return;e.preventDefault();const x=Object.fromEntries(new FormData(e.target));if(x.baru!==x.baru2){toast('Password baru dan pengulangannya tidak sama.');return}
  const btn=e.target.querySelector('button.primary');btn.disabled=true;try{await call('apiStudentChangePassword',state.token,x.lama,x.baru);closeModal();toast('Password berhasil diganti. Gunakan password baru saat login berikutnya.')}catch(err){toast(err.message);btn.disabled=false}});

/** Tampilan pembahasan / detail jawaban (dipakai admin dan siswa). */
function reviewHtml(d,admin){
  const head=`<div class="review-sum"><div>${admin?`<b>${esc(d.siswa.nama)}</b> · ${esc(d.siswa.kelas)} · NISN ${esc(d.siswa.nisn||'-')}<div class="muted tiny">${esc(d.jadwal)} · ${esc(d.paket)} · ${dateText(d.mulai)} s.d. ${dateText(d.selesai)}</div>`:`<b>${esc(d.paket)}</b><div class="muted tiny">${esc(d.mapel)}</div>`}</div><div class="sum-pills"><span class="pill big">Nilai ${esc(d.nilai)}</span><span class="pill">Benar ${esc(d.benar)}</span><span class="pill off">Salah ${esc(d.salah)}</span><span class="pill grey">Kosong ${esc(d.kosong)}</span></div></div>`;
  const seen={},lbl={BENAR:'Benar',SALAH:'Salah',KOSONG:'Kosong'};
  return head+d.questions.map(q=>{
    let st='';
    if(q.stimulusId&&d.stimuli[q.stimulusId]&&!seen[q.stimulusId]){seen[q.stimulusId]=1;const s=d.stimuli[q.stimulusId];st=`<details class="stimulus-mini"><summary>📖 Bacaan: ${esc(s.judul)}</summary><div class="stim-text">${esc(s.teks)}</div>${img(s.gambar)}</details>`}
    const body=q.tipe==='BS'
      ?`<table class="bs-table"><thead><tr><th>Pernyataan</th><th>Kunci</th><th>Jawaban</th></tr></thead><tbody>${q.opsi.map(o=>{const k=o.kunci?'B':'S';return `<tr><td>${esc(o.teks)}${img(o.gambar,'opt-img-v')}</td><td>${k==='B'?'Benar':'Salah'}</td><td class="${!o.dipilih?'muted':o.dipilih===k?'t-ok':'t-bad'}">${o.dipilih==='B'?'Benar':o.dipilih==='S'?'Salah':'—'}</td></tr>`}).join('')}</tbody></table>`
      :`<div class="rv-opts">${q.opsi.map(o=>`<div class="rv-opt ${o.kunci?'is-key':''} ${o.dipilih&&!o.kunci?'is-wrong':''}"><span class="option-key">${esc(o.kode)}</span><span class="rv-txt">${esc(o.teks)}${img(o.gambar,'opt-img-v')}</span><span class="rv-tag">${o.kunci?'✓ Kunci':''}${o.dipilih?(o.kunci?' · dipilih':'✗ Dipilih'):''}</span></div>`).join('')}</div>`;
    return st+`<div class="rv-q"><div class="rv-head"><b>Soal ${q.no}</b><span class="muted tiny">${esc(TIPE[q.tipe]||q.tipe)}${q.materi?' · '+esc(q.materi):''}${q.ragu?' · ditandai ragu':''}</span><span class="pill ${q.status==='BENAR'?'':q.status==='SALAH'?'off':'grey'}">${lbl[q.status]||q.status}</span></div><div class="rv-text">${esc(q.pertanyaan)}</div>${img(q.gambar,'question-image')}${body}${q.pembahasan?`<div class="rv-explain"><b>Pembahasan</b><div>${esc(q.pembahasan)}</div></div>`:''}</div>`;
  }).join('');
}

/* ---------- Lembar hasil ujian: soal per soal, huruf opsi dilingkari warna (benar / salah / dipilih) ---------- */
function lembarHtml(d,admin,extra,cetak){
  const S=state.sekolah||{},P=state.profile||{},sw=d.siswa||{nama:P.nama,kelas:P.kelas,nisn:P.nisn};
  const Q=d.questions||[],n=Number(d.nilai),band=!isFinite(n)?'mid':n>=75?'good':n>=50?'mid':'low';
  const tot=Q.length||((+d.benar||0)+(+d.salah||0)+(+d.kosong||0)),pc=v=>tot?((+v||0)/tot*100).toFixed(1):0;
  const mu=new Date(d.mulai),se=new Date(d.selesai),okMu=!isNaN(mu),okSe=!isNaN(se),dur=okMu&&okSe?Math.max(1,Math.round((se-mu)/60000)):0;
  const jam=t=>t.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}).replace('.',':');
  const idr=[['Nama peserta',sw.nama],['Kelas',sw.kelas],['NISN',sw.nisn&&sw.nisn!=='-'?sw.nisn:''],['Mata pelajaran',d.mapel],['Paket soal',d.paket],['Jadwal ujian',d.jadwal],
    ['Waktu ujian',okMu?mu.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'})+', '+jam(mu)+(okSe?' s.d. '+jam(se)+' WIB':''):''],['Lama pengerjaan',dur?dur+' menit':'']].filter(r=>String(r[1]||'').trim()&&r[1]!=='undefined');
  const cs=(sel,key)=>sel&&key?'ok':sel?'bad':key?'key':'off';              // ok = dipilih & benar, bad = dipilih & salah, key = kunci yang tidak dipilih
  const circ=(t,c)=>`<i class="lj-c ${c}">${esc(t)}</i>`;
  const seen={},LB={BENAR:'Benar',SALAH:'Salah',KOSONG:'Tidak dijawab'};
  const opts=q=>q.tipe==='BS'
    ?`<div class="lj-bs">${q.opsi.map(o=>{const k=o.kunci?'B':'S',dp=o.dipilih||'';
        return `<div class="lj-row"><span class="lj-code">${esc(o.kode)}</span><div class="lj-txt">${esc(o.teks)}${img(o.gambar,'opt-img-v')}</div><div class="lj-ch">${['B','S'].map(v=>{const c=cs(dp===v,k===v);return `<span class="lj-pick ${c}">${circ(v,c)}${v==='B'?'Benar':'Salah'}</span>`}).join('')}</div></div>`}).join('')}</div>`
    :`<div class="lj-opts">${q.opsi.map(o=>{const c=cs(!!o.dipilih,!!o.kunci),tg={ok:'✓ Jawaban siswa · benar',bad:'✗ Jawaban siswa · salah',key:'✓ Kunci jawaban',off:''}[c];
        return `<div class="lj-opt ${c}">${circ(o.kode,c)}<div class="lj-txt">${esc(o.teks)}${img(o.gambar,'opt-img-v')}</div>${tg?`<span class="lj-tag ${c}">${tg}</span>`:''}</div>`}).join('')}</div>`;
  const qs=Q.map(q=>{
    let st='';const sm=q.stimulusId&&d.stimuli&&d.stimuli[q.stimulusId];
    if(sm&&!seen[q.stimulusId]){seen[q.stimulusId]=1;st=`<div class="lj-stim"><b>📖 ${esc(sm.judul)}</b><div>${esc(sm.teks)}</div>${img(sm.gambar)}</div>`}
    const stt=String(q.status||'').toLowerCase();
    return st+`<section class="lj-q s-${stt}"><div class="lj-qh"><span class="lj-no">${esc(q.no)}</span><span class="lj-meta">${esc(TIPE[q.tipe]||q.tipe||'')}${q.materi?' · '+esc(q.materi):''}${q.ragu?' · ditandai ragu-ragu':''}</span><span class="lj-pill ${stt}">${LB[q.status]||esc(q.status)}</span></div><div class="lj-qt">${esc(q.pertanyaan)}</div>${img(q.gambar,'question-image')}${opts(q)}${q.pembahasan?`<div class="lj-exp"><b>Pembahasan</b><div>${esc(q.pembahasan)}</div></div>`:''}</section>`;
  }).join('');
  const nama=S.namaSekolah||'',sub=[S.alamat,S.npsn?'NPSN '+S.npsn:'',S.tahunAjaran?'Tahun Ajaran '+S.tahunAjaran:''].filter(Boolean).join(' · ');
  const logo=S.logo?`<img src="${esc(driveUrl(S.logo))}" alt="">`:`<span class="lj-logo">CBT</span>`;
  const bar=cetak?'':`<div class="lj-bar"><button type="button" class="btn light small-btn" data-mact="printLembar">🖨 Cetak</button> <button type="button" class="btn primary small-btn" data-mact="pdfLembar">⬇ Unduh PDF</button></div>`;
  return `<div class="lj">${bar}
    <header class="lj-kop">${logo}<div class="lj-kop-t"><b>${esc(nama||'CBT TKA SD')}</b>${sub?`<span>${esc(sub)}</span>`:''}</div><div class="lj-doc"><small>DOKUMEN</small><strong>Lembar Hasil Ujian</strong></div></header>
    <div class="lj-top"><div class="lj-id">${idr.map(r=>`<div><span>${r[0]}</span><b>${esc(r[1])}</b></div>`).join('')}</div>
      <div class="lj-score ${band}"><small>NILAI AKHIR</small><div class="n">${esc(String(d.nilai??'-'))}</div><small>dari 100</small>
        <div class="lj-st3"><div><b class="g">${esc(d.benar??0)}</b><small>Benar</small></div><div><b class="r">${esc(d.salah??0)}</b><small>Salah</small></div><div><b>${esc(d.kosong??0)}</b><small>Kosong</small></div></div>
        <div class="lj-seg"><i style="width:${pc(d.benar)}%;background:#15966b"></i><i style="width:${pc(d.salah)}%;background:#d9485f"></i></div><small class="lj-tot">${tot} soal</small></div></div>
    ${extra||''}
    <div class="lj-legend"><b>Keterangan</b><span><i class="lj-c ok">A</i>Jawaban siswa benar</span><span><i class="lj-c bad">B</i>Jawaban siswa salah</span><span><i class="lj-c key">C</i>Kunci jawaban</span><span><i class="lj-c off">D</i>Tidak dipilih</span></div>
    ${qs||'<div class="empty">Belum ada soal.</div>'}
    <footer class="lj-foot">Dokumen ini dibuat otomatis oleh sistem CBT${nama?' '+esc(nama):''} pada ${esc(dateText(new Date()))}.</footer></div>`;
}
function namaFileLembar(d){
  const s=d.siswa&&d.siswa.nama?d.siswa.nama:(state.profile||{}).nama||'';
  const tgl=new Date(d.selesai||Date.now()),t=isNaN(tgl)?'':tgl.toISOString().slice(0,10);
  return ['Hasil_Ujian',s,d.mapel||d.paket,t].filter(Boolean).join('_');
}
function pdfLembar(){const L=state.lembar;if(!L){toast('Data lembar hasil tidak ditemukan.');return}unduhPdfLembar(L.d,L.admin)}
function printLembar(){const L=state.lembar;if(!L){toast('Data lembar hasil tidak ditemukan.');return}printHtmlA4(lembarHtml(L.d,L.admin,'',true),true,namaFileLembar(L.d))}
/* Unduh PDF langsung dari layar hasil / daftar nilai siswa */
async function unduhPdfSiswa(sesiId){
  try{toast('Menyiapkan PDF...');const d=await call('apiStudentReview',state.token,sesiId);state.lembar={d,admin:false};await unduhPdfLembar(d,false)}
  catch(e){toast(e.message)}
}

/* ---------- Kartu peserta ---------- */
/* QR code alamat aplikasi (pustaka qrcode-generator; cadangan: layanan api.qrserver.com) */
function defaultUrl(){return location.origin+location.pathname.replace(/index\.html$/,'')}
function loginUrl(){let u='';try{u=localStorage.getItem('cbt_kartu_url')||''}catch(e){}return u.trim()||defaultUrl()}
const QR_CACHE={};
function qrHtml(text){
  if(QR_CACHE[text])return QR_CACHE[text];
  let h='';
  try{if(window.qrcode){const q=qrcode(0,'M');q.addData(text);q.make();h=q.createSvgTag({cellSize:4,margin:0,scalable:true,alt:'QR alamat aplikasi'})}}catch(e){h=''}
  if(!h)return `<img src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=0&data=${encodeURIComponent(text)}" alt="QR alamat aplikasi">`;
  return QR_CACHE[text]=h;
}
function renderCards(){
  const d=state.adminData,K=state.kartu||{},kelas=d.kelas.filter(k=>k.Status!=='NONAKTIF');
  const aktif=d.siswa.filter(x=>x.Status!=='NONAKTIF');
  const cnt=id=>aktif.filter(x=>x.KelasID===id).length;
  const kelasName=id=>(d.kelas.find(k=>k.KelasID===id)||{}).NamaKelas||'-';
  const toCard=s=>({nama:s.NamaSiswa,nisn:s.NISN,kelas:kelasName(s.KelasID),username:s.Username,password:''});
  const H=K.hasil,one=H&&H.siswa.length===1;
  const res=H?`<div class="info-box"><b>Password baru untuk ${one?esc(H.siswa[0].nama):`${esc(H.kelas)} (${H.siswa.length} siswa)`} sudah dibuat.</b> Password lama tidak berlaku lagi. Cetak atau simpan sekarang — password tidak dapat dilihat lagi setelah halaman ditutup.${one?`<br>Username: <b class="k-mono">${esc(H.siswa[0].username)}</b> · Password: <b class="k-mono">${esc(H.siswa[0].password)}</b>`:''}
    <div class="form-actions"><button type="button" class="btn primary small-btn" onclick="printCards(state.kartu.hasil.siswa,true,state.kartu.hasil.a5)">🖨 Cetak ulang</button><button type="button" class="btn light small-btn" onclick="saveCards(state.kartu.hasil.siswa,true,state.kartu.hasil.a5,'pdf',state.kartu.hasil.file)">⬇ Simpan PDF</button>${one?`<button type="button" class="btn light small-btn" onclick="saveCards(state.kartu.hasil.siswa,true,true,'jpeg')">⬇ Simpan JPEG</button>`:''}<button type="button" class="btn light small-btn" onclick="downloadKartuXlsx()">Unduh daftar akun (Excel)</button></div></div>`:'';
  $('adminContent').innerHTML=pageHead('Kartu peserta','Cetak atau simpan kartu login siswa berisi nama, kelas, username, password, dan QR code alamat aplikasi.')
  +`<div class="panel form-panel"><h3>Cetak kartu</h3>
  <div class="form-grid"><div><label>Kelas</label><select id="kKelas">${kelas.map(k=>opt(k.KelasID,`${k.NamaKelas} (${cnt(k.KelasID)} siswa)`,k.KelasID===K.kelasId)).join('')}</select></div>
  <div><label>Siswa</label><select id="kSiswa"></select></div>
  <div><label>Ukuran kertas</label><select id="kUkuran">${opt('A4','A4 — 8 kartu per halaman',!K.a5)}${opt('A5','A5 — 1 kartu besar per halaman (di tengah)',!!K.a5)}</select></div>
  <div><label>Password di kartu</label><select id="kMode">${opt('simpan','Pakai password sebelumnya (tidak diganti)',!K.mode||K.mode==='simpan')}${opt('baru','Buat password acak baru (password lama tidak berlaku)',K.mode==='baru')}${opt('manual','Manual — ketik sendiri / kosongkan',K.mode==='manual')}</select></div>
  <div id="kPwWrap" class="hidden"><label>Password manual</label><input id="kPw" type="text" autocomplete="off" minlength="6" placeholder="Min. 6 karakter (kosong = ditulis tangan)"><p class="tiny muted field-note" id="kPwNote"></p></div>
  <div class="wide"><label>Alamat web di QR code</label><div class="inline-field"><input id="kUrl" value="${esc(loginUrl())}" placeholder="${esc(defaultUrl())}"><button type="button" class="btn light" id="kUrlSave">Simpan alamat</button></div><p class="tiny muted field-note">Alamat yang dibuka siswa saat memindai QR code. Kosongkan untuk memakai alamat aplikasi ini.</p></div></div>
  <p class="tiny muted field-note"><b>Pakai password sebelumnya</b>: kartu dicetak dengan password yang sama seperti kartu terdahulu, tidak ada yang diganti. Jika siswa belum punya password tersimpan (baru pertama dicetak, atau sudah mengganti password sendiri), dibuatkan password baru satu kali lalu disimpan untuk cetak berikutnya. <b>Buat password acak baru</b>: password lama tidak berlaku lagi. <b>Manual</b>: ketik sendiri untuk satu siswa; jika dikosongkan, kolom password pada kartu dibiarkan kosong dan password siswa tidak diubah.</p>
  <div class="form-actions"><button type="button" class="btn primary" id="kGo">🖨 Cetak</button><button type="button" class="btn light" id="kPdf">⬇ Simpan PDF</button><button type="button" class="btn light" id="kJpg">⬇ Simpan JPEG</button></div>${res}</div>
  <div class="panel table-panel"><div class="list-head"><h3>Daftar peserta &amp; password</h3><span class="muted tiny" id="dpInfo"></span></div>
  <div class="form-actions" style="margin:0 0 12px"><button type="button" class="btn light" id="dpGo">👁 Tampilkan daftar</button><button type="button" class="btn light hidden" id="dpHide">Sembunyikan</button></div><div id="dpBody"></div></div>
  <div class="panel table-panel"><div class="list-head"><h3>Pratinjau</h3><span class="muted tiny" id="kInfo"></span></div><div class="paper-area" id="kPrev"></div></div>`;

  const sel=()=>{const kid=$('kKelas').value,sid=$('kSiswa').value;const list=aktif.filter(x=>x.KelasID===kid&&(!sid||x.SiswaID===sid)).sort((a,b)=>String(a.NamaSiswa).localeCompare(String(b.NamaSiswa)));return{kid,sid,list,a5:$('kUkuran').value==='A5',mode:$('kMode').value,pw:($('kPw').value||'').trim()}};
  const fillSiswa=()=>{const kid=$('kKelas').value,cur=$('kSiswa').value||K.siswaId||'';const L=aktif.filter(x=>x.KelasID===kid).sort((a,b)=>String(a.NamaSiswa).localeCompare(String(b.NamaSiswa)));
    $('kSiswa').innerHTML=opt('',`Semua siswa (${L.length})`,!cur)+L.map(x=>opt(x.SiswaID,`${x.NamaSiswa} (${x.Username})`,x.SiswaID===cur)).join('')};
  const preview=()=>{
    const v=sel(),man=v.mode==='manual',pw=man?(v.pw&&v.sid?'••••••':''):'••••••';
    $('kPwWrap').classList.toggle('hidden',!man);$('kPw').disabled=!v.sid;
    if(!v.sid)$('kPw').value='';
    $('kPwNote').textContent=v.sid?'':'Pilih satu siswa untuk mengetik password. Untuk semua siswa, kolom password dikosongkan.';
    const L=(v.list.length?v.list.map(toCard):[{nama:'Nama Siswa',nisn:'0012345678',kelas:'-',username:'contoh01'}]).map(x=>({...x,password:pw}));
    const pages=v.a5?L.length:Math.ceil(L.length/8);
    $('kJpg').disabled=!(v.sid&&v.list.length);$('kJpg').title=$('kJpg').disabled?'Simpan JPEG hanya untuk satu siswa. Pilih satu siswa terlebih dahulu.':'';
    $('kInfo').textContent=`${v.list.length} kartu · ${pages} halaman ${v.a5?'A5':'A4'}${pages>1?' · menampilkan halaman 1':''}`;
    const body=v.a5?`<div class="paper-c">${cardHtml(L[0],true)}</div>`:`<div class="kartu-grid">${L.slice(0,8).map(x=>cardHtml(x)).join('')}</div>`;
    $('kPrev').innerHTML=`<div class="paper-wrap"><div class="paper ${v.a5?'a5':'a4'}">${body}</div></div>`;
    fitPaper();
  };
  $('kKelas').onchange=()=>{$('kSiswa').value='';fillSiswa();preview();dpClear()};
  ['kSiswa','kUkuran','kMode'].forEach(id=>$(id).onchange=preview);$('kPw').oninput=preview;
  fillSiswa();preview();
  const dpClear=()=>{$('dpBody').innerHTML='';$('dpHide').classList.add('hidden');$('dpInfo').textContent='';$('dpGo').textContent='👁 Tampilkan daftar'};
  $('dpGo').onclick=async()=>{
    const kid=$('kKelas').value;if(!kid){toast('Pilih kelas.');return}
    $('dpGo').disabled=true;
    try{
      const r=await call('apiDaftarPeserta',state.token,kid);
      const rows=r.siswa.map((x,i)=>[i+1,esc(x.nama),esc(x.nisn||'-'),`<span class="k-mono">${esc(x.username)}</span>`,x.password?`<b class="k-mono">${esc(x.password)}</b>`:'<span class="muted tiny">belum tersimpan</span>']);
      $('dpBody').innerHTML=table(['No','Nama','NISN','Username','Password'],rows);
      const belum=r.siswa.filter(x=>!x.password).length;
      $('dpInfo').textContent=`Kelas ${r.kelas} · ${r.siswa.length} siswa${belum?' · '+belum+' belum tersimpan':''}`;
      $('dpGo').textContent='↻ Muat ulang';$('dpHide').classList.remove('hidden');
    }catch(e){toast(e.message)}
    finally{$('dpGo').disabled=false}
  };
  $('dpHide').onclick=dpClear;
  $('kUrlSave').onclick=()=>{const v=$('kUrl').value.trim();if(v&&!/^https?:\/\//i.test(v)){toast('Alamat harus diawali http:// atau https://');return}try{v?localStorage.setItem('cbt_kartu_url',v):localStorage.removeItem('cbt_kartu_url')}catch(e){}toast('Alamat QR code disimpan.');preview()};

  const run=async act=>{
    const v=sel();if(!v.kid){toast('Pilih kelas.');return}if(!v.list.length){toast('Tidak ada siswa aktif yang dipilih.');return}
    if(act==='jpeg'&&!v.sid){toast('Simpan JPEG hanya untuk satu siswa.');return}
    const kn=kelasName(v.kid),file='kartu_'+kxName(v.sid?v.list[0].Username:kn),a5=act==='jpeg'||v.a5;
    state.kartu={kelasId:v.kid,siswaId:v.sid,mode:v.mode,a5:v.a5};
    const go=(list,pw)=>act==='print'?printCards(list,pw,a5):saveCards(list,pw,a5,act,file);
    if(v.mode==='manual'){
      if(!v.pw||!v.sid){go(v.list.map(toCard),false);return}
      if(v.pw.length<6){toast('Password manual minimal 6 karakter.');return}
      if(!await confirmBox('Atur password manual',`Password <b>${esc(v.list[0].NamaSiswa)}</b> (${esc(v.list[0].Username)}) akan diganti dengan password yang Anda ketik. Password lama tidak berlaku lagi.`,'Ganti password & lanjutkan',true))return;
      try{
        toast('Menyimpan password...');
        const r=await call('apiResetStudentPassword',state.token,v.sid,v.pw);
        const siswa=[{...toCard(v.list[0]),username:r.username||v.list[0].Username,password:r.password||v.pw}];
        state.kartu.hasil={kelas:kn,siswa,a5,file};renderCards();go(siswa,true);
      }catch(e){toast(e.message)}
      return;
    }
    if(v.mode==='simpan'){
      const belum=v.list.filter(x=>!x.AdaPwKartu).length;
      if(belum&&!await confirmBox('Password belum tersimpan',`<b>${belum} siswa</b> belum punya password tersimpan (baru pertama dicetak, atau sudah mengganti password sendiri). Untuk mereka dibuat <b>password baru satu kali</b> lalu disimpan, sehingga cetak berikutnya memakai password yang sama. Siswa lainnya tidak berubah.`,'Lanjutkan',true))return;
      try{
        toast('Menyiapkan kartu...');
        const r=await call('apiResetPasswordKelas',state.token,v.kid,true,v.sid||'');
        const siswa=r.siswa,ds=(state.adminData&&state.adminData.siswa)||[];
        siswa.forEach(x=>{const m=ds.find(y=>y.SiswaID===x.id);if(m)m.AdaPwKartu=true});
        renderCards();go(siswa,true);
      }catch(e){toast(e.message)}
      return;
    }
    const who=v.sid?`<b>${esc(v.list[0].NamaSiswa)}</b> (${esc(v.list[0].Username)})`:`<b>${v.list.length} siswa aktif</b> di kelas <b>${esc(kn)}</b>`;
    if(!await confirmBox('Buat password baru',`Password ${who} akan diganti dengan password acak baru. Password lama tidak berlaku lagi.`,'Ganti password & lanjutkan',true))return;
    try{
      toast('Membuat password baru...');let siswa;
      if(v.sid){const r=await call('apiResetStudentPassword',state.token,v.sid,'');siswa=[{...toCard(v.list[0]),username:r.username,password:r.password}]}
      else siswa=(await call('apiResetPasswordKelas',state.token,v.kid)).siswa;
      state.kartu.hasil={kelas:kn,siswa,a5,file};renderCards();go(siswa,true);
    }catch(e){toast(e.message)}
  };
  $('kGo').onclick=()=>run('print');$('kPdf').onclick=()=>run('pdf');$('kJpg').onclick=()=>run('jpeg');
}
/** Skala pratinjau kertas agar pas dengan lebar panel. */
function fitPaper(){const w=document.querySelector('.paper-wrap'),p=w&&w.firstElementChild;if(!p)return;const k=Math.min(1,(w.parentElement.clientWidth-2)/p.offsetWidth,p.classList.contains('a4')?.75:.95);w.style.width=p.offsetWidth*k+'px';w.style.height=p.offsetHeight*k+'px';p.style.transform=`scale(${k})`}
window.addEventListener('resize',debounce(fitPaper,150));
function cardHtml(x,a5){
  const S=state.sekolah,url=loginUrl(),qr=qrHtml(url);
  const head=`<div class="k-head">${S.logo?`<img class="k-logo" src="${esc(driveUrl(S.logo))}" alt="">`:'<div class="k-logo k-mark">CBT</div>'}<div><div class="k-title">KARTU PESERTA CBT TKA SD</div><div class="k-school">${esc(S.namaSekolah||'Nama Sekolah')}</div>${S.tahunAjaran?`<div class="k-year">Tahun Ajaran ${esc(S.tahunAjaran)}</div>`:''}</div></div>`;
  const tab=`<table class="k-tab"><tr><td>Nama</td><td><b>${esc(x.nama)}</b></td></tr><tr><td>NISN</td><td>${esc(x.nisn||'-')}</td></tr><tr><td>Kelas</td><td>${esc(x.kelas||'-')}</td></tr><tr><td>Username</td><td class="k-mono">${esc(x.username)}</td></tr><tr><td>Password</td><td class="k-mono">${x.password?esc(x.password):'<span class="k-blank"></span>'}</td></tr></table>`;
  if(a5)return `<div class="kartu k-a5">${head}${tab}
    <div class="k-qrbig"><div class="k-qrimg">${qr}</div><div class="k-qrcap">Scan QR code ini untuk membuka aplikasi</div></div>
    <ol class="k-steps"><li>Scan QR code di atas atau buka alamat di bawah.</li><li>Pilih <b>Masuk sebagai: Siswa</b>.</li><li>Masukkan username dan password di kartu ini.</li><li>Masukkan token ujian yang dibacakan pengawas.</li></ol>
    <div class="k-foot">${esc(url)}</div></div>`;
  return `<div class="kartu">${head}<div class="k-body">${tab}<div class="k-qr">${qr}<small>Scan untuk login</small></div></div><div class="k-foot">Masuk di: ${esc(url)}</div></div>`;
}
/** a5=true: satu kartu per halaman A5, di tengah kertas. a5=false: 8 kartu per halaman A4. */
function printCards(list,withPw,a5){
  if(!list||!list.length){toast('Tidak ada data kartu.');return}
  const pa=$('printArea'),card=x=>cardHtml(withPw?x:{...x,password:''},a5);
  pa.innerHTML=a5?list.map(x=>`<div class="a5-page">${card(x)}</div>`).join(''):`<div class="kartu-grid">${list.map(card).join('')}</div>`;
  let ps=$('pageSizeStyle');if(!ps){ps=document.createElement('style');ps.id='pageSizeStyle';document.head.appendChild(ps)}
  ps.textContent=a5?'@media print{@page{size:A5 portrait;margin:0}}':'@media print{@page{size:A4 portrait;margin:10mm}}';
  const imgs=[...pa.querySelectorAll('img')];
  Promise.all(imgs.map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r;setTimeout(r,2500)}))).then(()=>window.print());
}
/* ---------- Simpan kartu sebagai PDF / JPEG (digambar di canvas, tanpa pustaka tambahan) ---------- */
const KX={s:200/25.4,ff:'Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Arial,sans-serif',mono:'ui-monospace,SFMono-Regular,Menlo,Consolas,"Courier New",monospace',ink:'#111',line:'#1f2b46',grey:'#444'};
function kxCanvas(w,h){const c=document.createElement('canvas');c.width=Math.round(w*KX.s);c.height=Math.round(h*KX.s);const g=c.getContext('2d');g.scale(c.width/w,c.height/h);g.fillStyle='#fff';g.fillRect(0,0,w,h);g.textBaseline='alphabetic';return [c,g]}
function kxRR(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
/** Tulis teks; ukuran mengecil bila terlalu panjang, lalu dipotong dengan "…". y = baseline. */
function kxText(g,t,x,y,o){
  t=String(t??'');let sz=o.size;const fam=o.family||KX.ff,wt=o.weight||400,min=o.min||sz*.7;
  const set=()=>g.font=`${wt} ${sz}px ${fam}`;set();
  if(o.maxW){while(g.measureText(t).width>o.maxW&&sz>min){sz-=.1;set()}if(g.measureText(t).width>o.maxW){while(t.length>1&&g.measureText(t+'…').width>o.maxW)t=t.slice(0,-1);t+='…'}}
  g.fillStyle=o.color||KX.ink;g.textAlign=o.align||'left';g.fillText(t,x,y);g.textAlign='left';
}
function kxLine(g,x1,y1,x2,y2,w,color,dash){g.save();g.strokeStyle=color;g.lineWidth=w;if(dash)g.setLineDash(dash);g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();g.restore()}
function kxImg(src){return new Promise(res=>{if(!src)return res(null);const i=new Image();let done=false;const fin=v=>{if(!done){done=true;res(v)}};i.crossOrigin='anonymous';
  i.onload=()=>{try{const t=document.createElement('canvas');t.width=t.height=1;const tg=t.getContext('2d');tg.drawImage(i,0,0,1,1);tg.getImageData(0,0,1,1);fin(i)}catch(e){fin(null)}};
  i.onerror=()=>fin(null);setTimeout(()=>fin(null),6000);i.src=src})}
async function kxAssets(){
  const url=loginUrl(),S=state.sekolah,a={url,logo:null,qr:null};
  try{if(window.qrcode){const q=qrcode(0,'M');q.addData(url);q.make();const n=q.getModuleCount();a.qr={n,dark:(r,c)=>q.isDark(r,c)}}}catch(e){}
  if(!a.qr){const im=await kxImg('https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=0&data='+encodeURIComponent(url));if(im)a.qr={img:im}}
  if(S.logo)a.logo=await kxImg(driveUrl(S.logo));
  return a;
}
function kxQR(g,x,y,size,qr){
  if(!qr){g.strokeStyle='#999';g.lineWidth=.3;g.strokeRect(x,y,size,size);kxText(g,'QR tidak tersedia',x+size/2,y+size/2,{size:size/10,align:'center',color:'#777'});return}
  if(qr.img){g.drawImage(qr.img,x,y,size,size);return}
  const m=size/qr.n;g.fillStyle='#000';
  for(let r=0;r<qr.n;r++)for(let c=0;c<qr.n;c++)if(qr.dark(r,c))g.fillRect(x+c*m,y+r*m,m+.03,m+.03);
}
/** Kop kartu: logo kiri, tulisan di tengah kartu. Mengembalikan tinggi kop. */
function kxHead(g,x,y,w,L,f,logo){
  const S=state.sekolah;
  if(logo){const r=Math.min(L/logo.width,L/logo.height),lw=logo.width*r,lh=logo.height*r;g.drawImage(logo,x+(L-lw)/2,y+(L-lh)/2,lw,lh)}
  else{g.fillStyle='#2457d6';kxRR(g,x,y,L,L,L*.22);g.fill();kxText(g,'CBT',x+L/2,y+L/2+f[0]*.36,{size:f[0]*1.05,weight:900,color:'#fff',align:'center'})}
  const lines=[['KARTU PESERTA CBT TKA SD',f[0],900],[S.namaSekolah||'Nama Sekolah',f[1],700]];
  if(S.tahunAjaran)lines.push(['Tahun Ajaran '+S.tahunAjaran,f[2],800]);
  const lh=lines.map(l=>l[1]*1.3),th=lh.reduce((a,b)=>a+b,0),H=Math.max(L,th),cx=x+w/2,mw=w-2*(L+1.5);
  let yy=y+(H-th)/2;lines.forEach((l,i)=>{yy+=lh[i];kxText(g,l[0],cx,yy-l[1]*.3,{size:l[1],weight:l[2],align:'center',maxW:mw,color:i===2?'#222':KX.ink})});
  return H;
}
function kxRows(g,x,y,w,x0,lab,rh,f,fm){
  const rows=[['Nama',x0.nama,700,0],['NISN',x0.nisn||'-',400,0],['Kelas',x0.kelas||'-',400,0],['Username',x0.username,700,1],['Password',x0.password,700,1]];
  rows.forEach((r,i)=>{const b=y+i*rh+rh*.68;kxText(g,r[0],x,b,{size:f,color:KX.grey});kxText(g,':',x+lab-1.6,b,{size:f,color:KX.grey});
    if(r[0]==='Password'&&!r[1]){kxLine(g,x+lab,b+.4,x+lab+Math.min(42,w-lab-2),b+.4,.25,'#333',[.5,.5])}
    else kxText(g,r[1],x+lab,b,{size:r[3]?fm:f,weight:r[2],family:r[3]?KX.mono:KX.ff,maxW:w-lab})});
  return rows.length*rh;
}
/** Halaman A5 penuh dengan kartu besar di tengah (atas-bawah, kiri-kanan). */
function kxDrawA5(x,a){
  const W=124,P=8,IW=W-2*P,[cc,g]=kxCanvas(W,205);const px=.2646;let y=7;
  y+=kxHead(g,P,y,IW,14.8,[13*px,17*px,12*px],a.logo)+2.6;
  kxLine(g,P,y,W-P,y,.53,KX.line);y+=2.4;
  y+=kxRows(g,P,y,IW,x,25.4,7.6,14*px,18*px)+3;
  const Q=46,qx=(W-Q)/2;g.strokeStyle='#c9d3e6';g.lineWidth=.26;kxRR(g,qx,y,Q,Q,2.6);g.stroke();kxQR(g,qx+2.5,y+2.5,Q-5,a.qr);y+=Q+5;
  kxText(g,'Scan QR code ini untuk membuka aplikasi',W/2,y,{size:13*px,weight:700,align:'center'});y+=3;
  const steps=['1.  Scan QR code di atas atau buka alamat di bawah.','2.  Pilih "Masuk sebagai: Siswa".','3.  Masukkan username dan password di kartu ini.','4.  Masukkan token ujian yang dibacakan pengawas.'],sl=12*px*1.6,sh=steps.length*sl+4.4;
  g.fillStyle='#f3f6fc';kxRR(g,P,y,IW,sh,2.4);g.fill();steps.forEach((s,i)=>kxText(g,s,P+3.4,y+2.2+i*sl+sl*.7,{size:12*px,maxW:IW-6}));y+=sh+2.6;
  kxLine(g,P,y,W-P,y,.26,'#999',[1,.8]);y+=4.2;
  kxText(g,a.url,W/2,y,{size:11*px,color:KX.grey,align:'center',maxW:IW,min:7*px});y+=7;
  const H=y,[c,pg]=kxCanvas(148,210),ox=(148-W)/2,oy=(210-H)/2;
  pg.drawImage(cc,0,0,cc.width,Math.round(H*KX.s),ox,oy,W,H);
  pg.strokeStyle=KX.line;pg.lineWidth=.53;kxRR(pg,ox,oy,W,H,3.7);pg.stroke();
  return c;
}
/** Kartu kecil untuk lembar A4 (8 kartu per halaman). */
function kxDrawSmall(x,a,W=92.5,H=64){
  const [c,g]=kxCanvas(W,H),P=3.2,IW=W-2*P,px=.2646;let y=2.6;
  y+=kxHead(g,P,y,IW,10,[11*px,12.5*px,10*px],a.logo)+1.8;kxLine(g,P,y,W-P,y,.4,KX.line);y+=1.2;
  const Q=21,rh=6.2;kxRows(g,P,y,IW-Q-2,x,18,rh,11.5*px,13*px);
  const qy=y+(rh*5-Q)/2-1.2;kxQR(g,W-P-Q,qy,Q,a.qr);kxText(g,'Scan untuk login',W-P-Q/2,qy+Q+2.2,{size:7.5*px,color:KX.grey,align:'center'});
  y+=rh*5+1.6;kxLine(g,P,y,W-P,y,.26,'#999',[1,.8]);kxText(g,'Masuk di: '+a.url,P,y+3.6,{size:9*px,color:KX.grey,maxW:IW,min:6*px});
  g.strokeStyle=KX.line;g.lineWidth=.4;kxRR(g,.2,.2,W-.4,H-.4,2.6);g.stroke();
  return c;
}
function kxJpegBytes(c){const b=atob(c.toDataURL('image/jpeg',.92).split(',')[1]),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}
/** PDF sederhana: tiap halaman berisi gambar JPEG. pages=[{w,h,imgs:[{c,x,y,w,h}]}] (satuan mm). */
function kxPdf(pages){
  const enc=new TextEncoder(),parts=[],off=[];let len=0;const push=d=>{const b=typeof d==='string'?enc.encode(d):d;parts.push(b);len+=b.length};
  const pt=v=>(v*72/25.4).toFixed(2);let n=3;pages.forEach(p=>{p.id=n++;p.cid=n++;p.imgs.forEach(im=>im.id=n++)});
  const obj=(id,...ch)=>{off[id]=len;push(id+' 0 obj\n');ch.forEach(push);push('\nendobj\n')};
  push('%PDF-1.4\n%ÿÿ\n');
  obj(1,'<</Type/Catalog/Pages 2 0 R>>');
  obj(2,`<</Type/Pages/Kids[${pages.map(p=>p.id+' 0 R').join(' ')}]/Count ${pages.length}>>`);
  pages.forEach(p=>{
    obj(p.id,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pt(p.w)} ${pt(p.h)}]/Resources<</XObject<<${p.imgs.map(im=>`/I${im.id} ${im.id} 0 R`).join('')}>>>>/Contents ${p.cid} 0 R>>`);
    const cs=p.imgs.map(im=>`q ${pt(im.w)} 0 0 ${pt(im.h)} ${pt(im.x)} ${pt(p.h-im.y-im.h)} cm /I${im.id} Do Q`).join('\n');
    obj(p.cid,`<</Length ${enc.encode(cs).length}>>stream\n${cs}\nendstream`);
    p.imgs.forEach(im=>{const b=kxJpegBytes(im.c);obj(im.id,`<</Type/XObject/Subtype/Image/Width ${im.c.width}/Height ${im.c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>stream\n`,b,'\nendstream')});
  });
  const x=len;push(`xref\n0 ${n}\n0000000000 65535 f \n`);for(let i=1;i<n;i++)push(String(off[i]).padStart(10,'0')+' 00000 n \n');
  push(`trailer\n<</Size ${n}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(parts,{type:'application/pdf'});
}
function kxSave(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000)}
const kxName=s=>String(s||'kartu').replace(/[^\w-]+/g,'_');
/** fmt: 'pdf' | 'jpeg'. a5=true: 1 kartu per halaman A5; false: 8 kartu per halaman A4. */
async function saveCards(list,withPw,a5,fmt,name){
  if(!list||!list.length){toast('Tidak ada data kartu.');return}
  toast(fmt==='pdf'?'Menyiapkan PDF...':'Menyiapkan JPEG...');
  try{
    const a=await kxAssets();if(!a.qr)toast('QR code gagal dibuat. Periksa koneksi internet.');
    const L=list.map(x=>withPw?x:{...x,password:''});
    if(fmt==='jpeg'){
      for(const x of L){const c=kxDrawA5(x,a);await new Promise(r=>c.toBlob(b=>{kxSave(b,'kartu_'+kxName(x.username||x.nama)+'.jpg');r()},'image/jpeg',.92));if(L.length>1)await new Promise(r=>setTimeout(r,400))}
      toast('JPEG tersimpan.');return;
    }
    let pages;
    if(a5)pages=L.map(x=>({w:148,h:210,imgs:[{c:kxDrawA5(x,a),x:0,y:0,w:148,h:210}]}));
    else{pages=[];for(let i=0;i<L.length;i+=8)pages.push({w:210,h:297,imgs:L.slice(i,i+8).map((x,j)=>({c:kxDrawSmall(x,a),x:10+(j%2)*97.5,y:10+Math.floor(j/2)*69,w:92.5,h:64}))})}
    kxSave(kxPdf(pages),(name||'kartu_peserta')+'.pdf');toast('PDF tersimpan.');
  }catch(e){toast('Gagal menyimpan: '+e.message)}
}
function downloadKartuXlsx(){const h=state.kartu&&state.kartu.hasil;if(!h)return;downloadTable('akun_siswa_'+String(h.kelas).replace(/[^\w-]+/g,'_'),[['Nama','NISN','Kelas','Username','Password'],...h.siswa.map(x=>[x.nama,x.nisn,x.kelas,x.username,x.password])])}

/* ---------- Cetak naskah soal untuk ujian kertas (dari menu Bank Soal) ---------- */
async function cetakSoal(){
  try{
    const d=await ensureAdminKeys(['soal','opsi','stimulus','paket']);
    const aktif=(d.soal||[]).filter(q=>q.Status!=='NONAKTIF');
    const dicentang=(d.soal||[]).filter(q=>SEL.soal.has(String(q.SoalID)));
    if(!aktif.length&&!dicentang.length){toast('Belum ada soal aktif di bank soal.');return}
    const paket=(d.paket||[]).filter(p=>p.Status!=='NONAKTIF');
    const mapel=[...new Set(aktif.map(q=>q.MataPelajaran))].sort();
    const sumber=(dicentang.length?opt('CENTANG','Soal yang dicentang ('+dicentang.length+' soal)',true):'')
      +(paket.length?`<optgroup label="Sesuai paket ujian">${paket.map(p=>opt('P:'+p.PaketID,p.NamaPaket)).join('')}</optgroup>`:'')
      +(mapel.length?`<optgroup label="Semua soal aktif per mata pelajaran">${mapel.map(m=>opt('M:'+m,m)).join('')}</optgroup>`:'');
    openModal('Cetak soal untuk ujian kertas',`<form id="cetakForm" class="form-grid">
      <div class="wide"><label>Ambil soal dari</label><select name="sumber">${sumber}</select></div>
      <div class="wide"><label>Judul kecil (opsional)</label><input name="judul" placeholder="Contoh: Latihan Mapel Bahasa Jawa"></div>
      <div><label>Kelas (boleh dikosongkan)</label><input name="kelas" placeholder="Contoh: 6"></div>
      <div><label>Hari / Tanggal (boleh dikosongkan)</label><input name="tanggal" type="date"></div>
      <div><label>Lama pengerjaan, menit</label><input name="durasi" type="number" min="1" max="600"></div>
      <div class="form-actions wide"><button class="btn primary">🖨 Cetak</button><button type="button" class="btn light" id="cetakPdf">⬇ Simpan PDF</button></div>
      <p class="tiny muted wide" style="margin:0">Simpan PDF langsung membuat file PDF (ukuran A4) tanpa membuka jendela cetak.</p></form>`);
    const F=$('cetakForm'),E=F.elements;
    const paketDipilih=()=>E.sumber.value.startsWith('P:')?paket.find(p=>p.PaketID===E.sumber.value.slice(2)):null;
    const isi=()=>{const p=paketDipilih();E.judul.value=p?p.NamaPaket:'';E.durasi.value=p?p.DurasiMenit||'':''};
    E.sumber.onchange=isi;isi();
    const siapkan=()=>{
      const p=paketDipilih(),v=E.sumber.value;
      const list=v==='CENTANG'?dicentang:p?soalPaket(p,aktif):aktif.filter(q=>q.MataPelajaran===v.slice(2));
      if(!list.length){toast('Tidak ada soal aktif untuk pilihan ini.');return null}
      const info={judul:E.judul.value.trim(),kelas:E.kelas.value.trim(),tanggal:E.tanggal.value,durasi:E.durasi.value.trim()};
      const mp=[...new Set(list.map(q=>q.MataPelajaran))].join(', ');
      return {html:naskahHtml(kelompokBacaan(list),d,mp,info),nama:['Soal',mp,info.judul,info.kelas].filter(Boolean).join(' ')};
    };
    F.onsubmit=e=>{
      e.preventDefault();
      const n=siapkan();if(!n)return;
      closeModal();
      printHtmlA4(n.html,true,n.nama,true);
    };
    $('cetakPdf').onclick=()=>{
      const n=siapkan();if(!n)return;
      closeModal();
      simpanNaskahPdf(n.html,n.nama);
    };
  }catch(e){toast(e.message)}
}
/* ---------- Simpan naskah soal langsung sebagai file PDF (A4, tanpa dialog cetak) ---------- */
function kxMuatH2C(){
  if(window.html2canvas)return Promise.resolve();
  return new Promise((ok,gagal)=>{
    const sc=document.createElement('script');
    sc.src='https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    sc.onload=()=>window.html2canvas?ok():gagal(new Error('Pustaka PDF tidak termuat.'));
    sc.onerror=()=>gagal(new Error('Pustaka PDF gagal diunduh. Periksa koneksi internet.'));
    document.head.appendChild(sc);
  });
}
async function simpanNaskahPdf(html,nama){
  toast('Menyiapkan PDF...');
  let stage=null;
  try{
    await kxMuatH2C();
    const PX=96/25.4,CW=180,MT=15,MB=18,H=(297-MT-MB)*PX;           /* lebar isi 180 mm, tinggi isi 264 mm */
    stage=document.createElement('div');stage.id='pdfStage';
    stage.style.cssText='position:absolute;left:-10000px;top:0;width:'+CW+'mm;background:#fff;color:#000';
    stage.innerHTML=html;document.body.appendChild(stage);
    if(window.renderMathInElement){try{renderMathInElement(stage,MATH_OPT)}catch(e){}}
    await Promise.all([...stage.querySelectorAll('img')].map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r;setTimeout(r,4000)})));
    if(document.fonts&&document.fonts.ready){try{await document.fonts.ready}catch(e){}}
    const root=stage.firstElementChild||stage,total=Math.ceil(stage.scrollHeight),top0=stage.getBoundingClientRect().top;
    /* titik potong halaman: blok soal tidak dipotong di tengah, kecuali satu blok lebih tinggi dari satu halaman */
    const starts=[0];let cur=0;
        /* tabel dipotong per baris; .ba-break memaksa halaman baru */
    const unit=[...root.children].flatMap(c=>c.tagName==='TABLE'?[...c.querySelectorAll('tr')]:[c]);
    unit.forEach(b=>{
      const r=b.getBoundingClientRect(),t=r.top-top0,bt=r.bottom-top0;
      if(b.classList.contains('ba-break')){ if(t>cur+1){cur=t;starts.push(cur)} return; }
      if(bt-cur>H){
        if(t>cur+1){cur=t;starts.push(cur)}
        while(bt-cur>H){cur+=H;starts.push(cur)}
      }
    });
    const w=Math.round(CW*PX),scale=Math.max(1,Math.min(2,Math.sqrt(16e6/(w*total)),15000/total));
    const big=await html2canvas(stage,{scale,useCORS:true,backgroundColor:'#ffffff',logging:false,imageTimeout:8000,scrollX:0,scrollY:0,
      onclone:d=>{const x=d.getElementById('pdfStage');if(x){x.style.left='0';x.style.top='0'}}});
    const pages=starts.map((st,i)=>{
      const h=Math.min(H,(i+1<starts.length?starts[i+1]:total)-st);
      if(h<2)return null;
      const c=document.createElement('canvas');c.width=big.width;c.height=Math.max(1,Math.round(h*scale));
      const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
      g.drawImage(big,0,Math.round(st*scale),big.width,c.height,0,0,c.width,c.height);
      return {w:210,h:297,imgs:[{c,x:15,y:MT,w:CW,h:h/PX}]};
    }).filter(Boolean);
    const berkas=String(nama||'Soal').replace(/[\\\/:*?"<>|]+/g,' ').trim().replace(/\s+/g,'_').slice(0,90)||'Soal';
    kxSave(kxPdf(pages),berkas+'.pdf');
    toast('PDF tersimpan ('+pages.length+' halaman).');
  }catch(e){toast('Gagal membuat PDF: '+e.message)}
  finally{if(stage&&stage.parentNode)stage.remove()}
}
/* Pilihan soal mengikuti pengaturan paket (sama dengan server), tetapi tanpa diacak */
function soalPaket(p,aktif){
  const baca=(x,def)=>{try{const r=JSON.parse(String(x||''));return r==null?def:r}catch(e){return def}};
  let qs=aktif.filter(q=>q.MataPelajaran===p.MataPelajaran);
  const pilih=baca(p.SoalJSON,[]),materi=baca(p.FilterMateri,[]),komposisi=baca(p.KomposisiLevel,null);
  if(pilih.length)qs=pilih.map(id=>qs.find(q=>q.SoalID===id)).filter(Boolean);
  else if(materi.length){const m=materi.map(x=>String(x).trim().toLowerCase());qs=qs.filter(q=>m.includes(String(q.Materi).trim().toLowerCase()))}
  if(komposisi){
    const lv=q=>{const l=String(q.TingkatKesulitan||'').trim().toLowerCase();return l==='mudah'?'Mudah':(l==='sulit'||l==='sukar')?'Sulit':'Sedang'};
    const sisa={...komposisi},total=['Mudah','Sedang','Sulit'].reduce((a,l)=>a+Number(sisa[l]||0),0),ambil=new Set();
    kelompokBacaan(qs).forEach(q=>{if(Number(sisa[lv(q)])>0){sisa[lv(q)]--;ambil.add(q.SoalID)}});
    qs.forEach(q=>{if(ambil.size<total)ambil.add(q.SoalID)});
    return qs.filter(q=>ambil.has(q.SoalID));
  }
  const n=Number(p.JumlahSoal);
  return n>0?kelompokBacaan(qs).slice(0,n):qs;
}
/* Soal dengan teks bacaan yang sama diletakkan berurutan */
function kelompokBacaan(list){
  const g=new Map();
  list.forEach(q=>{const k=q.StimulusID?'S:'+q.StimulusID:'Q:'+q.SoalID;if(!g.has(k))g.set(k,[]);g.get(k).push(q)});
  return [...g.values()].flat();
}
function naskahHtml(list,d,mapel,info){
  const S=state.sekolah||{},gbr=(u,c)=>String(u||'').trim()?`<img class="${c}" src="${esc(driveUrl(u))}" alt="">`:'';
  const tgl=info.tanggal?new Date(info.tanggal+'T00:00:00').toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'';
  const isian=(l,v)=>`<div class="ls-isi"><span>${l}</span><span>:</span><span>${esc(v)}</span></div>`;
  let bacaan='';
  const butir=list.map((q,i)=>{
    const tipe=q.TipeSoal||'PG';
    const ops=(d.opsi||[]).filter(o=>o.SoalID===q.SoalID).sort((a,b)=>String(a.KodeOpsi).localeCompare(String(b.KodeOpsi)));
    const st=q.StimulusID&&q.StimulusID!==bacaan?(d.stimulus||[]).find(s=>s.StimulusID===q.StimulusID):null;
    bacaan=q.StimulusID||'';
    let jawab;
    if(tipe==='BS')jawab=ops.map(o=>`<div class="ls-bs"><span>${esc(o.TeksOpsi)}${gbr(o.GambarURL,'ls-gopsi')}</span><span>Benar / Salah</span></div>`).join('');
    else{
      /* pilihan pendek disusun dua kolom (a c / b d) agar hemat kertas */
      const pendek=ops.length>2&&ops.every(o=>String(o.TeksOpsi||'').length<=28&&!String(o.GambarURL||'').trim());
      jawab=`<div class="ls-ops${pendek?' dua':''}"${pendek?` style="grid-template-rows:repeat(${Math.ceil(ops.length/2)},auto)"`:''}>${ops.map((o,k)=>`<div class="ls-op"><span>${String.fromCharCode(97+k)}.</span><span>${esc(o.TeksOpsi)}${gbr(o.GambarURL,'ls-gopsi')}</span></div>`).join('')}</div>`;
    }
    const petunjuk=tipe==='PGK'?'(Jawaban benar lebih dari satu.)':tipe==='BS'?'(Lingkari Benar atau Salah.)':'';
    let bac='';
    if(st){
      const jl=String(st.Judul||'').trim(),tk=String(st.Teks||'').trim(),satu=tk&&tk.length<=60&&!/\n/.test(tk)&&!String(st.GambarURL||'').trim();
      bac=satu?`<div class="ls-bacaan ls-satu"><b>${esc(jl)}</b> <span>${esc(tk)}</span></div>`
        :`<div class="ls-bacaan"><b>${esc(jl)}</b>${tk?`<div>${esc(tk)}</div>`:''}${gbr(st.GambarURL,'ls-gbr')}</div>`;
    }
    return `<div class="ls-blok">
      <div class="ls-soal"><span>${i+1}.</span><div>${bac}<div class="ls-tanya">${esc(q.Pertanyaan)}</div>${petunjuk?`<i class="ls-petunjuk">${petunjuk}</i>`:''}${gbr(q.GambarURL,'ls-gbr')}${jawab}</div></div></div>`;
  }).join('');
  return `<div class="ls">
    <div class="ls-kop">${S.namaSekolah?`<b>${esc(S.namaSekolah.toUpperCase())}</b>`:''}${S.tahunAjaran?`<div>Tahun Ajaran ${esc(S.tahunAjaran)}</div>`:''}</div>
    <div class="ls-judul"><b>LEMBAR SOAL</b><div>${esc(mapel.toUpperCase())}</div>${info.judul?`<div>${esc(info.judul)}</div>`:''}</div>
    <div class="ls-id">${isian('Nama','')}${isian('Kelas',info.kelas)}${isian('Mata Pelajaran',mapel)}${isian('Hari / Tanggal',tgl)}${isian('Lama Pengerjaan',info.durasi?info.durasi+' menit':'')}</div>
    ${butir}</div>`;
}

/* ---------- Pengaturan ---------- */
function setCacheGet(){
  if(!state.setData){try{state.setData=JSON.parse(localStorage.getItem('cbt_setcache')||'null')}catch(e){}}
  return state.setData||null;
}
function setCachePut(v){state.setData=v;try{localStorage.setItem('cbt_setcache',JSON.stringify(v))}catch(e){}}
/* Dipakai setelah menyimpan: balasan lama yang masih di jalan diabaikan */
function setCachePatch(p){state.setRev=(state.setRev||0)+1;state._setJalan=null;const c=setCacheGet();if(c)setCachePut({...c,...p})}
function mintaSettings(){
  if(state._setJalan)return state._setJalan;
  const rev=state.setRev||0,tok=state.token;
  const p=callTO(45000,'apiGetSettings',tok)
    .then(v=>{if(state.token===tok&&(state.setRev||0)===rev)setCachePut(v);return v})
    .finally(()=>{if(state._setJalan===p)state._setJalan=null});
  state._setJalan=p;return p;
}
async function renderSettings(tk){
  const lama=setCacheGet(),segar=mintaSettings();
  if(!lama){
    $('adminContent').innerHTML='<div class="empty">Memuat pengaturan...</div>';
    const v=await segar;if(tk===state.navTicket)paintSettings(v);
    return;
  }
  paintSettings(lama);   // langsung tampil dari simpanan
  /* dikunci sebentar agar data lama tidak tersimpan menimpa data terbaru */
  const els=[...$('adminContent').querySelectorAll('#setForm input,#setForm select,#setForm button,#bkKeep,#bkDaily,#bkNow,#bkList')];
  els.forEach(e=>e.disabled=true);
  segar.then(v=>{
    if(tk!==state.navTicket)return;
    if(JSON.stringify(v)!==JSON.stringify(lama))paintSettings(v);
    else els.forEach(e=>e.disabled=false);
  }).catch(e=>{if(tk===state.navTicket)toast(e.message+' Buka ulang menu Pengaturan.')});
}
function paintSettings(v){
  const yn=(n,cur,a,b)=>`<select name="${n}">${opt(a[0],a[1],cur!==b[0])}${opt(b[0],b[1],cur===b[0])}</select>`;
  $('adminContent').innerHTML=pageHead('Pengaturan','Identitas sekolah tampil di halaman login, panel siswa, ujian, dan kartu peserta.')
  +`<div class="panel form-panel"><h3>Tampilan</h3><p class="tiny muted" style="margin:0">Pilih tema aplikasi. Perubahan langsung berlaku dan tersimpan di browser perangkat ini.</p><div class="theme-grid" id="themeGrid">${THEMES.map(t=>`<button type="button" class="theme-opt${getTheme()===t[0]?' on':''}" data-theme-pick="${t[0]}"><div class="theme-prev ${t[3]}"><i></i><span><em></em><em></em><em></em></span></div><b>${t[1]}</b><small>${t[2]}</small></button>`).join('')}</div></div>
  <form id="setForm"><div class="panel form-panel"><h3>Identitas sekolah</h3><div class="form-grid">
    <div><label>Nama sekolah *</label><input name="NAMA_SEKOLAH" required value="${esc(v.NAMA_SEKOLAH==='Nama Sekolah'?'':v.NAMA_SEKOLAH)}" placeholder="Contoh: SD Negeri 1 Sukamaju"></div>
    <div><label>NPSN</label><input name="NPSN" value="${esc(v.NPSN)}"></div>
    <div class="wide"><label>Alamat</label><input name="ALAMAT_SEKOLAH" value="${esc(v.ALAMAT_SEKOLAH)}"></div>
    <div><label>Tahun ajaran</label><input name="TAHUN_AJARAN" value="${esc(v.TAHUN_AJARAN)}" placeholder="2026/2027"></div>
    <div><label>Kota / kabupaten</label><input name="KOTA" value="${esc(v.KOTA)}"></div>
    <div><label>Kepala sekolah</label><input name="KEPALA_SEKOLAH" value="${esc(v.KEPALA_SEKOLAH)}"></div>
    <div><label>NIP kepala sekolah</label><input name="NIP_KEPALA" value="${esc(v.NIP_KEPALA)}"></div>
    <div class="wide"><label>URL logo sekolah</label><div class="logo-field"><span class="logo-prev" id="logoPrev"></span><input name="LOGO_URL" value="${esc(v.LOGO_URL)}" placeholder="https://... atau link Google Drive (akses: siapa saja yang memiliki link)"></div></div>
  </div></div>
  <div class="panel form-panel"><h3>Anti-curang saat ujian</h3><div class="form-grid">
    <div><label>Deteksi pindah tab / aplikasi</label>${yn('ANTI_CURANG',v.ANTI_CURANG,['AKTIF','Aktif — dicatat sebagai pelanggaran'],['NONAKTIF','Nonaktif'])}</div>
    <div><label>Wajib layar penuh</label>${yn('WAJIB_LAYAR_PENUH',v.WAJIB_LAYAR_PENUH,['YA','Ya'],['TIDAK','Tidak'])}</div>
    <div class="wide"><label>Kamera saat ujian</label><select name="MODE_KAMERA">${opt('WAJIB','Wajib untuk semua siswa',v.MODE_KAMERA==='WAJIB')}${opt('TANPA_KAMERA_BOLEH','Wajib, kecuali tanpa kamera',v.MODE_KAMERA!=='WAJIB'&&v.MODE_KAMERA!=='TIDAK_WAJIB')}${opt('TIDAK_WAJIB','Tidak wajib',v.MODE_KAMERA==='TIDAK_WAJIB')}</select><p class="tiny muted field-note"><b>Wajib untuk semua siswa:</b> tanpa kamera tidak bisa ujian. <b>Kecuali tanpa kamera:</b> perangkat yang memang tidak punya kamera tetap boleh ujian. <b>Tidak wajib:</b> kamera dipakai jika ada. Pada dua mode "Wajib", siswa yang menolak izin kamera tetap diblokir. Siswa tanpa kamera tidak punya foto pemantauan, jadi perlu diawasi langsung.</p></div>
    <div><label>Batas pelanggaran</label><input name="MAKS_PELANGGARAN" type="number" min="0" max="50" value="${esc(v.MAKS_PELANGGARAN||0)}"><p class="tiny muted field-note">0 = hanya dicatat. Misalnya 3 = ujian otomatis dikumpulkan pada pelanggaran ke-3.</p></div>
  </div><p class="tiny muted">Di iPhone/iPad layar penuh tidak didukung browser, jadi yang aktif hanya deteksi pindah aplikasi.</p></div>
  <div class="form-actions sticky-actions"><button class="btn primary">Simpan pengaturan</button></div></form>
  <div class="panel form-panel"><h3>Backup database</h3><p class="tiny muted">Salinan spreadsheet disimpan di folder <b>Backup CBT TKA SD</b> pada Google Drive pemilik script. Backup terakhir: <b id="bkLast">${esc(v.BACKUP_TERAKHIR||'belum pernah')}</b>.</p>
    <div class="form-grid"><div><label>Jumlah backup disimpan</label><input id="bkKeep" type="number" min="1" max="100" value="${esc(v.BACKUP_SIMPAN||14)}"></div><div><label>Backup harian otomatis (sekitar pukul 01.00)</label><select id="bkDaily">${opt('1','Aktif',v.backupHarian)}${opt('','Nonaktif',!v.backupHarian)}</select></div></div>
    <div class="form-actions"><button type="button" class="btn primary" id="bkNow">Backup sekarang</button><button type="button" class="btn light" id="bkList">Lihat daftar backup</button></div><div id="bkInfo"></div></div>
  ${v.triggerSesi?'':'<div class="notice">Penutupan otomatis sesi ujian belum terpasang. Jalankan <b>pasangTriggerSesi()</b> sekali dari editor Apps Script.</div>'}`;
  $('themeGrid').onclick=e=>{const b=e.target.closest('[data-theme-pick]');if(!b)return;setTheme(b.dataset.themePick);document.querySelectorAll('#themeGrid .theme-opt').forEach(x=>x.classList.toggle('on',x===b));toast('Tema diterapkan: '+(THEMES.find(x=>x[0]===b.dataset.themePick)||[])[1])};
  const F=$('setForm'),lp=()=>{const u=F.elements.LOGO_URL.value.trim();$('logoPrev').innerHTML=u?`<img src="${esc(driveUrl(u))}" alt="" onerror="this.replaceWith(document.createTextNode('✕'))">`:'—'};lp();F.elements.LOGO_URL.oninput=debounce(lp,400);
    F.onsubmit=async e=>{e.preventDefault();const x=Object.fromEntries(new FormData(F)),b=F.querySelector('button.primary');b.disabled=true;toast('Menyimpan...');try{await call('apiSaveSettings',state.token,x);setCachePatch(x);toast('Pengaturan tersimpan');loadBranding()}catch(err){toast(err.message)}b.disabled=false};
  $('bkKeep').onchange=async()=>{const n=$('bkKeep').value;try{await call('apiSaveSettings',state.token,{BACKUP_SIMPAN:n});setCachePatch({BACKUP_SIMPAN:n});toast('Tersimpan')}catch(err){toast(err.message)}};
  $('bkDaily').onchange=async()=>{try{const r=await call('apiBackupTrigger',state.token,!!$('bkDaily').value);setCachePatch({backupHarian:r.harian});toast(r.harian?'Backup harian aktif':'Backup harian dimatikan')}catch(err){toast(err.message)}};
  $('bkNow').onclick=async()=>{const b=$('bkNow');b.disabled=true;toast('Membuat backup...');try{const r=await call('apiBackupNow',state.token),t=String(r.nama).replace('Backup CBT TKA SD ','');setCachePatch({BACKUP_TERAKHIR:t});$('bkLast').textContent=t;$('bkInfo').innerHTML=`<div class="info-box">Backup dibuat: <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.nama)}</a>${r.dihapus?` · ${r.dihapus} backup lama dihapus`:''}</div>`}catch(err){$('bkInfo').innerHTML=`<div class="notice">${esc(err.message)}</div>`}b.disabled=false};
  $('bkList').onclick=async()=>{try{const r=await call('apiBackupList',state.token);$('bkInfo').innerHTML=r.files.length?`<div class="info-box"><a href="${esc(r.folderUrl)}" target="_blank" rel="noopener">Buka folder backup</a>${table(['Nama file','Dibuat'],r.files.map(f=>[`<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.nama)}</a>`,dateText(f.tanggal)]))}</div>`:'<div class="info-box">Belum ada backup.</div>'}catch(err){$('bkInfo').innerHTML=`<div class="notice">${esc(err.message)}</div>`}};
}

/* ---------- Akun admin ---------- */
/* ---------- Peran guru: hanya mapel yang diampu ---------- */
const GURU_PAGES=['dashboard','questions','stimulus','packages','schedules','results','account'];
const isGuru=()=>!!(state.profile&&state.profile.role==='GURU');
const myMapel=()=>(isGuru()&&Array.isArray(state.profile.mapel))?state.profile.mapel:[];
function applyRoleUI(){
  const g=isGuru(); muatFoto();
  document.querySelectorAll('#adminView [data-admin-only]').forEach(el=>el.classList.toggle('hidden',g));
  const rl=$('adminRoleLabel');if(rl)rl.textContent=g?('Guru · '+(myMapel().join(', ')||'-')):'Administrator';
}
/* Halaman Data Guru (khusus admin) */
function mintaGuru(){const p=call('apiListGuru',state.token);p.catch(()=>{});return p}
async function renderTeachers(tk,tanpaSegar){
  const ed=state.edit.guru,v=ed||{};
  const pre=state._guruPre;state._guruPre=null;
  let list=state.adminData.guru,dariCache=!!list;
  if(!list){
    $('adminContent').innerHTML='<div class="empty">Memuat data guru...</div>';
    try{list=await (pre||mintaGuru())}catch(e){toast(e.message);return}
    if(tk!==undefined&&tk!==state.navTicket)return;
    state.adminData.guru=list;
  }
  const pilih=new Set(v.mapel||[]),semua=mapelList();
  pilih.forEach(m=>{if(semua.indexOf(m)<0)semua.push(m)});
  const boxes=semua.map(m=>`<label class="chk"><input type="checkbox" name="mapel" value="${esc(m)}"${pilih.has(m)?' checked':''}><span>${esc(m)}</span></label>`).join('');
  $('adminContent').innerHTML=pageHead('Data guru','Buat akun guru dan tentukan mata pelajaran yang diampu. Guru hanya dapat mengelola soal, paket, jadwal, token, dan hasil ujian untuk mapelnya.')
  +`<div class="panel form-panel"><h3>${formTitle('guru','guru')}</h3><form id="guruForm" class="form-grid"><div><label>Nama guru *</label><input name="nama" required value="${esc(v.nama||'')}"></div><div><label>Username *</label><input name="username" required autocomplete="off" value="${esc(v.username||'')}"></div><div class="wide"><label>${ed?'Password baru (kosongkan bila tidak diubah)':'Password awal * (min. 6 karakter)'}</label><input name="password" type="text" autocomplete="new-password" minlength="6"${ed?'':' required'}></div><div class="wide"><label>Mata pelajaran yang diampu *</label><div class="chk-list">${boxes}</div><input id="guruMapelBaru" placeholder="Mapel lain (pisahkan dengan koma), contoh: Fikih, Akidah Akhlak" style="margin-top:8px"></div><div class="form-actions"><button class="btn primary">${ed?'Simpan perubahan':'Simpan guru'}</button>${cancelBtn('guru')}</div></form></div>`
  +listPanel('guru','Daftar guru',['Nama','Username','Mata Pelajaran','Status','Aksi'],list,g=>[g.nama,g.username,g.mapel.join(' ')].join(' '),
    g=>[esc(g.nama),`<span class="k-mono">${esc(g.username)}</span>`,g.mapel.map(m=>`<span class="pill">${esc(m)}</span>`).join(' '),pillStatus(g.status),actBtns('guru',g.id,g.status)],
    gOpts('guru',gcGuru(list)));
  paintList('guru');
  if(dariCache&&!tanpaSegar){   // tampil dulu dari cache, data terbaru menyusul di belakang layar
    const ad=state.adminData;
    (pre||mintaGuru()).then(l=>{
      const sama=JSON.stringify(l)===JSON.stringify(ad.guru);ad.guru=l;
      const f=document.activeElement;
      if(!sama&&tk===state.navTicket&&ad===state.adminData&&!(f&&f.closest&&f.closest('#guruForm')))renderTeachers(tk,true);
    }).catch(()=>{});
  }
  $('guruForm').onsubmit=async e=>{
    e.preventDefault();
    const f=e.target,mapel=[...f.querySelectorAll('input[name=mapel]:checked')].map(x=>x.value);
    String($('guruMapelBaru').value).split(',').map(x=>x.trim()).filter(Boolean).forEach(m=>mapel.push(m));
    const x={nama:f.nama.value,username:f.username.value,password:f.password.value,mapel};
    if(ed){x.id=ed.id;x.status=ed.status}
    try{await call('apiSaveGuru',state.token,x);toast(ed?'Perubahan tersimpan':'Guru tersimpan');state.edit.guru=null;delete state.adminData.guru;adminPage('teachers')}catch(err){toast(err.message)}
  };
}
async function aksiGuru(act,id,to){
  const rec=(state.adminData.guru||[]).find(g=>String(g.id)===String(id));if(!rec)return;
  if(act==='status'){
    if(to==='NONAKTIF'&&!await confirmBox('Nonaktifkan guru',`Nonaktifkan akun <b>${esc(rec.nama)}</b>? Guru tidak bisa masuk lagi sampai diaktifkan kembali.`,'Nonaktifkan',true))return;
    await call('apiSaveGuru',state.token,{id:rec.id,nama:rec.nama,username:rec.username,mapel:rec.mapel,status:to});
    toast(to==='AKTIF'?'Akun guru diaktifkan':'Akun guru dinonaktifkan');
  }else{
    if(!await confirmBox('Hapus akun guru',`Hapus permanen akun <b>${esc(rec.nama)}</b>? Soal dan paket buatannya tidak ikut terhapus.`,'Hapus',true))return;
    await call('apiDeleteGuru',state.token,rec.id);toast('Akun guru dihapus');
  }
  delete state.adminData.guru;await adminPage('teachers');
}
/* ---------- Foto profil ---------- */
const fotoKey=()=>'cbt_foto_'+((state.profile||{}).id||'');
function paintAvatar(src){
  ['adminAvatar','sheetAvatar'].forEach(id=>{const e=$(id);if(!e)return;
    e.style.backgroundImage=src?`url("${src}")`:'';e.style.backgroundSize=src?'cover':'';e.style.color=src?'transparent':''});
}
function simpanFotoLokal(f){try{localStorage.setItem(fotoKey(),f)}catch(e){}paintAvatar(f)}
function muatFoto(){
  let f='';try{f=localStorage.getItem(fotoKey())||''}catch(e){}
  paintAvatar(f);
  const tok=state.token;if(!tok||state.fotoTok===tok)return;
  state.fotoTok=tok;
  call('apiGetMyPhoto',tok).then(r=>{if(state.token===tok)simpanFotoLokal(r.foto||'')}).catch(()=>{state.fotoTok=null});
}
function renderAccount(){
  $('adminContent').innerHTML=pageHead(isGuru()?'Akun saya':'Akun administrator','Atur foto profil dan password akun yang sedang digunakan.')
  +`<div class="panel form-panel"><h3>Foto profil</h3>
    <input type="file" id="fpFile" accept="image/*">
    <div id="fpEdit" class="hidden" style="margin-top:12px">
      <canvas id="fpCanvas" width="192" height="192" style="width:220px;height:220px;border-radius:50%;touch-action:none;cursor:move;background:#eef1f6"></canvas>
      <p class="tiny muted">Geser foto untuk mengatur posisi.</p>
      <label>Perbesar</label><input type="range" id="fpZoom" min="1" max="3" step="0.01" value="1" style="max-width:260px">
    </div>
    <div class="form-actions"><button type="button" class="btn primary" id="fpSave" disabled>Simpan foto</button><button type="button" class="btn light" id="fpDel">Hapus foto</button></div></div>
  <div class="panel form-panel"><h3>Ganti password</h3><form id="pwForm" class="form-grid"><div class="wide"><label>Password lama *</label><input type="password" name="lama" required autocomplete="current-password"></div><div><label>Password baru * (min. 6 karakter)</label><input type="password" name="baru" required minlength="6" autocomplete="new-password"></div><div><label>Ulangi password baru *</label><input type="password" name="baru2" required minlength="6" autocomplete="new-password"></div><div class="form-actions"><button class="btn primary">Simpan password</button></div></form></div>`;
  const cv=$('fpCanvas'),g=cv.getContext('2d'),S=cv.width;
  let im=null,z=1,x=0,y=0,drag=null;
  const gambar=()=>{
    if(!im)return;
    const k=Math.max(S/im.width,S/im.height)*z,w=im.width*k,h=im.height*k;
    x=Math.min(0,Math.max(S-w,x));y=Math.min(0,Math.max(S-h,y));
    g.fillStyle='#fff';g.fillRect(0,0,S,S);g.drawImage(im,x,y,w,h);
  };
  $('fpFile').onchange=e=>{
    const file=e.target.files[0];if(!file)return;
    const url=URL.createObjectURL(file),i=new Image();
    i.onload=()=>{URL.revokeObjectURL(url);im=i;z=1;$('fpZoom').value=1;
      const k=Math.max(S/i.width,S/i.height);x=(S-i.width*k)/2;y=(S-i.height*k)/2;
      $('fpEdit').classList.remove('hidden');$('fpSave').disabled=false;gambar()};
    i.onerror=()=>{URL.revokeObjectURL(url);toast('File gambar tidak dapat dibaca.')};
    i.src=url;
  };
  $('fpZoom').oninput=e=>{
    if(!im)return;
    const baru=Number(e.target.value),r=baru/z;
    x=S/2-(S/2-x)*r;y=S/2-(S/2-y)*r;z=baru;gambar();
  };
  cv.onpointerdown=e=>{drag=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId)};
  cv.onpointermove=e=>{if(!drag)return;const s=S/cv.clientWidth;x+=(e.clientX-drag[0])*s;y+=(e.clientY-drag[1])*s;drag=[e.clientX,e.clientY];gambar()};
  cv.onpointerup=cv.onpointercancel=()=>{drag=null};
  const kirim=async(f,pesan)=>{try{toast('Menyimpan...');await call('apiSaveMyPhoto',state.token,f);simpanFotoLokal(f);toast(pesan)}catch(err){toast(err.message)}};
  $('fpSave').onclick=()=>kirim(cv.toDataURL('image/jpeg',0.8),'Foto profil tersimpan');
  $('fpDel').onclick=async()=>{if(await confirmBox('Hapus foto','Hapus foto profil?','Hapus',true))kirim('','Foto profil dihapus')};
  $('pwForm').onsubmit=async e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target));if(x.baru!==x.baru2){toast('Password baru dan pengulangannya tidak sama.');return}try{await call('apiChangeAdminPassword',state.token,x.lama,x.baru);toast('Password berhasil diganti');e.target.reset()}catch(err){toast(err.message)}};
}
/* ---------- Siswa & ujian ---------- */
async function loadStudent(pre){
  const [d,results]=(pre&&pre.home)?[pre.home,pre.results]:await Promise.all([call('apiStudentHome',state.token),call('apiStudentResults',state.token)]);
  const p=d.profile||{},jad=d.jadwal||[],res=results||[];
  state._stSig=stSig(d);   // tanda data beranda, dipakai pengecekan otomatis
  $('studentName').textContent=p.nama;
  const av=$('studentAvatar');if(av)av.textContent=String(p.nama||'S').trim().charAt(0).toUpperCase();
  show('studentView');
  const jam=new Date().getHours(),sapa=jam<11?'Selamat pagi':jam<15?'Selamat siang':jam<18?'Selamat sore':'Selamat malam';
  const tgl=new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const jadA=jad.filter(j=>j.status!=='BELUM_MULAI');   // jadwal yang sudah dibuka (BELUM_MULAI hanya tampil samar)
  const tersedia=jadA.filter(j=>j.status!=='SELESAI').length;
  const selesaiN=jadA.filter(j=>j.status==='SELESAI').length,next=jadA.find(j=>j.status!=='SELESAI');
  clearTimeout(state._soonT);const soonJ=jad.filter(j=>j.status==='BELUM_MULAI'&&j.mulai).sort((x,y)=>x.mulai-y.mulai)[0];
  if(soonJ){const wait=Math.max(1000,soonJ.mulai-(d.serverNow||Date.now())+800);if(wait<2e9)state._soonT=setTimeout(()=>{if(!$('studentView').classList.contains('hidden')&&$('examView').classList.contains('hidden'))loadStudent().catch(()=>{})},wait)}
  const nil=res.filter(r=>r.nilai!==''&&r.nilai!=null).map(r=>Number(r.nilai)).filter(n=>!isNaN(n));
  const rata=nil.length?Math.round(nil.reduce((a,b)=>a+b,0)/nil.length):null;
  const chips=[p.kelas?'Kelas '+p.kelas:'',p.nisn&&p.nisn!=='-'?'NISN '+p.nisn:'',state.sekolah.namaSekolah||''].filter(Boolean).map(x=>`<span class="sd-chip">${esc(x)}</span>`).join('');
  const ic={book:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h14"/><path d="M8 7h8M8 11h6"/></svg>',clock:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',check:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',key:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/></svg>',cam:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.5"/></svg>',wifi:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.7 16a5 5 0 0 1 6.6 0"/><circle cx="12" cy="19" r="1"/></svg>'};
  const tile=(v,l)=>`<div class="sd-stat"><strong>${v}</strong><span>${l}</span></div>`;
  const band=n=>n>=80?'good':n>=60?'mid':'low';
  const fmt=v=>{if(!v)return '-';const t=new Date(v);return isNaN(t)?String(v):t.toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'})+'<small class="sd-time">'+t.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}).replace('.',':')+'</small>'};
  const card=j=>{const done=j.status==='SELESAI',soon=j.status==='BELUM_MULAI',jam=soon?new Date(j.mulai).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}).replace('.',':'):'';return `<article class="sd-exam${done?' is-done':''}${soon?' is-soon':''}">
    <div class="sd-exam-top"><span class="sd-ico">${done?ic.check:ic.book}</span>${soon?`<span class="pill soon"><i></i>Belum dimulai</span>`:`<span class="pill ${done?'grey':''}">${esc(j.jenis)}</span>`}</div>
    <h4>${esc(j.nama)}</h4>
    <p class="sd-sub">${esc(j.paket)}</p>
    <div class="sd-meta"><span>${ic.book}${esc(j.mapel)}</span><span>${ic.clock}${esc(j.durasi)} menit</span></div>
    <button class="btn ${done||soon?'light':'primary'} full" ${done||soon?'disabled':''} onclick="startExam('${esc(j.id)}')">${done?'Sudah selesai':soon?'Dimulai pukul '+jam:'Mulai ujian'}</button></article>`};
  const exams=jad.length?`<div class="sd-exams">${jadA.concat(jad.filter(j=>j.status==='BELUM_MULAI')).map(card).join('')}</div>`:`<div class="sd-empty"><span class="sd-ico">${ic.clock}</span><b>Belum ada ujian</b><p>Ujian akan muncul di sini setelah dijadwalkan oleh sekolah.</p></div>`;
  const rows=res.map(r=>{const n=Number(r.nilai),ok=r.nilai!==''&&r.nilai!=null&&!isNaN(n);return [`<b>${esc(r.mapel)}</b>`,r.benar,r.total,ok?`<span class="sd-score ${band(n)}">${n}</span>`:'-',fmt(r.tanggal),r.pembahasan?`<button class="btn light mini" onclick="reviewExam('${esc(r.sesiId)}')">Lihat</button> <button class="btn light mini" onclick="unduhPdfSiswa('${esc(r.sesiId)}')">PDF</button>`:'<span class="muted">-</span>']});
  $('studentContent').classList.remove('rs-center');
  $('studentContent').innerHTML=`
  <section class="sd-hero">
    <div class="sd-hero-main"><p class="sd-date">${esc(tgl)}</p><h2>${sapa}, ${esc(p.nama)}</h2><div class="sd-chips">${chips}</div></div>
    <div class="sd-stats">${tile(tersedia,'Ujian tersedia')}${tile(res.length,'Sudah dikerjakan')}${tile(rata===null?'–':rata,'Rata-rata nilai')}</div>
  </section>
  <div class="sd-grid">
      <div class="sd-head sd-r1"><h3>Ujian tersedia</h3><p>Pilih latihan atau simulasi yang sudah dijadwalkan sekolah.</p></div>
      ${exams}
      <div class="panel sd-history"><div class="sd-head"><h3>Riwayat hasil ujian</h3><p>${res.length?res.length+' ujian telah kamu selesaikan.':'Hasil ujian yang sudah selesai akan tercatat di sini.'}</p></div>${res.length?table(['Mata pelajaran','Benar','Total soal','Nilai','Tanggal','Pembahasan'],rows):''}</div>
    <aside class="sd-side">
      ${jadA.length?`<div class="panel sd-prog"><h3>Progres ujian</h3><div class="sd-prog-num"><strong>${selesaiN}</strong><span>dari ${jadA.length} ujian selesai</span></div><div class="sd-bar"><span style="width:${Math.round(selesaiN/jadA.length*100)}%"></span></div>${next?`<div class="sd-next"><small>Berikutnya</small><b>${esc(next.nama)}</b></div>`:'<div class="sd-next ok"><b>Semua ujian sudah selesai</b></div>'}</div>`:''}
      <div class="panel sd-tips"><h3>Sebelum mulai ujian</h3>
        <ul>
          <li><span class="sd-ico">${ic.key}</span><div><b>Siapkan token</b><small>Token dibacakan pengawas saat ujian dimulai.</small></div></li>
          <li><span class="sd-ico">${ic.cam}</span><div><b>Izinkan kamera</b><small>Kamera aktif selama ujian berlangsung.</small></div></li>
          <li><span class="sd-ico">${ic.wifi}</span><div><b>Cek koneksi</b><small>Pastikan internet stabil dan baterai cukup.</small></div></li>
        </ul>
        <div class="sd-help"><b>Butuh bantuan?</b>Tanyakan kepada pengawas ruangan sebelum ujian dimulai.</div>
      </div>
    </aside>
  </div>`;
}
async function reviewExam(sesiId){try{toast('Memuat pembahasan...');const d=await call('apiStudentReview',state.token,sesiId);state.lembar={d,admin:false};openModal('Lembar hasil & pembahasan',lembarHtml(d,false))}catch(e){toast(e.message)}}
function tokenBox(){return new Promise(res=>{openModal('Token ujian',`<form id="tokForm" class="tok" autocomplete="off">
    <div class="tok-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10.5" width="16" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.5" r="1.3"/></svg></div>
    <h3 class="tok-title">Masukkan token ujian</h3>
    <p class="tok-desc">Token dibacakan oleh pengawas ruangan. Kosongkan jika ujian ini tanpa token.</p>
    <label class="tok-field"><span class="sr-only">Token ujian</span><input name="tok" class="tok-input" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="••••••" inputmode="text"></label>
    <div class="tok-hint"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span>Token tidak membedakan huruf besar dan kecil.</span></div>
    <div class="tok-actions"><button type="button" class="btn light" data-cf="0">Batal</button><button class="btn primary tok-go">Mulai ujian <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
  </form>`);$('modal').classList.add('modal-token');
  state.confirmRes=v=>{state.confirmRes=null;closeModal();res(v===false?null:v)};
  const f=$('tokForm');f.onsubmit=e=>{e.preventDefault();state.confirmRes(f.elements.tok.value.trim().toUpperCase())};setTimeout(()=>f.elements.tok.focus(),50)})}
async function startExam(id){const kp=refreshKameraMode();const token=await tokenBox();if(token===null)return;if(state.starting)return;state.starting=true;await kp;if(!(await camPrepare())){state.starting=false;return}const cd=countdownStart();try{let loaded=false;const req=call('apiStartExam',state.token,id,token||'').then(r=>{loaded=true;return r});const [ex]=await Promise.all([req,cd.done.then(()=>{if(!loaded)cd.wait()})]);state.exam=ex;saveExamInfo(id,token||'');state.questionIndex=0;state.stimShown=null;show('examView');renderQuestion();startTimer();cd.cancel();guardStart()}catch(e){cd.cancel();camStop();state.exam=null;toast(e.message)}finally{state.starting=false}}
/* ---------- Tampilan ujian: ringkasan, zoom teks, kamera, pintasan keyboard ---------- */
function examSummary(){
  const ex=state.exam;if(!ex)return;
  const n=ex.questions.length,a=ex.questions.filter(isAnswered).length,r=ex.questions.filter(q=>q.ragu).length;
  const set=(id,v)=>{const e=$(id);if(e)e.textContent=v};
  set('emAns',a);set('emTot',n);const b=$('emBar');if(b)b.style.width=(n?Math.round(a/n*100):0)+'%';
  const ns=$('navSummary');if(ns)ns.innerHTML=`<div class="ns-a"><b>${a}</b><span>Terjawab</span></div><div class="ns-r"><b>${r}</b><span>Ragu-ragu</span></div><div><b>${n-a}</b><span>Kosong</span></div>`;
}
/* Layar lebar: kamera di kolom navigasi. HP: melayang di pojok kanan bawah. */
function dockCam(){
  const n=document.querySelector('#examView .question-nav'),b=$('camBox');
  if(n&&b){
    const target=window.innerWidth>=900?n:document.body;
    if(b.parentNode!==target){
      if(target===n)n.insertBefore(b,n.firstChild);else target.appendChild(b);
    }
    camPlay();   // video bisa berhenti setelah dipindah
  }
  $('examView').classList.toggle('no-cam',!b||b.classList.contains('hidden'));
}
function camPlay(){const v=$('camVideo');if(v&&v.srcObject){const p=v.play();if(p&&p.catch)p.catch(()=>{})}}
window.addEventListener('resize',()=>{if(state.exam)dockCam()});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden||!state.exam||guard.submitting||cam.absent||!KAMERA.aktif)return;
  if(camLive())camPlay();
  else camStart().then(ok=>{if(!ok)camLost()});
});
const EXAM_ZOOM_KEY='cbt_exam_zoom';
function applyExamZoom(){let z=1;try{z=Number(localStorage.getItem(EXAM_ZOOM_KEY))||1}catch(e){}$('examView').style.setProperty('--z',z)}
function examZoom(delta){let z=1;try{z=Number(localStorage.getItem(EXAM_ZOOM_KEY))||1}catch(e){}z=Math.min(1.5,Math.max(.85,Math.round((z+delta)*100)/100));try{localStorage.setItem(EXAM_ZOOM_KEY,String(z))}catch(e){}applyExamZoom()}
$('fsUp').onclick=()=>examZoom(.1);$('fsDown').onclick=()=>examZoom(-.1);
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
  if(!state.exam||guard.submitting||$('examView').classList.contains('hidden'))return;
  if(!$('modal').classList.contains('hidden')||!$('guard').classList.contains('hidden')||!$('countdown').classList.contains('hidden'))return;
  const t=e.target&&e.target.tagName;if(t==='INPUT'||t==='TEXTAREA'||t==='SELECT')return;
  const k=e.key;
  if(k==='ArrowRight'){if(!finishMode()){e.preventDefault();$('nextBtn').click()}}
  else if(k==='ArrowLeft'){if(!$('prevBtn').disabled){e.preventDefault();$('prevBtn').click()}}
  else if(k==='r'||k==='R'){e.preventDefault();$('markBtn').click()}
  else if(/^[a-fA-F]$/.test(k)){const o=document.querySelectorAll('#options .option')[k.toUpperCase().charCodeAt(0)-65];if(o){e.preventDefault();o.click()}}
});
/* ---------- Heartbeat: sinyal "masih terhubung" dari siswa ke server tiap 30 detik selama ujian ---------- */
const HB_MS=30000;
function hbSend(){
  const ex=state.exam;if(!ex||guard.submitting||!state.token)return;
  call('apiHeartbeat',state.token,ex.sessionId).then(r=>{
    if(state.exam!==ex||guard.submitting||!r)return;
    const beda=(r.tambahan||0)-(ex.tambahan||0);
    if(beda>0){ex.tambahan=r.tambahan;ex.duration+=beda;ex.serverNow=r.t;startTimer();toast('Waktu ujian ditambah '+beda+' menit.')}
  }).catch(()=>{});
}
async function tambahWaktu(sesiId){
  const v=await promptBox('Tambah waktu ujian','Berapa menit tambahan untuk siswa ini? (1–60)','Contoh: 10','Tambah');
  if(v===null)return;
  try{const r=await call('apiTambahWaktu',state.token,sesiId,Number(v));toast('Waktu ditambah. Total tambahan '+r.total+' menit.');refreshDashboard(true,true)}
  catch(e){toast(e.message)}
}
function hbVis(){if(document.visibilityState==='visible')hbSend()}
function hbStart(){hbStop();hbSend();state.hbTimer=setInterval(hbSend,HB_MS);document.addEventListener('visibilitychange',hbVis);window.addEventListener('online',hbSend)}
function hbStop(){clearInterval(state.hbTimer);state.hbTimer=null;document.removeEventListener('visibilitychange',hbVis);window.removeEventListener('online',hbSend)}

/* ---------- Hitung mundur 3, 2, 1, Mulai (berjalan langsung, soal dimuat bersamaan) ---------- */
function countdownStart(){
  const box=$('countdown'),num=$('cdNum'),hint=$('cdHint');
  let stop=false,timer=null,resolveDone;
  const done=new Promise(r=>resolveDone=r);
  if(!box){resolveDone();return {done,cancel(){}}}
  const steps=['3','2','1','Mulai!'];let i=0;
  if(hint)hint.textContent='Fokus dan kerjakan dengan tenang';
  box.classList.remove('hidden');
  (function next(){
    if(stop)return;
    if(i>=steps.length){resolveDone();return}
    num.textContent=steps[i];
    num.classList.toggle('cd-go',i===steps.length-1);
    num.classList.remove('cd-pop');void num.offsetWidth;num.classList.add('cd-pop');
    const wait=i===steps.length-1?800:1000;i++;
    timer=setTimeout(next,wait);
  })();
  return {done,cancel(){stop=true;clearTimeout(timer);box.classList.add('hidden');num.textContent=''},wait(){if(hint)hint.textContent='Menyiapkan soal...'}};
}
function startTimer(){clearInterval(state.timer);hbStart();dockCam();applyExamZoom();const ex=state.exam;const off=(ex.serverNow||Date.now())-Date.now();const end=ex.started+ex.duration*60000;function tick(){state.remaining=Math.max(0,Math.ceil((end-(Date.now()+off))/1000));$('timer').textContent=String(Math.floor(state.remaining/60)).padStart(2,'0')+':'+String(state.remaining%60).padStart(2,'0');$('timer').classList.toggle('warn',state.remaining<=300&&state.remaining>60);$('timer').classList.toggle('danger',state.remaining<=60);if(state.remaining<=0){clearInterval(state.timer);submitExam(true)}}tick();state.timer=setInterval(tick,1000)}
function isAnswered(q){return q.tipe==='PGK'?(q.jawaban||[]).length>0:q.tipe==='BS'?Object.keys(q.jawaban||{}).length>0:!!q.jawaban}
/* Tombol jadi "Selesaikan Ujian" jika soal ini satu-satunya yang belum terjawab (atau semua sudah terjawab dan ini soal terakhir). */
function finishMode(){
  const ex=state.exam,n=ex.questions.length,i=state.questionIndex;
  const rem=[];ex.questions.forEach((q,k)=>{if(!isAnswered(q))rem.push(k)});
  if(rem.length>1)state.finishIdx=-1;
  if(rem.length===1&&rem[0]===i){state.finishIdx=i;return true}
  if(rem.length===0)return i===n-1||state.finishIdx===i;
  return false;
}
const HINT={PGK:'Pilih SEMUA jawaban yang benar (bisa lebih dari satu).',BS:'Tentukan Benar atau Salah untuk setiap pernyataan.'};
function renderQuestion(){
  const ex=state.exam,q=ex.questions[state.questionIndex];if(!q)return;
  $('examSubject').textContent=(ex.mapel?ex.mapel+' · ':'')+(ex.paket||'Ujian')+' · '+ex.questions.length+' soal';
  if(state._qi!==state.questionIndex){state._qi=state.questionIndex;saveExamQi(state.questionIndex);if(window.innerWidth>=900)window.scrollTo(0,0)}
  $('questionCount').textContent=`Soal ${q.no} dari ${ex.questions.length}`;
  if(state.stimShown!==(q.stimulusId||'')){
    const s=q.stimulusId&&ex.stimuli&&ex.stimuli[q.stimulusId];
    $('stimulusBox').innerHTML=s?`<div class="stimulus"><div class="stim-title">📖 ${esc(s.judul)}</div><div class="stim-text">${esc(s.teks)}</div>${img(s.gambar)}</div>`:'';
    state.stimShown=q.stimulusId||'';math($('stimulusBox'));
  }
  $('questionHint').textContent=HINT[q.tipe]||'';$('questionHint').classList.toggle('hidden',!HINT[q.tipe]);
  $('questionText').textContent=q.pertanyaan;math($('questionText'));
  $('questionImage').classList.toggle('hidden',!q.gambar);if(q.gambar)$('questionImage').src=driveUrl(q.gambar);
  $('saveState').textContent='Jawaban tersimpan';
  if(q.tipe==='BS'){
    $('options').innerHTML=q.opsi.map((o,i)=>{const v=(q.jawaban||{})[o.id]||'';return `<div class="bs-row"><span class="bs-text"><b>${i+1}.</b> ${esc(o.teks)}${img(o.gambar,'opt-img-v')}</span><span class="bs-btns"><button type="button" class="${v==='B'?'on-b':''}" data-bs="${esc(o.id)}" data-v="B">Benar</button><button type="button" class="${v==='S'?'on-s':''}" data-bs="${esc(o.id)}" data-v="S">Salah</button></span></div>`}).join('');
  }else{
    const multi=q.tipe==='PGK',sel=id=>multi?(q.jawaban||[]).includes(id):q.jawaban===id;
    $('options').innerHTML=q.opsi.map((o,i)=>`<div class="option ${multi?'multi':''} ${sel(o.id)?'selected':''}" data-option="${esc(o.id)}"><span class="option-key">${multi?(sel(o.id)?'✓':''):String.fromCharCode(65+i)}</span><span>${multi?`<b>${String.fromCharCode(65+i)}.</b> `:''}${esc(o.teks)}${img(o.gambar,'opt-img-v')}</span></div>`).join('');
  }
  math($('options'));
  $('options').onclick=e=>{const b=e.target.closest('[data-bs]');if(b){setBS(b.dataset.bs,b.dataset.v);return}const o=e.target.closest('[data-option]');if(o)chooseOption(o.dataset.option)};
  $('markBtn').textContent=q.ragu?'★ Hapus tanda ragu-ragu':'☆ Tandai ragu-ragu';$('markBtn').classList.toggle('on',!!q.ragu);
  $('prevBtn').disabled=state.questionIndex===0;
  $('nextBtn').textContent=finishMode()?'Selesaikan Ujian':'Berikutnya';
  $('numberGrid').innerHTML=ex.questions.map((x,i)=>`<button class="number-btn ${isAnswered(x)?'answered':''} ${x.ragu?'marked':''} ${i===state.questionIndex?'current':''}" data-index="${i}">${i+1}</button>`).join('');
  $('numberGrid').onclick=e=>{const b=e.target.closest('[data-index]');if(b){state.questionIndex=Number(b.dataset.index);renderQuestion();scrollToQuestion()}};
  examSummary();
}
/* HP: setelah pindah soal, layar kembali ke bagian atas kartu soal (di bawah header yang menempel).
   Dijalankan beberapa kali karena tinggi halaman bisa berubah setelah rumus/gambar selesai dimuat. */
function scrollToQuestion(){
  if(window.innerWidth>=900)return;
  const go=()=>{
    const p=document.querySelector('#examView .question-panel'),h=document.querySelector('#examView .exam-header');
    if(!p)return;
    const hh=h?h.getBoundingClientRect().height:0;
    window.scrollTo({top:Math.max(0,p.getBoundingClientRect().top+window.pageYOffset-hh-10),behavior:'auto'});
  };
  go();requestAnimationFrame(go);setTimeout(go,150);
}
function saveCurrent(){const q=state.exam.questions[state.questionIndex],args=[state.exam.sessionId,state.exam.accessToken,q.id,q.jawaban,q.ragu];$('saveState').textContent='Menyimpan...';state.saveQueue=state.saveQueue.then(()=>call('apiSaveAnswer',state.token,...args)).then(()=>{$('saveState').textContent='Jawaban tersimpan'}).catch(e=>{$('saveState').textContent='Gagal menyimpan';toast(e.message)});return state.saveQueue}
function chooseOption(id){const q=state.exam.questions[state.questionIndex];if(q.tipe==='PGK'){const a=q.jawaban||[];q.jawaban=a.includes(id)?a.filter(x=>x!==id):[...a,id]}else q.jawaban=id;renderQuestion();saveCurrent()}
function setBS(id,v){const q=state.exam.questions[state.questionIndex],o={...(q.jawaban||{})};if(o[id]===v)delete o[id];else o[id]=v;q.jawaban=o;renderQuestion();saveCurrent()}
$('markBtn').onclick=()=>{const q=state.exam.questions[state.questionIndex];q.ragu=!q.ragu;renderQuestion();saveCurrent()};
$('prevBtn').onclick=()=>{if(state.questionIndex>0){state.questionIndex--;renderQuestion();scrollToQuestion()}};
$('nextBtn').onclick=()=>{
  const ex=state.exam,n=ex.questions.length;
  if(finishMode()){submitExam(false);return}
  if(state.questionIndex===n-1){
    const j=ex.questions.findIndex(q=>!isAnswered(q));state.questionIndex=j>=0?j:0;   // dari soal terakhir, lompat ke soal kosong
  }else state.questionIndex++;
  renderQuestion();scrollToQuestion();
};
$('submitExam').onclick=()=>submitExam(false);
async function submitExam(auto){
  if(!state.exam||guard.submitting)return;
  if(!auto){
    const ex=state.exam,kosong=ex.questions.filter(q=>!isAnswered(q)).length,ragu=ex.questions.filter(q=>q.ragu).length,bsBelum=ex.questions.filter(q=>q.tipe==='BS'&&isAnswered(q)&&Object.keys(q.jawaban).length<q.opsi.length).length;
    const warn=[kosong?`${kosong} soal belum dijawab`:'',bsBelum?`${bsBelum} soal benar/salah belum lengkap`:'',ragu?`${ragu} soal ditandai ragu-ragu`:''].filter(Boolean);
    guard.pause=true;
    const yes=await confirmBox('Selesaikan ujian?',(warn.length?`<div class="notice">Perhatian: ${warn.join(', ')}.</div>`:'')+'<p>Jawaban tidak dapat diubah setelah dikirim.</p>','Ya, kirim jawaban');
    guard.pause=false;if(!yes||!state.exam)return;
  }
  guard.submitting=true;clearInterval(state.timer);
  const ex=state.exam;
  showResultPending();   // kartu hasil langsung tampil, nilai diisi setelah server menjawab
  try{await state.saveQueue;const r=await call('apiSubmitExam',state.token,ex.sessionId,ex.accessToken);showExamResult(r)}
  catch(e){toast(e.message);guard.submitting=false;if(state.exam===ex){if(cam.stream)$('camBox').classList.remove('hidden');show('examView');renderQuestion();if(!auto)startTimer()}}
}
function showResultPending(){
  $('camBox').classList.add('hidden');
  show('studentView');
  $('studentContent').classList.add('rs-center');$('studentContent').innerHTML='<div class="panel rs-card rs-wait"><span class="rs-chip"><i></i>Ujian selesai</span><h2 class="rs-title">Hasil ujian</h2><div class="rs-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="rs-track" cx="60" cy="60" r="54"/></svg><div class="rs-spin"></div></div><p class="rs-msg">Jawaban sedang dikirim dan nilai dihitung…</p></div>';
  window.scrollTo(0,0);
}
function showExamResult(r,pesan){
  guardStop();state.exam=null;closeModal();show('studentView');
  const note=pesan?`<div class="notice">${esc(pesan)}</div>`:'';
  const chip='<span class="rs-chip"><i></i>Ujian selesai</span>';
  if(r.tampilkan){
    const n=Number(r.nilai),ok=isFinite(n),pct=ok?Math.max(0,Math.min(100,n)):0,C=339.292,off=(C*(1-pct/100)).toFixed(2);
    const tone=pct>=75?'good':pct>=50?'mid':'low';
    const msg=pct>=85?'Luar biasa! Pertahankan hasil belajarmu.':pct>=70?'Bagus sekali, terus tingkatkan.':pct>=50?'Cukup baik. Pelajari pembahasan agar makin mantap.':'Jangan menyerah. Pelajari pembahasan lalu coba lagi.';
    const total=(+r.benar||0)+(+r.salah||0)+(+r.kosong||0);
    const tile=(k,l,v,ic)=>`<div class="rs-tile ${k}"><span class="rs-ti"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg></span><b>${v}</b><small>${l}</small></div>`;
    $('studentContent').classList.add('rs-center');$('studentContent').innerHTML=`<div class="panel rs-card">${note}${chip}<h2 class="rs-title">Hasil ujian</h2>
      <div class="rs-ring" role="img" aria-label="Nilai ${esc(String(r.nilai))} dari 100"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="rs-track" cx="60" cy="60" r="54"/><circle class="rs-bar" cx="60" cy="60" r="54" style="--c:${C};--o:${off}"/></svg><div class="rs-num"><strong>${esc(String(r.nilai))}</strong><small>dari 100</small></div></div>
      <p class="rs-msg">${msg}</p>
      <div class="rs-stats">${tile('ok','Benar',r.benar,'<path d="m5 12.5 4.5 4.5L19 7.5"/>')}${tile('no','Salah',r.salah,'<path d="M6 6l12 12M18 6 6 18"/>')}${tile('em','Kosong',r.kosong,'<path d="M5 12h14"/>')}</div>
      ${total?`<p class="rs-total">Total ${total} soal</p>`:''}
      <div class="rs-actions">${r.pembahasan&&r.sesiId?`<button class="btn light" onclick="reviewExam('${esc(r.sesiId)}')">Lihat pembahasan</button><button class="btn light" onclick="unduhPdfSiswa('${esc(r.sesiId)}')">Unduh PDF</button>`:''}<button class="btn primary" onclick="loadStudent()">Kembali ke dashboard</button></div></div>`;
  }else{
    $('studentContent').classList.add('rs-center');$('studentContent').innerHTML=`<div class="panel rs-card">${note}${chip}<div class="rs-done"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></div><h2 class="rs-title">Ujian berhasil dikirim</h2><p class="rs-msg">Jawaban kamu sudah tersimpan. Nilai disimpan oleh sekolah.</p><div class="rs-actions"><button class="btn primary" onclick="loadStudent()">Kembali ke dashboard</button></div></div>`;
  }
  window.scrollTo(0,0);
}

/* ---------- Anti-curang: layar penuh & deteksi pindah tab ---------- */
const guard={camNeed:false,on:false,fs:false,last:0,pause:false,submitting:false,count:0,maks:0};
const fsEl=()=>document.fullscreenElement||document.webkitFullscreenElement;
const fsOk=()=>!!(document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen);
function enterFs(){const el=document.documentElement;try{const p=(el.requestFullscreen||el.webkitRequestFullscreen).call(el);if(p&&p.catch)p.catch(()=>{})}catch(e){}}
function exitFs(){try{if(fsEl()){const p=(document.exitFullscreen||document.webkitExitFullscreen).call(document);if(p&&p.catch)p.catch(()=>{})}}catch(e){}}
const isMobileDev=()=>/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&Math.min(screen.width,screen.height)<900);
function guardStart(){
  const ac=state.exam.antiCurang||{};guard.on=!!ac.aktif;guard.fs=guard.on&&!!ac.layarPenuh&&fsOk()&&!isMobileDev();guard.maks=ac.maks||0;guard.count=state.exam.pelanggaran||0;guard.submitting=false;guard.pause=false;guard.last=0;guard.camNeed=false;fotoMulai();
  plgBadge();
  if(KAMERA.aktif&&KAMERA.wajib&&!cam.absent&&!camLive()){guard.camNeed=true;showGuard('Kamera belum aktif','Aktifkan kamera untuk melanjutkan ujian.','Aktifkan kamera')}
  if(!guard.on)return;
  const aturan=`Jangan berpindah tab, membuka aplikasi lain, atau ${guard.fs?'keluar dari layar penuh':'meninggalkan halaman ini'}. Setiap pelanggaran dicatat${guard.maks?` dan pada pelanggaran ke-${guard.maks} ujian otomatis dikumpulkan`:''}.`;
  if(guard.fs&&!fsEl()&&!guard.camNeed)showGuard('Mode ujian',aturan,'Masuk layar penuh & mulai');
}
function guardStop(){hbStop();clearExamInfo();camStop();guard.on=false;guard.fs=false;$('guard').classList.add('hidden');plgBadge(true);exitFs()}
function showGuard(title,text,btn){$('guardTitle').textContent=title;$('guardText').textContent=text;$('guardBtn').textContent=btn;$('guard').classList.remove('hidden')}
$('guardBtn').onclick=async()=>{
  if(guard.camNeed){const ok=await camStart();if(!ok){toast(camMsg());return}guard.camNeed=false}
  if(guard.fs)enterFs();$('guard').classList.add('hidden');
};
function plgBadge(hide){const b=$('plgBadge');if(hide||!guard.on||!guard.count){b.classList.add('hidden');return}b.textContent=`⚠ ${guard.count}${guard.maks?'/'+guard.maks:''} pelanggaran`;b.classList.remove('hidden')}
const examActive=()=>guard.on&&state.exam&&!guard.submitting&&!$('examView').classList.contains('hidden');
async function violation(jenis){
  if(!examActive()||guard.pause)return;
  const now=Date.now();if(now-guard.last<2500)return;guard.last=now;
  guard.count++;plgBadge();
  const ex=state.exam;
  try{
    const r=await call('apiLogPelanggaran',state.token,ex.sessionId,ex.accessToken,jenis,navigator.userAgent.slice(0,120));
    if(r.count!=null){guard.count=r.count;plgBadge()}
    if(r.dikumpulkan&&state.exam===ex){guard.submitting=true;clearInterval(state.timer);showExamResult(r,`Ujian otomatis dikumpulkan karena sudah ${r.count} kali pelanggaran.`);return}
    if(r.selesai&&state.exam===ex){toast('Ujian ini sudah ditutup.');guardStop();state.exam=null;loadStudent();return}
  }catch(e){}
  if(state.exam===ex)toast(`Pelanggaran tercatat (${guard.count}${guard.maks?' dari batas '+guard.maks:''}). Tetap di halaman ujian.`);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)violation('PINDAH_TAB')});
['fullscreenchange','webkitfullscreenchange'].forEach(ev=>document.addEventListener(ev,()=>{
  if(!guard.fs||!examActive()||fsEl())return;
  violation('KELUAR_LAYAR_PENUH');
  showGuard('Kamu keluar dari layar penuh','Pelanggaran ini sudah dicatat. Kembali ke layar penuh untuk melanjutkan ujian.','Kembali ke layar penuh');
}));
window.addEventListener('blur',()=>{setTimeout(()=>{if(!document.hidden&&!document.hasFocus())violation('KEHILANGAN_FOKUS')},400)});
['contextmenu','copy','cut','paste'].forEach(ev=>document.addEventListener(ev,e=>{if(examActive()&&e.target.closest&&e.target.closest('#examView'))e.preventDefault()}));

/* ---------- Pulihkan sesi setelah halaman dimuat ulang ---------- */
async function restoreSession(){
  let sv=null;try{sv=JSON.parse(localStorage.getItem(SK)||'null')}catch(e){}
  if(!sv||!sv.token||!sv.profile||Date.now()-(sv.at||0)>sessMs(sv.profile)){clearSess();return}
  $('loginView').classList.add('hidden');            // cegah kedipan menu login
  state.token=sv.token;state.profile=sv.profile;
  try{
    if(sv.profile.role==='SISWA'){
      let ei=null;try{ei=JSON.parse(localStorage.getItem(SK_EXAM)||'null')}catch(e){}
      if(ei&&ei.jadwalId){
        const netErr=m=>/Tidak dapat terhubung|Server terlalu lama/i.test(m||'');
        let ex=null,lastErr=null;
        for(let i=0;i<10&&!ex;i++){            // koneksi belum siap setelah kembali ke aplikasi: coba lagi, jangan ke beranda
          try{ex=await call('apiStartExam',state.token,ei.jadwalId,ei.token||'')}
          catch(e){lastErr=e;if(!netErr(e.message))break;if(i===0)toast('Menyambungkan kembali ke ujian...');await new Promise(r=>setTimeout(r,2000))}
        }
        if(ex){
          state.exam=ex;
          state.questionIndex=Math.min(Math.max(parseInt(ei.qi,10)||0,0),ex.questions.length-1);   // lanjut di soal terakhir
          state.stimShown=null;await refreshKameraMode();await camStart();show('examView');renderQuestion();startTimer();guardStart();scrollToQuestion();
          return;
        }
        if(/Sesi (berakhir|login)/i.test(lastErr.message)||netErr(lastErr.message))throw lastErr;   // data ujian tetap disimpan
        state.exam=null;clearExamInfo();
      }
      await loadStudent();
    }else{
      applyRoleUI();$('adminName').textContent=sv.profile.nama||'Administrator';
      $('adminAvatar').textContent=(sv.profile.nama||'A').charAt(0).toUpperCase();
      show('adminView');
      let pg='dashboard';try{pg=localStorage.getItem(SK_PAGE)||'dashboard'}catch(e){}
      if(!document.querySelector('[data-page="'+pg+'"]'))pg='dashboard';
      await adminPage(pg);
    }
  }catch(e){
    if(/Sesi (berakhir|login)/i.test(e.message)){clearSess();state.token=null;state.profile=null;show('loginView');toast('Sesi berakhir. Silakan login kembali.')}
    else{show('loginView');toast(e.message)}   // mis. tidak ada internet: sesi tetap tersimpan, coba muat ulang
  }
}
restoreSession().finally(()=>document.documentElement.classList.remove('booting'));
setTimeout(()=>document.documentElement.classList.remove('booting'),25000);   // pengaman: layar tunggu tidak boleh menggantung

/* ---------- Tarik ke bawah = segarkan DATA saja (halaman tidak dimuat ulang) ---------- */
(function(){
  const ind=document.createElement('div');ind.id='ptr';ind.innerHTML='<span class="ptr-spin"></span>';document.body.appendChild(ind);
  const spin=ind.firstChild,TH=72,MAX=110;
  let y0=0,x0=0,dy=0,on=false,busy=false;
  const scrolledInside=el=>{for(;el&&el.nodeType===1&&el!==document.body;el=el.parentElement){if(el.scrollTop>0)return true}return false};
  const editing=()=>/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement||{}).tagName||'');
  const ok=t=>!!state.token&&!busy&&!document.hidden&&window.scrollY<=0
    &&$('examView').classList.contains('hidden')&&$('loginView').classList.contains('hidden')&&$('modal').classList.contains('hidden')
    &&!document.body.classList.contains('no-scroll')&&!editing()&&!scrolledInside(t);
  const hide=()=>{ind.style.opacity=0;ind.style.transform='translateY(-50px)'};
  async function run(){
    busy=true;ind.style.opacity=1;ind.style.transform='translateY(18px)';ind.classList.add('spin');spin.style.transform='';
    state._silent=true;
    try{
      if(state.profile&&state.profile.role==='SISWA')await loadStudent();
      else{let pg='dashboard';try{pg=localStorage.getItem(SK_PAGE)||'dashboard'}catch(e){}await adminPage(pg,true)}
    }catch(e){
      if(/Sesi (berakhir|login)/i.test(e.message)){clearSess();state.token=null;state.profile=null;show('loginView');toast('Sesi berakhir. Silakan login kembali.')}
      else toast(e.message);
    }
    state._silent=false;busy=false;ind.classList.remove('spin');hide();
  }
  document.addEventListener('touchstart',e=>{
    if(e.touches.length!==1||!ok(e.target)){on=false;return}
    y0=e.touches[0].clientY;x0=e.touches[0].clientX;dy=0;on=true;ind.style.transition='none';
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!on)return;
    const t=e.touches[0],d=t.clientY-y0;
    if(d<=0||window.scrollY>0){if(d<=0){on=false;ind.style.transition='';hide()}return}
    if(Math.abs(t.clientX-x0)>d)return;
    dy=d;ind.style.opacity=Math.min(1,dy/TH);ind.style.transform='translateY('+(Math.min(dy*.5,MAX)-50)+'px)';spin.style.transform='rotate('+(dy*3)+'deg)';
  },{passive:true});
  const end=()=>{ind.style.transition='';if(on&&dy>=TH)run();else hide();on=false;dy=0};
  document.addEventListener('touchend',end,{passive:true});
  document.addEventListener('touchcancel',end,{passive:true});
})();

/* ---------- Beranda siswa: cek perubahan otomatis (mis. admin mereset ujian) ----------
   Tiap ±20 dtk dan saat siswa kembali ke aplikasi. Hanya 1 panggilan ringan; beranda digambar ulang
   HANYA jika status jadwal berubah, jadi tidak ada kedipan. Tidak berjalan saat ujian, layar hasil, atau jendela terbuka. */
const AUTO_MS=20000;
const stSig=d=>JSON.stringify(((d&&d.jadwal)||[]).map(j=>[j.id,j.status,j.mulai||0]));
const homeIdle=()=>!!state.token&&!!state.profile&&state.profile.role==='SISWA'&&!state.exam&&!state.starting&&!document.hidden
  &&!$('studentView').classList.contains('hidden')&&$('examView').classList.contains('hidden')
  &&!$('studentContent').classList.contains('rs-center')&&$('modal').classList.contains('hidden')&&!document.body.classList.contains('no-scroll');
async function studentAutoRefresh(){
  if(state.autoBusy||state._silent||!homeIdle()||navigator.onLine===false)return;
  state.autoBusy=true;
  try{
    const d=await call('apiStudentHome',state.token);
    if(!homeIdle()||stSig(d)===state._stSig)return;
    const r=await call('apiStudentResults',state.token);
    if(homeIdle())await loadStudent({home:d,results:r});
  }catch(e){
    if(/Sesi (berakhir|login)/i.test(e.message)&&homeIdle()){clearSess();state.token=null;state.profile=null;show('loginView');toast('Sesi berakhir. Silakan login kembali.')}
  }finally{state.autoBusy=false}
}
(function loop(){setTimeout(()=>{studentAutoRefresh().finally(loop)},AUTO_MS+Math.round(Math.random()*4000-2000))})();   // jeda diacak agar tidak serempak
document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(studentAutoRefresh,400)});
window.addEventListener('online',()=>setTimeout(studentAutoRefresh,400));

/* ---------- Rekap hasil (admin/guru): hasil baru muncul otomatis ----------
   Tiap ±15 dtk selama halaman Hasil ujian terbuka. Hanya 1 panggilan (halaman pertama);
   tabel digambar ulang HANYA jika ada hasil baru/berubah/dihapus. Tidak berjalan saat mengetik, jendela terbuka, atau tab tersembunyi. */
const HASIL_FAST=5000,HASIL_SLOW=15000,HASIL_WIN=120000;   // 5 dtk selama 2 menit sejak halaman dibuka/ada hasil baru, lalu 15 dtk
const hasilSig=(rows,t)=>t+'|'+rows.map(x=>[x.SesiID,x.Nilai,x.Pelanggaran,x.JumlahBenar].join(':')).join(',');
async function hasilAutoRefresh(force){
  if(state.hasilBusy||!state.token||!state.profile||state.profile.role==='SISWA'||document.hidden||navigator.onLine===false)return;
  if(!diHasil()||$('adminView').classList.contains('hidden')){state._hasilT0=Date.now();return}   // belum di halaman Hasil: mulai ulang 'masa cepat'
  if(!state.hasil)return;
  if(!$('modal').classList.contains('hidden')||document.body.classList.contains('no-scroll')||state._silent)return;
  const ae=document.activeElement;if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)&&$('adminContent').contains(ae))return;
  if(!force&&Date.now()-(state._hasilT0||0)>HASIL_WIN&&Date.now()-(state._hasilLast||0)<HASIL_SLOW)return;   // lewat masa cepat: cukup tiap 15 dtk
  state.hasilBusy=true;state._hasilLast=Date.now();
  try{
    const key=hasilKey(),r=await mintaHasil();
    if(!r||!r.rows||!state.hasil||!diHasil()||key!==hasilKey())return;
    if(hasilSig(r.rows,r.total)===hasilSig(state.hasil.rows.slice(0,r.rows.length),state.hasil.total))return;
    state._hasilT0=Date.now();   // ada perubahan: kembali ke 5 dtk
    await loadResults(true,true);
  }catch(e){}finally{state.hasilBusy=false}
}
(function loop(){setTimeout(()=>{hasilAutoRefresh().finally(loop)},HASIL_FAST+Math.round(Math.random()*1000-500))})();
document.addEventListener('visibilitychange',()=>{if(!document.hidden){state._hasilT0=Date.now();setTimeout(()=>hasilAutoRefresh(true),400)}});

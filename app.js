/* Crafty Era Deluxe – Reihenzähler mit Zunahme-Erinnerung. Alles lokal auf dem Gerät. */
(() => {
'use strict';

/* ---------- Speicher ---------- */
const KEY = 'maschenhase.v1';
let mem = null;
const store = {
  get(){ try { return localStorage.getItem(KEY); } catch(e){ return mem; } },
  set(v){ try { localStorage.setItem(KEY, v); } catch(e){ mem = v; } }
};
let db;
try { db = JSON.parse(store.get()) || null; } catch(e){ db = null; }
if (!db || !Array.isArray(db.projects)) db = { v:1, projects:[], last:null };
const save = () => store.set(JSON.stringify(db));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});

const uid = () => Math.random().toString(36).slice(2,9) + Date.now().toString(36).slice(-4);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = (s, r=document) => r.querySelector(s);
const app = $('#app');

/* ---------- Illustrationen ---------- */
const INK='#1c1a22', BUT='#ffe58a', PINK='#ffc2d6';
function rpoly(pts,r){let d='';const n=pts.length;for(let i=0;i<n;i++){const p=pts[(i+n-1)%n],c=pts[i],q=pts[(i+1)%n];
  const f=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const l1=Math.hypot(p[0]-c[0],p[1]-c[1]),l2=Math.hypot(q[0]-c[0],q[1]-c[1]);
  const a=f(c,p,Math.min(.45,r/l1)),b=f(c,q,Math.min(.45,r/l2));
  d+=(i?'L':'M')+a[0].toFixed(1)+' '+a[1].toFixed(1)+'Q'+c[0].toFixed(1)+' '+c[1].toFixed(1)+' '+b[0].toFixed(1)+' '+b[1].toFixed(1);}return d+'Z';}
const STAR_PATH = (()=>{const p=[];for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rad=i%2?31:54;p.push([60+rad*Math.cos(a),64+rad*Math.sin(a)]);}return rpoly(p,9);})();
function mascot(cls='', happy=false){
  const cx=60, cy=67;
  const eyes = happy
    ? `<path d="M${cx-17} ${cy}q5-7 10 0M${cx+7} ${cy}q5-7 10 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`
    : `<circle cx="${cx-12}" cy="${cy}" r="3" fill="${INK}"/><circle cx="${cx+12}" cy="${cy}" r="3" fill="${INK}"/><circle cx="${cx-11}" cy="${cy-1.2}" r=".9" fill="#fff"/><circle cx="${cx+13}" cy="${cy-1.2}" r=".9" fill="#fff"/>`;
  const sparkle = happy ? `<g stroke="${INK}" stroke-width="1.6" stroke-linecap="round"><path d="M104 18v10M99 23h10"/><path d="M14 30v7M10.5 33.5h7"/></g>` : '';
  return `<svg class="mascot ${cls}" viewBox="0 0 120 116" aria-hidden="true">
  <path d="${STAR_PATH}" fill="${BUT}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M47 52q2-5 7-7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/>
  ${eyes}
  <ellipse cx="${cx-21}" cy="${cy+8}" rx="5.5" ry="3.4" fill="${PINK}"/><ellipse cx="${cx+21}" cy="${cy+8}" rx="5.5" ry="3.4" fill="${PINK}"/>
  <path d="M${cx-4} ${cy+7}q4 5 8 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>${sparkle}</svg>`;
}
const ICON = {
  back:'<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  plus:'<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus:'<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  gear:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>',
  full:'<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  yarn:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M5 9c5 3 9 3 14 0M4 14c5 3 11 3 16 0M9 4c1 5 4 11 8 16"/></svg>'
};

/* ---------- Logik ---------- */
const find = id => db.projects.find(p => p.id === id);
const findPart = (p, id) => p && p.parts.find(x => x.id === id);

// Zielreihe der nächsten Zunahme (die Reihe, in der zugenommen wird).
// Der Zähler zeigt fertige Reihen: Die Erinnerung kommt bei Zielreihe - 1.
function nextIncr(part){
  const i = part.incr;
  if (!i || !i.on || !i.every) return null;
  if (i.total && i.done >= i.total) return null;
  const first = i.first || i.every;
  const base = (i.ack === part.rows) ? part.rows + 2 : part.rows + 1;
  if (base <= first) return first;
  return first + Math.ceil((base - first) / i.every) * i.every;
}
const isIncrRow = part => {
  const n = nextIncr(part);
  return n !== null && n - 1 === part.rows;
};
const STATUS = { active:'in Arbeit', plan:'geplant', done:'fertig' };
function projectRows(p){ return p.parts.reduce((s,x)=>s+x.rows,0); }

/* ---------- Routing ---------- */
let route = db.last && db.last.name ? db.last : { name:'home' };
function go(name, args={}){
  route = { name, ...args };
  if (name === 'counter' || name === 'home' || name === 'project') { db.last = route; save(); }
  closeOverlay();
  render();
  window.scrollTo(0,0);
}
function render(){
  releaseWake();
  document.body.classList.remove('in-counter');
  const r = route;
  const p = r.pid ? find(r.pid) : null;
  const part = p && r.part ? findPart(p, r.part) : null;
  if ((r.pid && !p) || (r.part && !part && r.name!=='part-edit')) { route = {name:'home'}; return render(); }
  ({ home:viewHome, project:viewProject, 'project-edit':viewProjectEdit, counter:viewCounter,
     'part-edit':viewPartEdit, settings:viewSettings }[r.name] || viewHome)(p, part);
}

/* ---------- Ansichten ---------- */
function viewHome(){
  const list = db.projects.map(p => {
    const total = p.parts.length;
    return `<button class="card" data-act="open" data-id="${p.id}">
      <h3>${esc(p.name)}</h3>
      <div class="meta">${total} ${total===1?'Teil':'Teile'} · ${projectRows(p)} Reihen gesamt</div>
      <span class="chip ${p.status}">${STATUS[p.status]||''}</span>
    </button>`;
  }).join('');
  app.innerHTML = `<div class="screen">
    <div class="top"><h1>Crafty Era Deluxe</h1>
      <button class="icon-btn" data-act="settings" aria-label="Einstellungen">${ICON.gear}</button></div>
    ${list || `<div class="empty">${mascot()}<h2>Noch nichts auf den Nadeln</h2><p>Leg dein erstes Projekt an.</p></div>`}
    <button class="btn fab" data-act="new-project">${ICON.plus.replace('<svg','<svg width="22" height="22" style="stroke:#1c1a22;stroke-width:2.2;fill:none;stroke-linecap:round"')} Neues Projekt</button>
    <div style="height:70px"></div></div>`;
}

function viewProject(p){
  const parts = p.parts.map(x => {
    const n = nextIncr(x);
    const sub = n !== null ? `nächste Zunahme: Reihe ${n}` : 'keine Zunahme-Erinnerung';
    return `<button class="card part" data-act="count" data-part="${x.id}">
      <div class="num">${x.rows}</div>
      <div class="grow"><h3>${esc(x.name)}</h3><div class="meta">${sub}</div></div></button>`;
  }).join('');
  app.innerHTML = `<div class="screen">
    <div class="top"><button class="icon-btn" data-act="home" aria-label="Zurück">${ICON.back}</button>
      <h2>${esc(p.name)}</h2>
      <button class="icon-btn" data-act="edit-project" aria-label="Projekt bearbeiten">${ICON.gear}</button></div>
    <div class="meta" style="margin:-6px 0 14px">
      <span class="chip ${p.status}" style="margin-top:0">${STATUS[p.status]}</span>
      ${p.needle?`<span class="chip">Nadel ${esc(p.needle)}</span>`:''}
      ${p.yarn?`<span class="chip">${esc(p.yarn)}</span>`:''}</div>
    ${p.notes?`<div class="card" style="white-space:pre-wrap">${esc(p.notes)}</div>`:''}
    ${parts || `<div class="empty">${mascot('', true)}<p>Füge einen Teil hinzu, zum Beispiel Rücken, Vorderteil oder Ärmel.</p></div>`}
    <button class="btn fab" data-act="new-part">${ICON.plus.replace('<svg','<svg width="22" height="22" style="stroke:#1c1a22;stroke-width:2.2;fill:none;stroke-linecap:round"')} Neuer Teil</button>
    <div style="height:70px"></div></div>`;
}

function viewProjectEdit(p){
  const isNew = !p;
  p = p || { name:'', needle:'', yarn:'', notes:'', status:'active' };
  app.innerHTML = `<div class="screen">
    <div class="top"><button class="icon-btn" data-act="cancel" aria-label="Zurück">${ICON.back}</button>
      <h2>${isNew?'Neues Projekt':'Projekt'}</h2></div>
    <form id="f" class="card">
      <label>Name</label><input name="name" value="${esc(p.name)}" placeholder="z. B. Lila Pulli" required maxlength="60" autocomplete="off">
      <div class="row"><div><label>Nadelstärke</label><input name="needle" value="${esc(p.needle)}" placeholder="4 mm" maxlength="20"></div>
      <div><label>Garn</label><input name="yarn" value="${esc(p.yarn)}" placeholder="Merino, flieder" maxlength="40"></div></div>
      <label>Status</label>
      <div class="seg" id="seg">${Object.entries(STATUS).map(([k,v])=>`<button type="button" data-v="${k}" class="${p.status===k?'on':''}">${v}</button>`).join('')}</div>
      <label>Notizen (Anleitung, Größe, Hinweise …)</label><textarea name="notes" maxlength="2000">${esc(p.notes)}</textarea>
      <div class="stack" style="margin-top:18px"><button class="btn block" type="submit">Speichern</button>
      ${isNew?'':'<button class="btn danger block" type="button" data-act="del-project">Projekt löschen</button>'}</div>
    </form></div>`;
  let status = p.status;
  $('#seg').onclick = e => { const b = e.target.closest('button'); if(!b) return; status = b.dataset.v; [...$('#seg').children].forEach(x=>x.classList.toggle('on',x===b)); };
  $('#f').onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const data = { name:f.get('name').trim()||'Projekt', needle:f.get('needle').trim(), yarn:f.get('yarn').trim(), notes:f.get('notes').trim(), status };
    if (isNew) { const np = { id:uid(), ...data, parts:[] }; db.projects.unshift(np); save(); go('part-edit',{pid:np.id,firstPart:true}); }
    else { Object.assign(p, data); save(); go('project',{pid:p.id}); }
  };
}

function viewPartEdit(p, part){
  const isNew = !part;
  const x = part || { name: route.firstPart ? 'Hauptteil' : '', rows:0, incr:{ on:false, every:6, first:0, done:0, total:0 } };
  const i = x.incr;
  app.innerHTML = `<div class="screen">
    <div class="top"><button class="icon-btn" data-act="cancel" aria-label="Zurück">${ICON.back}</button>
      <h2>${isNew?(route.firstPart?'Womit startest du?':'Neuer Teil'):'Teil bearbeiten'}</h2></div>
    <form id="f" class="card">
      <label>Name des Teils</label><input name="name" value="${esc(x.name)}" placeholder="z. B. Rücken, Ärmel links" required maxlength="40" autocomplete="off">
      <label>${isNew?'Startreihe':'Aktuelle Reihe'}</label><input name="rows" type="number" inputmode="numeric" min="0" value="${x.rows}">
      ${isNew?'<div class="help">Läuft das Projekt schon? Trag hier die Reihe ein, bei der du gerade bist, zum Beispiel 176. Ein neues Projekt startet bei 0.</div>':''}
      <h3 class="section-title">Zunahme-Erinnerung</h3>
      <div class="seg" id="on"><button type="button" data-v="0" class="${i.on?'':'on'}">aus</button><button type="button" data-v="1" class="${i.on?'on':''}">an</button></div>
      <div id="incr" ${i.on?'':'hidden'}>
        <label>Alle wie viele Reihen zunehmen?</label><input name="every" type="number" inputmode="numeric" min="1" value="${i.every||6}">
        <label>Zunahme in Reihe</label><input name="first" type="number" inputmode="numeric" min="1" value="${i.first||''}" placeholder="leer = Startreihe + Abstand">
        <div class="help">Die Reihe, in der du zunimmst. Die Erinnerung kommt eine Reihe vorher, sobald der Zähler auf die Reihe davor springt. Danach geht es im gleichen Abstand weiter.</div>
        <label>Wie oft insgesamt? (leer = unbegrenzt)</label><input name="total" type="number" inputmode="numeric" min="0" value="${i.total||''}" placeholder="unbegrenzt">
        ${isNew?'':`<label>Schon gemacht</label><input name="done" type="number" inputmode="numeric" min="0" value="${i.done||0}">`}
      </div>
      <div class="stack" style="margin-top:20px"><button class="btn block" type="submit">Speichern</button>
      ${isNew?'':'<button class="btn danger block" type="button" data-act="del-part">Teil löschen</button>'}</div>
    </form></div>`;
  let on = i.on;
  $('#on').onclick = e => { const b = e.target.closest('button'); if(!b) return; on = b.dataset.v==='1'; [...$('#on').children].forEach(y=>y.classList.toggle('on',y===b)); $('#incr').hidden = !on; };
  $('#f').onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const n = k => Math.max(0, parseInt(f.get(k),10) || 0);
    const every = Math.max(1, n('every') || 6);
    const rows = n('rows');
    const first = n('first') || (rows > 0 ? rows + every : every);
    const incr = { on, every, first, total: n('total'), done: isNew ? 0 : n('done') };
    if (isNew) { const np = { id:uid(), name:f.get('name').trim()||'Teil', rows, incr }; p.parts.push(np); save(); go('counter',{pid:p.id,part:np.id}); }
    else { x.name = f.get('name').trim()||'Teil'; x.rows = rows; x.incr = incr; delete x.incr.ack; save(); go('counter',{pid:p.id,part:x.id}); }
  };
}

function viewSettings(){
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  app.innerHTML = `<div class="screen">
    <div class="top"><button class="icon-btn" data-act="home" aria-label="Zurück">${ICON.back}</button><h2>Einstellungen</h2></div>
    <div class="card"><h3>Vollbild</h3>
      <p class="meta">${standalone?'Die App läuft schon im Vollbild, so wie sie soll.':'Safari zeigt oben und unten Leisten. Tippe auf Teilen, dann auf „Zum Home-Bildschirm“. Starte die App danach über das Hasen-Symbol, dann ist alles im Vollbild.'}</p></div>
    <div class="card"><h3>Sicherung</h3>
      <p class="meta">Alle Daten liegen nur auf diesem iPhone. Kopiere ab und zu die Sicherung und speichere sie in einer Notiz.</p>
      <div class="stack"><button class="btn ghost block" data-act="export">Sicherung kopieren</button>
      <textarea id="imp" placeholder="Sicherung hier einfügen …" style="min-height:70px"></textarea>
      <button class="btn ghost block" data-act="import">Sicherung einspielen</button></div></div>
    <div class="empty">${mascot('',true)}<p class="small">Gestrickt mit Liebe und ein bisschen Code.</p></div></div>`;
}

/* ---------- Zähler ---------- */
let wake = null;
async function requestWake(){ try { if ('wakeLock' in navigator) wake = await navigator.wakeLock.request('screen'); } catch(e){} }
function releaseWake(){ try { wake && wake.release(); } catch(e){} wake = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState==='visible' && document.body.classList.contains('in-counter')) requestWake(); });

function counterBody(p, part){
  const i = part.incr;
  const sw = `<button class="switch ${i.on?'on':''}" data-act="toggle-incr" role="switch" aria-checked="${i.on}" aria-label="Zunahme-Erinnerung"><i></i></button>`;
  if (!i.on) return `<div class="incr-box off"><div class="big">–</div><div class="txt">Erinnerung aus<small>Zum Einschalten antippen</small></div>${sw}</div>`;
  const n = nextIncr(part);
  if (n === null) return `<div class="incr-box"><div class="big">✓</div><div class="txt">Alle Zunahmen geschafft<small>${i.done} von ${i.total}</small></div>${sw}</div>`;
  const left = n - 1 - part.rows;   // fertige Reihen bis zur Zunahmereihe
  const total = i.total ? ` · ${i.done}/${i.total} gemacht` : (i.done ? ` · ${i.done} gemacht` : '');
  const label = left===0 ? 'Nächste Reihe zunehmen' : left===1 ? 'Reihe, dann zunehmen' : 'Reihen, dann zunehmen';
  return `<div class="incr-box ${left<=2?'soon':''} ${left===0?'now':''}"><div class="big">${left===0?'!':left}</div>
    <div class="txt">${label}<small>Zunahme in Reihe ${n}${total}</small></div>${sw}</div>`;
}
function viewCounter(p, part){
  document.body.classList.add('in-counter');
  app.innerHTML = `<div class="counter screen">
    <div class="top">
      <button class="icon-btn" data-act="project" aria-label="Zurück">${ICON.back}</button>
      <div class="titles"><h2>${esc(part.name)}</h2><div class="meta">${esc(p.name)}</div></div>
      <button class="icon-btn" data-act="edit-part" aria-label="Teil bearbeiten">${ICON.gear}</button></div>
    <div class="count-wrap"><div class="mascot-top">${mascot()}</div><div class="count" id="count">${part.rows}</div><div class="sub">Reihen</div></div>
    <div id="incr">${counterBody(p, part)}</div>
    <div class="plus-area"><button class="plus" id="plus" aria-label="Eine Reihe weiter">${ICON.plus}</button></div>
    <div class="bottom">
      <div><button class="icon-btn" data-act="minus" aria-label="Eine Reihe zurück">${ICON.minus}</button>zurück</div>
      <div><button class="icon-btn" data-act="fullscreen" aria-label="Vollbild">${ICON.full}</button>Vollbild</div>
    </div></div>`;
  requestWake();
  const plus = $('#plus');
  let last = 0;
  const tap = e => {
    e.preventDefault();
    const t = Date.now(); if (t - last < 60) return; last = t;
    addRow(p, part, 1);
  };
  plus.addEventListener('pointerdown', tap);
  plus.addEventListener('click', e => e.preventDefault());
}
function refreshCounter(p, part, bump){
  const c = $('#count'); if (!c) return;
  c.textContent = part.rows;
  if (bump) { c.classList.add('bump'); setTimeout(()=>c.classList.remove('bump'),120); }
  $('#incr').innerHTML = counterBody(p, part);
}
function onIncrGrid(part){
  const i = part.incr; if (!i || !i.on || !i.every) return false;
  const first = i.first || i.every;
  return part.rows >= first && (part.rows - first) % i.every === 0;
}
function addRow(p, part, d){
  if (d > 0 && isIncrRow(part)) part.incr.done++;                 // Reihe mit Zunahme fertig
  if (d < 0 && part.rows > 0 && onIncrGrid(part) && part.incr.done > 0) part.incr.done--;
  part.rows = Math.max(0, part.rows + d);
  save();
  refreshCounter(p, part, d>0);
  if (d>0 && isIncrRow(part)) showIncr(p, part);
}
function showIncr(p, part){
  const o = $('#overlay');
  const i = part.incr;
  const num = i.done + 1;
  o.className = 'overlay';
  o.innerHTML = `<div class="box">${mascot('', true)}<h2>Nächste Reihe zunehmen</h2>
    <p>Reihe ${part.rows+1}${i.total?` · Zunahme ${num} von ${i.total}`:` · Zunahme Nr. ${num}`}<br><span style="font-size:16px;opacity:.7">Wenn die Reihe fertig ist, tippe auf Gemacht. Das zählt wie ein Plus.</span></p>
    <button class="btn" data-act="incr-done">Gemacht, +1</button>
    <div style="margin-top:16px"><button class="link" data-act="incr-skip">später</button></div></div>`;
  o.hidden = false;
  o.dataset.pid = p.id; o.dataset.part = part.id;
  flash();
}
function flash(){ const f=$('#flash'); f.hidden=false; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); clearTimeout(flash.t); flash.t=setTimeout(()=>{f.hidden=true;f.classList.remove('go')},1400); }
function closeOverlay(){ const o = $('#overlay'); o.hidden = true; o.innerHTML=''; }
function dialog(html){ const o = $('#overlay'); o.className='overlay dialog'; o.innerHTML = `<div class="box">${html}</div>`; o.hidden = false; }
function toast(t){ const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(()=>el.hidden=true, 2200); }

/* ---------- Klicks ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  const p = route.pid ? find(route.pid) : null;
  const part = p && route.part ? findPart(p, route.part) : null;
  switch(a){
    case 'home': return go('home');
    case 'settings': return go('settings');
    case 'open': return go('project',{pid:b.dataset.id});
    case 'new-project': return go('project-edit',{});
    case 'edit-project': return go('project-edit',{pid:p.id});
    case 'new-part': return go('part-edit',{pid:p.id});
    case 'count': return go('counter',{pid:p.id,part:b.dataset.part});
    case 'project': return go('project',{pid:p.id});
    case 'edit-part': return go('part-edit',{pid:p.id,part:part.id});
    case 'cancel': return go(p ? (part ? 'counter' : 'project') : 'home', p ? (part ? {pid:p.id,part:part.id} : {pid:p.id}) : {});
    case 'minus': if (part) addRow(p, part, -1); return;
    case 'incr-done': {
      const o = $('#overlay'); const pp = find(o.dataset.pid); const x = findPart(pp, o.dataset.part);
      closeOverlay();
      if (x) addRow(pp, x, 1);
      return;
    }
    case 'incr-skip': return closeOverlay();
    case 'toggle-incr': if (part) { part.incr.on = !part.incr.on; delete part.incr.ack; save(); refreshCounter(p, part); } return;
    case 'del-project': return dialog(`<h2>Projekt löschen?</h2><p>„${esc(p.name)}“ mit allen Teilen wird entfernt.</p>
      <div class="stack"><button class="btn danger block" data-act="del-project-yes">Ja, löschen</button><button class="btn ghost block" data-act="close">Abbrechen</button></div>`);
    case 'del-project-yes': db.projects = db.projects.filter(x=>x.id!==p.id); save(); return go('home');
    case 'del-part': return dialog(`<h2>Teil löschen?</h2><p>„${esc(part.name)}“ wird entfernt.</p>
      <div class="stack"><button class="btn danger block" data-act="del-part-yes">Ja, löschen</button><button class="btn ghost block" data-act="close">Abbrechen</button></div>`);
    case 'del-part-yes': p.parts = p.parts.filter(x=>x.id!==part.id); save(); return go('project',{pid:p.id});
    case 'close': return closeOverlay();
    case 'fullscreen': {
      const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
      if (standalone) return toast('Du bist schon im Vollbild');
      const el = document.documentElement;
      if (document.fullscreenEnabled && el.requestFullscreen) {
        try { document.fullscreenElement ? await document.exitFullscreen() : await el.requestFullscreen(); } catch(err){}
        return;
      }
      return dialog(`<h2>Vollbild</h2><p>Auf dem iPhone geht das über den Home-Bildschirm: Teilen-Symbol in Safari antippen, „Zum Home-Bildschirm“ wählen und die App danach über das Hasen-Symbol starten.</p>
        <button class="btn block" data-act="close">Verstanden</button>`);
    }
    case 'export': {
      const txt = JSON.stringify(db);
      try { await navigator.clipboard.writeText(txt); toast('Sicherung kopiert'); }
      catch(err){ const t = $('#imp'); t.value = txt; t.select(); toast('Text markieren und kopieren'); }
      return;
    }
    case 'import': {
      try {
        const d = JSON.parse($('#imp').value.trim());
        if (!d || !Array.isArray(d.projects)) throw 0;
        db = d; db.last = null; save(); toast('Sicherung eingespielt'); return go('home');
      } catch(err){ return toast('Das hat nicht geklappt'); }
    }
  }
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(()=>{});
render();
})();

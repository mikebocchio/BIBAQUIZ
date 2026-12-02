/* BibaQuiz — quiz vero/falso per materia e argomento. Tipi di domanda estendibili (TYPES). */
const $ = s => document.querySelector(s);
const LS = 'bibaquiz.v1';
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- stato salvato (localStorage) ---------- */
const DEF = { settings: { gap: 4, poolExit: 2, nVer: 30, bal: true }, pool: {}, hist: [], imported: [], sel: { subj: null, topics: [] } };
function load() {
  try { const s = JSON.parse(localStorage.getItem(LS)); if (s) return { ...DEF, ...s, settings: { ...DEF.settings, ...s.settings } }; } catch (e) { }
  return JSON.parse(JSON.stringify(DEF));
}
function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { } }
let S = load();

/* ---------- tipi di domanda (aggiungere qui multipla / aperta) ---------- */
const TYPES = {
  vf: {
    render(q, onAnswer, locked, chosen) {
      return `<div class="vf">
        <button class="btn v ${chosen === true ? 'chosen' : ''}" data-ans="1" ${locked ? 'disabled' : ''}>VERO</button>
        <button class="btn f ${chosen === false ? 'chosen' : ''}" data-ans="0" ${locked ? 'disabled' : ''}>FALSO</button></div>`;
    },
    readAnswer: el => el.dataset.ans === '1',
    check: (q, a) => a === q.risposta,
    show: v => v ? 'VERO' : 'FALSO',
  },
};

/* ---------- dati ---------- */
let SUBJECTS = [];   // {slug, materia, domande:[{id,uid,type,argomento,testo,risposta,spiegazione}]}
let QBYUID = {};

const slug = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'materia';

function normalize(raw, fallbackName) {
  const materia = raw.materia || fallbackName || 'Materia';
  const sl = slug(materia);
  const domande = (raw.domande || []).map((q, i) => ({
    type: 'vf', argomento: 'Generale', spiegazione: '', ...q,
    uid: sl + ':' + (q.id ?? i),
  })).filter(q => TYPES[q.type] && q.testo);
  return { slug: sl, materia, domande };
}

async function loadAll() {
  const list = [];
  try {
    const man = await (await fetch('data/manifest.json', { cache: 'no-cache' })).json();
    for (const f of man.materie) {
      try { list.push(normalize(await (await fetch('data/' + f, { cache: 'no-cache' })).json(), f)); } catch (e) { console.warn('errore', f, e); }
    }
    GUIDES = await loadGuides(man.guide);
    SIMS = await loadSims(man.simulazioni);
  } catch (e) { console.warn('manifest non caricato (apri da un server, non da file://)', e); }
  for (const imp of S.imported) { const n = normalize(imp); const i = list.findIndex(x => x.slug === n.slug); if (i >= 0) list[i] = n; else list.push(n); }
  SUBJECTS = list;
  QBYUID = {};
  list.forEach(s => s.domande.forEach(q => QBYUID[q.uid] = q));
  if (!SUBJECTS.find(s => s.slug === S.sel.subj)) { S.sel.subj = SUBJECTS[0]?.slug ?? null; S.sel.topics = []; }
}

const curSubj = () => SUBJECTS.find(s => s.slug === S.sel.subj);
const topicsOf = s => [...new Set(s.domande.map(q => q.argomento))];
function selected() {   // domande della selezione corrente
  const s = curSubj(); if (!s) return [];
  return s.domande.filter(q => !S.sel.topics.length || S.sel.topics.includes(q.argomento));
}
const poolQs = () => selected().filter(q => S.pool[q.uid]);

/* ---------- pool errori ---------- */
function record(q, ok) {
  if (ok) {
    const p = S.pool[q.uid];
    if (p) { p.s++; if (p.s >= S.settings.poolExit) delete S.pool[q.uid]; }
  } else S.pool[q.uid] = { s: 0 };
  save();
}

/* ---------- router / schermate ---------- */
let G = null;   // sessione corrente
const app = () => $('#app');
const render = (h, quiz) => { document.body.classList.toggle('q', !!quiz); app().innerHTML = h; window.scrollTo(0, 0); };
let picker = false;

function pickerHTML() {
  const s = curSubj(), sel = S.sel.topics;
  return `<button class="backdrop" data-act="closepicker" aria-label="Chiudi"></button>
  <div class="sheet pop"><div class="sheethead"><h3>Materia e argomenti</h3><button class="btn ghost" data-act="closepicker">✕</button></div>
    <div class="sheetbody">
      <div class="sech" style="margin-top:6px">Materia</div>
      <div class="chips">${SUBJECTS.map(x => `<button class="btn ${x.slug === s.slug ? 'sel' : ''}" data-act="subj" data-v="${x.slug}">${esc(x.materia)} <span class="muted small">${x.domande.length}</span></button>`).join('')}</div>
      <div class="sech">Argomenti</div>
      <div class="chips col">
        <button class="btn ${!sel.length ? 'sel' : ''}" data-act="topic" data-v="*">Tutti gli argomenti <span class="muted small">${s.domande.length}</span></button>
        ${topicsOf(s).map(t => `<button class="btn ${sel.includes(t) ? 'sel' : ''}" data-act="topic" data-v="${esc(t)}">${esc(t)} <span class="muted small">${s.domande.filter(q => q.argomento === t).length}</span></button>`).join('')}
      </div>
    </div>
    <div class="sheetfoot"><button class="btn primary big" style="width:100%" data-act="closepicker">Fatto · ${selected().length} domande</button></div>
  </div>`;
}
function showPicker() {
  picker = true;
  let el = $('#picker'); if (!el) { el = document.createElement('div'); el.id = 'picker'; document.body.appendChild(el); }
  const keep = el.querySelector('.sheetbody')?.scrollTop || 0;
  el.innerHTML = pickerHTML();
  el.querySelector('.sheetbody').scrollTop = keep;
}
function closePicker() { picker = false; $('#picker')?.remove(); home(); }

const guidesHTML = () => (GUIDES.length || SIMS.length) ? `<div class="sech">Psicopatologia</div><div class="modes">${GUIDES.map((g, i) =>
  `<button class="btn mode" data-act="guide" data-v="${i}"><span class="ic">📖</span><span><b>${esc(g.titolo)}</b><small>${esc(g.sotto)}${g.sotto ? ' · ' : ''}${gDone(g)}/${g.pagine.length} pagine studiate</small></span></button>`).join('')}
  ${SIMS.length ? `<button class="btn mode primary" data-act="simhome"><span class="ic">⏱️</span><span><b>Simulazione d'esame${S.sim?.run ? ' · IN CORSO' : ''}</b><small>${SIMS.length} casi clinici · timer 90' · checklist e modello${S.sim?.hist?.length ? ' · ' + S.sim.hist.length + ' svolte' : ''}</small></span></button>` : ''}</div>` : '';

function home() {
  G = null;
  const s = curSubj();
  if (!s && GUIDES.length) return render(`<div class="hero"><h1>BibaQuiz</h1></div>${guidesHTML()}`);
  if (!s) {
    return render(`<div class="hero"><h1>BibaQuiz</h1></div>
      <div class="card center"><p>Nessuna materia caricata.</p><p class="muted small">Se hai aperto il file direttamente dal computer, usa un server (o il sito online), oppure importa un file JSON.</p>
      <button class="btn primary" data-act="settings">Importa JSON</button></div>`);
  }
  const topics = topicsOf(s), sel = S.sel.topics, nSel = selected().length, nPool = poolQs().length;
  const last = S.hist.filter(h => h.subj === s.slug).slice(-1)[0];
  render(`
  <div class="hero"><h1>BibaQuiz</h1><p class="muted small">Vero o Falso</p></div>
  <div class="sech">Cosa studi</div>
  <button class="btn mode" data-act="openpicker"><span class="ic">📚</span><span><b>${esc(s.materia)}</b><small>${sel.length ? (sel.length === 1 ? esc(sel[0]) : sel.length + ' argomenti selezionati') : 'Tutti gli argomenti (' + topics.length + ')'} · tocca per cambiare</small></span></button>
  <div class="sech">Modalità · ${nSel} domande</div>
  <div class="modes">
    <button class="btn mode primary" data-act="learn"><span class="ic">🧠</span><span><b>Impara</b><small>Se sbagli, la domanda torna dopo ${S.settings.gap}</small></span></button>
    <button class="btn mode" data-act="poolgo" ${nPool ? '' : 'disabled'}><span class="ic">🎯</span><span><b>Errori da ripassare · ${nPool}</b><small>Esce dalla pool dopo ${S.settings.poolExit} giuste di fila</small></span></button>
    <button class="btn mode" data-act="exam"><span class="ic">📝</span><span><b>Verifica · ${Math.min(S.settings.nVer, nSel)} domande</b><small>${last ? 'Ultimo voto: ' + last.grade + '/30' : 'Voto finale in trentesimi'}</small></span></button>
  </div>
  ${guidesHTML()}
  <div class="row between" style="margin-top:18px">
    <button class="btn ghost small" data-act="stats">📊 Storico</button>
    <button class="btn ghost small" data-act="settings">⚙️ Impostazioni</button>
  </div>`);
}

/* ----- Impara / Pool (stessa logica) ----- */
function startLearn(qs, title) {
  if (!qs.length) return;
  G = { mode: 'learn', title, queue: shuffle(qs).map(q => q.uid), total: qs.length, done: new Set(), seen: 0, wrong: 0, answered: null };
  learnStep();
}
function learnStep() {
  if (!G.queue.length) return learnEnd();
  G.answered = null;
  const q = QBYUID[G.queue[0]], T = TYPES[q.type];
  const pct = Math.round(G.done.size / G.total * 100);
  render(`
  <div class="top"><button class="btn ghost" data-act="home">←</button><h2>${esc(G.title)}</h2><span class="chip">${G.done.size}/${G.total}</span></div>
  <div class="bar"><i style="width:${pct}%"></i></div>
  <div class="qmid"><div class="qin"><span class="tag2">${esc(q.argomento)}</span><div class="qtext">${esc(q.testo)}</div></div></div>
  <div class="qbot">${T.render(q)}</div>`, true);
}
function learnAnswer(ans) {
  if (G.answered) return;
  const uid = G.queue.shift(), q = QBYUID[uid], T = TYPES[q.type], ok = T.check(q, ans);
  G.answered = true; G.seen++;
  record(q, ok);
  if (ok) G.done.add(uid);
  else { G.wrong++; G.queue.splice(Math.min(S.settings.gap, G.queue.length), 0, uid); }
  const pct = Math.round(G.done.size / G.total * 100);
  render(`
  <div class="top"><button class="btn ghost" data-act="home">←</button><h2>${esc(G.title)}</h2><span class="chip">${G.done.size}/${G.total}</span></div>
  <div class="bar"><i style="width:${pct}%"></i></div>
  <div class="qmid"><div class="qin"><span class="tag2">${esc(q.argomento)}</span><div class="qtext">${esc(q.testo)}</div>
    <div class="card fb ${ok ? '' : 'no'}"><h3>${ok ? '✅ Giusto!' : '❌ Sbagliato — era ' + T.show(q.risposta)}</h3>
      <div>${esc(q.spiegazione) || '<span class="muted">—</span>'}</div>
      ${ok ? '' : `<p class="muted small">Tornerà tra ${Math.min(S.settings.gap, G.queue.length)} domande.</p>`}</div></div></div>
  <div class="qbot"><button class="btn primary big" style="width:100%" data-act="next">Continua</button></div>`, true);
}
function learnEnd() {
  const acc = Math.round((G.total / G.seen) * 100);
  render(`
  <div class="hero"><h1>Fatto!</h1></div>
  <div class="card finalecard center"><div class="grade">${G.total}/${G.total}</div>
    <p>Risposte date: ${G.seen} · Errori: ${G.wrong} · Precisione al primo colpo: ${acc}%</p></div>
  <div class="row"><button class="btn primary big" style="flex:1" data-act="home">Menu</button></div>`);
}

/* ----- Verifica ----- */
function startExam() {
  const all = selected(), N = S.settings.nVer;
  let qs;
  if (S.settings.bal) {   // verifica bilanciata: metà vere, metà false (finché ce ne sono)
    const T = shuffle(all.filter(q => q.risposta === true)), F = shuffle(all.filter(q => q.risposta === false));
    let nT = Math.min(T.length, Math.ceil(N / 2)), nF = Math.min(F.length, N - nT);
    nT = Math.min(T.length, N - nF);
    qs = shuffle([...T.slice(0, nT), ...F.slice(0, nF)]);
  } else qs = shuffle(all).slice(0, N);
  if (!qs.length) return;
  G = { mode: 'exam', qs, i: 0, ans: [] };
  examStep();
}
function examStep() {
  const q = G.qs[G.i], T = TYPES[q.type], pct = Math.round(G.i / G.qs.length * 100);
  render(`
  <div class="top"><button class="btn ghost" data-act="examquit">✕</button><h2>Verifica</h2><span class="chip">${G.i + 1}/${G.qs.length}</span></div>
  <div class="bar"><i style="width:${pct}%"></i></div>
  <div class="qmid"><div class="qin"><span class="tag2">${esc(q.argomento)}</span><div class="qtext">${esc(q.testo)}</div></div></div>
  <div class="qbot">${T.render(q)}</div>`, true);
}
function examAnswer(a) {
  G.ans.push(a);
  if (++G.i >= G.qs.length) return examEnd();
  examStep();
}
function examEnd() {
  let c = 0; const errs = [];
  G.qs.forEach((q, i) => { const ok = TYPES[q.type].check(q, G.ans[i]); record(q, ok); if (ok) c++; else errs.push([q, G.ans[i]]); });
  const n = G.qs.length, grade = Math.round(c / n * 30), lode = c === n;
  S.hist.push({ t: Date.now(), subj: curSubj().slug, n, c, grade, topics: S.sel.topics.slice() });
  S.hist = S.hist.slice(-100); save();
  render(`
  <div class="hero"><h1>Risultato</h1></div>
  <div class="card finalecard center"><div class="grade">${grade}${lode ? ' e lode' : ''}<span style="font-size:1.6rem">/30</span></div>
    <p>${c} corrette su ${n}${errs.length ? ` · ${errs.length} errori aggiunti alla pool` : ''}</p></div>
  ${errs.length ? `<div class="sech">Errori</div><div class="card">${errs.map(([q, a]) => `
    <div class="err"><div>${esc(q.testo)}</div>
    <div class="ans">Hai risposto <b>${TYPES[q.type].show(a)}</b> · corretto <b>${TYPES[q.type].show(q.risposta)}</b></div>
    ${q.spiegazione ? `<div class="small">${esc(q.spiegazione)}</div>` : ''}</div>`).join('')}</div>` : ''}
  <div class="row"><button class="btn primary big" style="flex:1" data-act="exam">Nuova verifica</button>
  <button class="btn big" style="flex:1" data-act="home">Menu</button></div>`);
}

/* ----- Storico ----- */
function stats() {
  const rows = S.hist.slice().reverse();
  render(`
  <div class="top"><button class="btn ghost" data-act="home">←</button><h2>Storico verifiche</h2></div>
  <div class="card">${rows.length ? `<table><tr><th>Data</th><th>Materia</th><th>Voto</th></tr>${rows.map(h => `<tr><td>${new Date(h.t).toLocaleDateString('it-IT')}</td><td>${esc((SUBJECTS.find(s => s.slug === h.subj) || {}).materia || h.subj)}</td><td><b>${h.grade}</b>/30 <span class="muted small">(${h.c}/${h.n})</span></td></tr>`).join('')}</table>` : '<p class="muted center">Ancora nessuna verifica.</p>'}</div>
  <div class="card"><b>Pool errori totale: ${Object.keys(S.pool).length}</b></div>`);
}

/* ----- Impostazioni / import ----- */
function settings() {
  const st = S.settings;
  render(`
  <div class="top"><button class="btn ghost" data-act="home">←</button><h2>Impostazioni</h2></div>
  <div class="card">
    <div class="lbl"><span>Domande della verifica</span><input type="number" id="s-nVer" min="5" max="200" value="${st.nVer}"></div>
    <div class="lbl"><span>Una sbagliata torna dopo (domande)</span><input type="number" id="s-gap" min="1" max="20" value="${st.gap}"></div>
    <div class="lbl"><span>Giuste di fila per uscire dalla pool</span><input type="number" id="s-poolExit" min="1" max="5" value="${st.poolExit}"></div>
    <div class="lbl"><span>Verifica bilanciata (metà vere, metà false)</span><input type="checkbox" id="s-bal" ${st.bal ? 'checked' : ''} style="width:24px;height:24px"></div>
    <button class="btn primary" data-act="savesettings">Salva</button>
  </div>
  <div class="card"><h3>Importa domande (JSON)</h3>
    <p class="muted small">Scegli uno o più file .json, oppure incolla il contenuto. Restano salvati su questo dispositivo.</p>
    <input type="file" id="file" accept=".json,application/json" multiple>
    <textarea id="paste" placeholder='{"materia":"…","domande":[…]}'></textarea>
    <div class="row" style="margin-top:8px"><button class="btn" data-act="importpaste">Importa testo incollato</button></div>
    ${S.imported.length ? `<p class="small muted">Importate: ${S.imported.map(i => esc(i.materia)).join(', ')} <button class="btn ghost small" data-act="clearimp">rimuovi</button></p>` : ''}
  </div>
  <div class="card"><button class="btn danger" data-act="reset">Azzera pool e storico</button></div>`);
  $('#file').onchange = async e => { for (const f of e.target.files) await doImport(await f.text(), f.name); };
}
async function doImport(text, name) {
  try {
    const j = JSON.parse(text);
    const list = Array.isArray(j) ? j : [j];
    for (const raw of list) {
      if (!raw.domande) throw new Error('manca "domande"');
      const i = S.imported.findIndex(x => slug(x.materia) === slug(raw.materia));
      if (i >= 0) S.imported[i] = raw; else S.imported.push(raw);
    }
    save(); await loadAll(); toast('Importato ✔'); settings();
  } catch (e) { toast('JSON non valido: ' + e.message); }
}
function toast(m) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; document.body.appendChild(d); setTimeout(() => d.remove(), 2400); }

/* ---------- eventi ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ans !== undefined && G) {
    const q = G.mode === 'exam' ? G.qs[G.i] : QBYUID[G.queue[0]];
    const a = TYPES[q.type].readAnswer(b);
    return G.mode === 'exam' ? examAnswer(a) : learnAnswer(a);
  }
  const act = b.dataset.act; if (!act) return;
  switch (act) {
    case 'home': return home();
    case 'openpicker': return showPicker();
    case 'closepicker': return closePicker();
    case 'subj': S.sel.subj = b.dataset.v; S.sel.topics = []; save(); return showPicker();
    case 'topic': {
      const v = b.dataset.v, t = S.sel.topics;
      if (v === '*') S.sel.topics = []; else { const i = t.indexOf(v); i >= 0 ? t.splice(i, 1) : t.push(v); }
      save(); return showPicker();
    }
    case 'learn': return startLearn(selected(), 'Impara');
    case 'poolgo': return startLearn(poolQs(), 'Errori');
    case 'exam': return startExam();
    case 'next': return learnStep();
    case 'examquit': if (confirm('Uscire dalla verifica?')) home(); return;
    case 'stats': return stats();
    case 'settings': return settings();
    case 'savesettings':
      for (const k of ['nVer', 'gap', 'poolExit']) { const v = parseInt($('#s-' + k).value); if (v > 0) S.settings[k] = v; }
      S.settings.bal = $('#s-bal').checked;
      save(); toast('Salvato'); return home();
    case 'importpaste': return doImport($('#paste').value, 'incollato');
    case 'clearimp': S.imported = []; save(); return loadAll().then(settings);
    case 'reset': if (confirm('Azzerare pool errori e storico?')) { S.pool = {}; S.hist = []; save(); toast('Azzerato'); home(); } return;
  }
});

loadAll().then(home);

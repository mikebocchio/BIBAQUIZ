/* BibaQuiz — Simulazione d'esame (caso clinico, 90') con timer, tabella di marcia, appunti e checklist. */
let SIMS = [];                 // casi caricati da data/*.json
let SIMEND = null;             // stato schermata finale {caso, ticks:Set, used, words}
let SIMTIMER = null;

const SIM_PLAN = [             // tabella di marcia (minuti su 90) — vedi guida, sez. 10
  [0, 10, 'Leggi 2 volte e sottolinea · brutta: ipotesi, differenziali, difese, 3 incontri'],
  [10, 25, 'Analisi preliminare (sviluppo, sintomo, normale/patologico, idea forte)'],
  [25, 33, 'Psicopatologia e difese'],
  [33, 38, 'Telefonata'],
  [38, 52, 'Primo incontro (genitori)'],
  [52, 64, 'Secondo incontro (bambino)'],
  [64, 75, 'Terzo incontro + restituzione'],
  [75, 84, 'Follow-up, prognosi, conclusione'],
  [84, 90, 'Rilettura: psicopatologia, difese, riservatezza, prognosi'],
];
const SIM_GENERIC = [
  'Ho sottolineato età, sintomo, durata, fattore scatenante, chi telefona/invia, composizione familiare',
  'Analisi preliminare: sviluppo, normale vs patologico, «idea forte» / paradosso evolutivo',
  'Ipotesi principale + 1-2 differenziali (cause organiche escluse col pediatra)',
  'Ho NOMINATO la psicopatologia (orientamento diagnostico, non etichetta) e la sua durata/prognosi',
  'Ho descritto 3-5 difese (bambino e genitori), ognuna agganciata a un dato del testo',
  'Telefonata: chi chiama, chi manca, entrambi i genitori senza il bambino, aggancio',
  'Primo incontro: invio e motivazione reale, cosa è stato detto al bambino, anamnesi, osservo la coppia, contratto',
  'Col bambino: gioco/disegno spontanei prima; nessun test alla 1ª seduta; strumenti adatti all\'età; domanda finale',
  'Dati inventati introdotti da «immaginiamo che…» e coerenti con l\'ipotesi',
  'Restituzione: orientamento (non etichetta), indicazioni concrete che valorizzano i genitori, riservatezza (non mostro disegni/gioco)',
  'Proposta coerente con la durata del sintomo (chiudere / ripetibile / psicoterapia breve o lunga / sostegno genitori / invio)',
  'Follow-up a data precisa e prognosi',
  'Ho citato controtransfert / holding e, se avanzava tempo, uno scenario alternativo',
];

const SS = () => (S.sim = S.sim || { hist: [], draft: {}, run: null, fascia: 'tutti', dur: 90 });
const simCase = id => SIMS.find(c => c.id === id);
const fmt = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const wordsOf = t => (String(t).trim().match(/\S+/g) || []).length;
const simStop = () => { if (SIMTIMER) { clearInterval(SIMTIMER); SIMTIMER = null; } };

async function loadSims(file) {
  if (!file) return [];
  try { return (await (await fetch('data/' + file, { cache: 'no-cache' })).json()).casi || []; }
  catch (e) { console.warn('simulazioni non caricate', e); return []; }
}

/* ---------- home della simulazione ---------- */
const FASCE = [['tutti', 'Tutte'], ['esame', 'Casi d\'esame'], ['0-3', '0-3'], ['4-6', '4-6'], ['7-10', '7-10'], ['11-14', '11-14']];
const simPool = () => { const f = SS().fascia; return SIMS.filter(c => f === 'tutti' || (f === 'esame' ? c.esame : (c.fascia === f || (f === '4-6' && c.fascia === '0-6') || (f === '0-3' && c.fascia === '0-6')))); };
const simBest = id => { const h = SS().hist.filter(x => x.caso === id); return h.length ? Math.max(...h.map(x => x.score / x.tot)) : null; };

function simHome() {
  simStop(); const st = SS();
  if (st.run && simCase(st.run.caso)) return simRun();
  const pool = simPool(), fresh = pool.filter(c => !st.hist.some(h => h.caso === c.id));
  render(`
  <div class="top"><button class="btn ghost" data-act="home">←</button><h2>Simulazione d'esame</h2></div>
  <div class="card center" style="margin-top:14px"><div style="font-size:2.4rem">⏱️</div>
    <p class="muted small" style="margin:.2em 0 .8em">Un caso clinico, il timer che scorre, una tabella di marcia. Scrivi su carta (o nell'area appunti). Alla fine ti autovaluti con la checklist e confronti con l'elaborato modello.</p>
    <div class="seg">${[90, 60, 45].map(d => `<button class="btn ${st.dur === d ? 'sel' : ''}" data-act="simdur" data-v="${d}">${d}'</button>`).join('')}</div></div>
  <div class="sech">Quale caso</div>
  <div class="chips">${FASCE.map(([k, l]) => `<button class="btn ${st.fascia === k ? 'sel' : ''}" data-act="simfascia" data-v="${k}">${l}</button>`).join('')}</div>
  <button class="btn mode primary" data-act="simrandom" style="margin-top:12px" ${pool.length ? '' : 'disabled'}><span class="ic">🎲</span><span><b>Caso a sorpresa</b><small>${fresh.length ? fresh.length + ' mai svolti in questa selezione' : 'Hai svolto tutti i casi: ripeti i più deboli'} · ${st.dur} minuti</small></span></button>
  <div class="sech">Scegli tu</div>
  <div class="glist">${pool.map(c => { const b = simBest(c.id); return `<button class="btn grow ${b !== null ? 'done' : ''}" data-act="simstart" data-v="${c.id}"><span>${b !== null ? '✓' : '○'}</span><span><b>${c.esame ? '★ ' : ''}${esc(simLabel(c))}</b>${b !== null ? ` <span class="muted small">· miglior punteggio ${Math.round(b * 100)}%</span>` : ''}<br><span class="muted small">${esc(c.testo.slice(0, 90))}…</span></span></button>`; }).join('')}</div>
  ${st.hist.length ? `<div class="sech">Storico simulazioni</div><div class="card"><table>${st.hist.slice().reverse().slice(0, 10).map(h => `<tr><td>${new Date(h.t).toLocaleDateString('it-IT')}</td><td>${esc(simLabel(simCase(h.caso) || { id: h.caso }))}</td><td>${h.min}'</td><td><b>${h.score}/${h.tot}</b></td></tr>`).join('')}</table></div>` : ''}`);
}
const simLabel = c => !c.testo ? 'Caso rimosso' : c.esame ? 'Caso d\'esame ' + (c.id === 'e3' ? '3 · adozione' : '4 · separazione') : 'Caso ' + (SIMS.filter(x => !x.esame).indexOf(c) + 1) + ' · fascia ' + c.fascia;

/* ---------- svolgimento ---------- */
function simStart(id) {
  const st = SS(); st.run = { caso: id, start: Date.now(), dur: st.dur }; save(); simRun();
}
function simRun() {
  simStop(); const st = SS(), run = st.run, c = simCase(run.caso); if (!c) { st.run = null; save(); return simHome(); }
  if (run.ended) return simFinish();        // ricaricata la pagina dopo la consegna: torna all'autovalutazione
  render(`
  <div class="simbar"><button class="btn ghost" data-act="simquit" aria-label="Annulla">✕</button>
    <div class="clock" id="simclock">--:--</div>
    <button class="btn primary" data-act="simend">Consegna</button></div>
  <div class="bar"><i id="simprog" style="width:0%"></i></div>
  <div class="status me" id="simphase" style="margin-top:10px"></div>
  <div class="card doc simtext"><span class="tag2">${esc(simLabel(c))}</span><p style="font-size:1.12rem;margin-top:.7em">${esc(c.testo)}</p>
    <p class="muted small">Cosa ti si chiede: analisi, ipotesi con psicopatologia e difese, telefonata, 3 incontri, restituzione, follow-up.</p></div>
  <details class="card"><summary>✍️ Appunti / brutta <span class="muted small" id="simwc"></span></summary>
    <textarea id="simnote" class="simnote" placeholder="Scaletta, ipotesi, difese… (si salva da solo)">${esc(st.draft[c.id] || '')}</textarea></details>`);
  const note = $('#simnote'); const upd = () => { $('#simwc').textContent = '· ' + wordsOf(note.value) + ' parole'; };
  note.oninput = () => { st.draft[c.id] = note.value; save(); upd(); }; upd();
  const tick = () => {
    if (!$('#simclock')) return simStop();
    const tot = run.dur * 60, el = (Date.now() - run.start) / 1000, left = tot - el, k = 90 / run.dur;
    const clock = $('#simclock'); clock.textContent = left >= 0 ? fmt(left) : '+' + fmt(-left);
    clock.classList.toggle('late', left < 0); clock.classList.toggle('warn', left >= 0 && left < 600);
    $('#simprog').style.width = Math.min(100, el / tot * 100) + '%';
    const mm = el / 60 * k, ph = SIM_PLAN.find(p => mm >= p[0] && mm < p[1]) || SIM_PLAN[SIM_PLAN.length - 1];
    const lbl = left < 0 ? '⏰ Tempo scaduto: chiudi la frase e consegna.' : `Ora dovresti essere qui (${Math.round(ph[0] / k)}-${Math.round(ph[1] / k)}'): <b>${ph[2]}</b>`;
    if ($('#simphase').dataset.l !== lbl) { $('#simphase').dataset.l = lbl; $('#simphase').innerHTML = lbl; }
    if (left < 0 && !run.beeped) { run.beeped = 1; navigator.vibrate?.([300, 150, 300]); toast('⏰ Tempo scaduto'); }
  };
  tick(); SIMTIMER = setInterval(tick, 1000);
}
function simFinish() {
  simStop(); const st = SS(), run = st.run, c = simCase(run.caso);
  if (!run.ended) { run.ended = Date.now(); save(); }
  const used = Math.round((run.ended - run.start) / 60000), words = wordsOf(st.draft[c.id] || '');
  SIMEND = { caso: c, ticks: new Set(run.ticks || []), used, dur: run.dur, words };
  simEnd();
}
function simItems(c) { return [...c.chiavi.map(t => ['★ ' + t, 'k']), ...SIM_GENERIC.map(t => [t, 'g'])]; }
function simEnd() {
  const E = SIMEND, c = E.caso, items = simItems(c), model = simModel(c);
  render(`
  <div class="top"><button class="btn ghost" data-act="simhome2">←</button><h2>Autovalutazione</h2></div>
  <div class="card finalecard center"><div class="grade" id="simscore">${E.ticks.size}/${items.length}</div>
    <p class="muted small" style="margin:0">${esc(simLabel(c))} · ${E.used}' su ${E.dur}'${E.words ? ' · ' + E.words + ' parole negli appunti' : ''}</p></div>
  <p class="muted small">Rileggi il tuo elaborato e spunta ciò che c'era davvero. Le ★ sono i punti specifici di questo caso.</p>
  <div class="glist" id="simchk">${items.map(([t, k], i) => `<button class="btn grow chk ${k} ${E.ticks.has(i) ? 'on' : ''}" data-act="simtick" data-v="${i}"><span>${E.ticks.has(i) ? '✓' : '○'}</span><span>${esc(t)}</span></button>`).join('')}</div>
  ${model.length ? `<div class="sech">Elaborato modello</div>${model.map(p => `<details class="card"><summary><b>${esc(p.titolo)}</b></summary><div class="doc" style="padding-top:8px">${md2html(p.body)}</div></details>`).join('')}` : ''}
  <div class="row" style="margin-top:14px"><button class="btn primary big" style="flex:1" data-act="simsave">Salva e chiudi</button></div>`);
}
function simModel(c) {
  const g = typeof GUIDES !== 'undefined' && GUIDES[0]; if (!g) return [];
  return (c.modello || []).map(pre => g.pagine.find(p => p.titolo.startsWith(pre))).filter(Boolean);
}
function simSave() {
  const E = SIMEND, st = SS(), tot = simItems(E.caso).length;
  st.hist.push({ t: Date.now(), caso: E.caso.id, min: E.used, score: E.ticks.size, tot, words: E.words });
  st.hist = st.hist.slice(-100); st.run = null; save(); SIMEND = null; toast('Simulazione salvata ✔'); simHome();
}

/* ---------- eventi ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !b.dataset.act) return;
  const v = b.dataset.v, st = SS();
  switch (b.dataset.act) {
    case 'simhome': return simHome();
    case 'simhome2': if (confirm('Uscire senza salvare?')) { st.run = null; save(); simHome(); } return;
    case 'simdur': st.dur = +v; save(); return simHome();
    case 'simfascia': st.fascia = v; save(); return simHome();
    case 'simrandom': {
      const pool = simPool(), fresh = pool.filter(c => !st.hist.some(h => h.caso === c.id)), from = fresh.length ? fresh : pool.slice().sort((a, b) => (simBest(a.id) ?? 0) - (simBest(b.id) ?? 0)).slice(0, 4);
      return simStart(from[Math.random() * from.length | 0].id);
    }
    case 'simstart': return simStart(v);
    case 'simquit': if (confirm('Annullare la simulazione in corso?')) { simStop(); st.run = null; save(); simHome(); } return;
    case 'simend': if (confirm('Consegnare ora?')) simFinish(); return;
    case 'simtick': {
      const i = +v; SIMEND.ticks.has(i) ? SIMEND.ticks.delete(i) : SIMEND.ticks.add(i);
      st.run.ticks = [...SIMEND.ticks]; save();
      b.classList.toggle('on', SIMEND.ticks.has(i)); b.firstElementChild.textContent = SIMEND.ticks.has(i) ? '✓' : '○';
      $('#simscore').textContent = SIMEND.ticks.size + '/' + simItems(SIMEND.caso).length; return;
    }
    case 'simsave': return simSave();
  }
});

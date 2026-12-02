/* BibaQuiz — lettore di guide (Markdown) con indice, ricerca e "studiata". Usa i globali di app.js ($, esc, render, S, save, home, toast). */
let GUIDES = [];     // {id, titolo, sotto, sezioni:[{titolo, pagine:[idx]}], pagine:[{id,titolo,sez,gruppo,body}]}
let GCUR = { g: 0, p: 0, q: '' };

const gnorm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const GS = () => (S.guide = S.guide || { read: {}, last: {} });

/* ---------- caricamento / parsing ---------- */
async function loadGuides(list) {
  const out = [];
  for (const [gi, meta] of (list || []).entries()) {
    try {
      const md = await (await fetch('data/' + meta.file, { cache: 'no-cache' })).text();
      out.push(parseGuide(md, meta, gi));
    } catch (e) { console.warn('guida non caricata', meta.file, e); }
  }
  return out;
}

function parseGuide(md, meta, gi) {
  const secs = []; let cur = { titolo: 'Come usare la guida', lines: [] }; secs.push(cur);
  for (const ln of md.replace(/\r/g, '').split('\n')) {
    const m = /^## (.*)/.exec(ln);
    if (m) { cur = { titolo: m[1].trim(), lines: [] }; secs.push(cur); } else cur.lines.push(ln);
  }
  const pagine = [], sezioni = [];
  secs.forEach((sec, si) => {
    const parts = []; let p = { titolo: null, lines: [] }; parts.push(p);
    for (const ln of sec.lines) {
      const m = /^### (.*)/.exec(ln);
      if (m) { p = { titolo: m[1].trim(), lines: [] }; parts.push(p); } else p.lines.push(ln);
    }
    const S0 = { titolo: sec.titolo, pagine: [] }; sezioni.push(S0);
    let gruppo = '';
    parts.forEach((pt, k) => {
      const body = pt.lines.join('\n').trim();
      if (!body) { if (pt.titolo) gruppo = pt.titolo; return; }
      const multi = parts.length > 1;
      const titolo = pt.titolo || (multi ? 'Introduzione' : sec.titolo);
      const pg = { id: 'g' + gi + ':' + gnorm(sec.titolo).slice(0, 14).replace(/\W+/g, '') + ':' + gnorm(titolo).slice(0, 40).replace(/\W+/g, '') + ':' + k, titolo, sez: sec.titolo, gruppo: pt.titolo ? gruppo : '', body, plain: gnorm(titolo + ' ' + body) };
      S0.pagine.push(pagine.length); pagine.push(pg);
    });
  });
  return { id: 'g' + gi, titolo: meta.titolo, sotto: meta.sottotitolo || '', sezioni: sezioni.filter(s => s.pagine.length), pagine };
}

/* ---------- mini-markdown ---------- */
function inl(t) {
  return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[es\.[^\]]*\]/g, m => `<span class="es">${m}</span>`);
}
function md2html(md) {
  const L = md.split('\n'); let h = '', i = 0;
  while (i < L.length) {
    const ln = L[i];
    if (!ln.trim()) { i++; continue; }
    if (ln.startsWith('|')) {                       // tabella
      const rows = []; while (i < L.length && L[i].startsWith('|')) { rows.push(L[i]); i++; }
      const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = cells(rows[0]), body = rows.slice(2).map(cells);
      h += `<div class="tw"><table class="gt"><thead><tr>${head.map(c => `<th>${inl(c)}</th>`).join('')}</tr></thead><tbody>` +
        body.map(r => `<tr>${r.map((c, k) => `<td data-l="${esc(head[k] || '')}">${inl(c)}</td>`).join('')}</tr>`).join('') + '</tbody></table></div>';
      continue;
    }
    if (ln.startsWith('- ')) {                      // elenco
      const its = []; while (i < L.length && L[i].startsWith('- ')) { its.push(L[i].slice(2)); i++; }
      h += '<ul>' + its.map(x => `<li>${inl(x)}</li>`).join('') + '</ul>'; continue;
    }
    if (ln.startsWith('#### ')) { h += `<h4>${inl(ln.slice(5))}</h4>`; i++; continue; }
    if (ln.startsWith('# ')) { h += `<h3 class="dt">${inl(ln.slice(2))}</h3>`; i++; continue; }
    const para = []; while (i < L.length && L[i].trim() && !/^(\||- |#)/.test(L[i])) { para.push(L[i]); i++; }
    const t = para.join(' ');
    if (/^\*\*\+ ESPANSIONE/.test(t)) {      // tiene l'eventuale etichetta in grassetto ("Differenziali", "Scenario alternativo")
      let r = t.replace(/^\*\*\+ ESPANSIONE\s*(\([^)]*\))?\s*/, '');
      r = r.startsWith('**') ? r.replace(/^\*\*\s*/, '') : '**' + r;
      h += `<div class="exp"><span class="expl">+ Espansione</span>${inl(r)}</div>`;
    } else h += `<p>${inl(t)}</p>`;
  }
  return h;
}

/* ---------- schermate ---------- */
const gcur = () => GUIDES[GCUR.g];
const gDone = g => g.pagine.filter(p => GS().read[p.id]).length;

function guideIndex(gi = GCUR.g) {
  GCUR.g = gi; const g = gcur(); if (!g) return home();
  const last = g.pagine.find(p => p.id === GS().last[g.id]);
  render(`
  <div class="top"><button class="btn ghost" data-act="home">←</button><h2>${esc(g.titolo)}</h2><span class="chip">${gDone(g)}/${g.pagine.length}</span></div>
  <div class="bar"><i style="width:${Math.round(gDone(g) / g.pagine.length * 100)}%"></i></div>
  <div style="margin:12px 0 4px"><input type="text" id="gsearch" placeholder="🔍 Cerca nella guida (es. adozione, proiezione, Patte Noir)" value="${esc(GCUR.q)}" autocomplete="off"></div>
  <div id="gres"></div>
  <div id="gbody">${indexBody(g, last)}</div>`);
  if (GCUR.q) gSearch();
  else if (GCUR.back) { GCUR.back = false; $('details[open]')?.scrollIntoView({ block: 'start' }); }   // torna alla sezione da cui vieni
}

function indexBody(g, last) {
  const jump = (label, n) => { const s = g.sezioni.find(x => x.titolo.startsWith(n + '.')); return s ? `<button class="btn" data-act="gjump" data-v="${g.sezioni.indexOf(s)}">${label}</button>` : ''; };
  return `
  ${last ? `<button class="btn mode primary" data-act="gopage" data-v="${g.pagine.indexOf(last)}" style="margin-top:10px"><span class="ic">▶</span><span><b>Riprendi</b><small>${esc(last.titolo)}</small></span></button>` : ''}
  <div class="sech">Percorso consigliato</div>
  <div class="chips">${jump('① Metodo', 1)}${jump('② Casi dell\'esame (foto)', 12)}${jump('③ Elaborati 90\'', 10)}${jump('④ Tabella rapida', 8)}${jump('⑤ Difese', 4)}${jump('⑥ Catalogo', 11)}</div>
  <div class="sech">Indice</div>
  ${g.sezioni.map((s, si) => {
    const dn = s.pagine.filter(i => GS().read[g.pagine[i].id]).length;
    const open = s.pagine.includes(g.pagine.indexOf(last)) || si === GCUR.open;
    let gr = '';
    return `<details class="card gsec" ${open ? 'open' : ''} data-si="${si}"><summary><b>${esc(s.titolo)}</b> <span class="muted small">${dn}/${s.pagine.length}</span></summary>
      <div class="glist">${s.pagine.map(i => {
        const p = g.pagine[i]; let hd = '';
        if (p.gruppo && p.gruppo !== gr) { gr = p.gruppo; hd = `<div class="gg">${esc(gr)}</div>`; }
        return hd + `<button class="btn grow ${GS().read[p.id] ? 'done' : ''}" data-act="gopage" data-v="${i}"><span>${GS().read[p.id] ? '✓' : '○'}</span><span>${esc(p.titolo)}</span></button>`;
      }).join('')}</div></details>`;
  }).join('')}`;
}

function gSearch() {
  const g = gcur(), q = gnorm(GCUR.q).trim(), box = $('#gres'), body = $('#gbody');
  if (!box) return;
  if (q.length < 2) { box.innerHTML = ''; body.style.display = ''; return; }
  const words = q.split(/\s+/);
  const hits = g.pagine.map((p, i) => ({ p, i, n: words.every(w => p.plain.includes(w)) ? p.plain.split(words[0]).length - 1 + (gnorm(p.titolo).includes(words[0]) ? 50 : 0) : 0 })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 30);
  body.style.display = 'none';
  box.innerHTML = `<div class="sech">${hits.length} risultati</div>` + (hits.map(({ p, i }) => {
    const raw = p.body.replace(/\*\*/g, '').replace(/^[|#-]+ ?/gm, '').replace(/\s+/g, ' '), at = Math.max(0, gnorm(raw).indexOf(words[0])), sn = raw.slice(Math.max(0, at - 60), at + 120);
    return `<button class="btn mode" data-act="gopage" data-v="${i}"><span><b>${esc(p.titolo)}</b><small>${esc(p.sez)}</small><small>…${esc(sn)}…</small></span></button>`;
  }).join('') || '<p class="muted center">Nessun risultato.</p>');
}

function guidePage(i) {
  const g = gcur(), p = g.pagine[i]; if (!p) return guideIndex();
  GCUR.p = i; GCUR.open = g.sezioni.findIndex(s => s.pagine.includes(i)); GCUR.back = true; GS().last[g.id] = p.id; save();
  let html = md2html(p.body);
  const q = gnorm(GCUR.q).trim();
  if (q.length >= 2) {
    const acc = { a: 'aàáâä', e: 'eèéêë', i: 'iìíîï', o: 'oòóôö', u: 'uùúûü' };   // evidenzia anche senza accenti
    const re = new RegExp(gnorm(GCUR.q).trim().split(/\s+/).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[aeiou]/g, c => '[' + acc[c] + ']')).join('|'), 'gi');
    html = html.replace(/(<[^>]+>)|([^<]+)/g, (m, tag, tx) => tag ? tag : tx.replace(re, '<mark>$&</mark>'));
  }
  const done = !!GS().read[p.id];
  render(`
  <div class="top"><button class="btn ghost" data-act="gidx">←</button><h2>${esc(p.titolo)}</h2><span class="chip">${i + 1}/${g.pagine.length}</span></div>
  <div class="muted small" style="margin:8px 2px 0">${esc(p.sez)}${p.gruppo ? ' · ' + esc(p.gruppo) : ''}</div>
  <div class="card doc">${html}</div>
  <div class="gnav">
    <button class="btn" data-act="gprev" ${i ? '' : 'disabled'}>‹</button>
    <button class="btn ${done ? 'sel' : 'primary'}" data-act="gdone" style="flex:1">${done ? '✓ Studiata' : 'Segna come studiata'}</button>
    <button class="btn" data-act="gnext" ${i < g.pagine.length - 1 ? '' : 'disabled'}>›</button>
  </div>`);
  const m = $('.doc mark'); if (m) m.scrollIntoView({ block: 'center' });
}

/* ---------- eventi ---------- */
document.addEventListener('keydown', e => {    // frecce ← → per sfogliare le pagine (desktop)
  if (!$('.gnav') || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (e.key === 'ArrowLeft' && GCUR.p > 0) guidePage(GCUR.p - 1);
  if (e.key === 'ArrowRight' && GCUR.p < gcur().pagine.length - 1) guidePage(GCUR.p + 1);
});
document.addEventListener('input', e => { if (e.target.id === 'gsearch') { GCUR.q = e.target.value; gSearch(); } });
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !b.dataset.act) return;
  const g = gcur(), v = b.dataset.v;
  switch (b.dataset.act) {
    case 'guide': GCUR = { g: +v, p: 0, q: '' }; return guideIndex(+v);
    case 'gidx': return guideIndex();
    case 'gopage': return guidePage(+v);
    case 'gjump': GCUR.open = +v; { const s = g.sezioni[+v]; return guidePage(s.pagine[0]); }
    case 'gprev': return guidePage(GCUR.p - 1);
    case 'gnext': return guidePage(GCUR.p + 1);
    case 'gdone': {
      const p = g.pagine[GCUR.p], r = GS().read; if (r[p.id]) delete r[p.id]; else r[p.id] = 1; save();
      if (r[p.id] && GCUR.p < g.pagine.length - 1) { toast('Studiata ✔'); return guidePage(GCUR.p + 1); }
      return guidePage(GCUR.p);
    }
  }
});

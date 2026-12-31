// 마디별 편집 화면. 원본 그림과 판독 결과를 나란히 두고 고친다.
const $ = (id) => document.getElementById(id);
const API = window.TAB_API || '', SID = new URLSearchParams(location.search).get('id') || '';
const LENGTHS = [1, 2, 4, 8, 16, 32], BENDS = [0, .5, 1, 1.5, 2];
const MARKS = [['dot', '점음표'], ['triplet', '셋잇단'], ['tied', '붙임줄'], ['hammer_or_pull', '해머/풀'], ['slide', '슬라이드'], ['slide_in', '들어오기'], ['slide_out', '나가기'], ['bend', '벤드'],
  ['vibrato', '비브라토'], ['harmonic', '하모닉스'], ['muted', '뮤트 X'], ['ghost', '고스트'], ['palm_mute', '팜뮤트'], ['let_ring', '렛링'], ['tap', '태핑']];
const CYCLE = { bend: BENDS, harmonic: ['', 'a', 'n', 'q'], slide_in: ['', 'i', 'j'], slide_out: ['', 'o', 'u'] };
const NAMES = { slide_in: { '': '들어오기', i: '들어오기 ↗', j: '들어오기 ↘' }, slide_out: { '': '나가기', o: '나가기 ↘', u: '나가기 ↗' } };
const HARMONICS = { '': '하모닉스', a: '하모닉스 A.H.', n: '하모닉스 N.H.', q: '하모닉스 P.H.' };
const OF_BEAT = ['palm_mute', 'let_ring', 'tap', 'triplet'];
const STORE = window.TabStore;      // 웹 화면에서는 PC 프로그램 대신 웹 보관함을 읽고 쓴다(site/store.js)
let song, reads = [], open = null;      // open: {n, bar, beat, string, undo, dirty, typed}

async function call(path, options) {
  if (STORE) return STORE.call(path, options);
  let res;
  try { res = await fetch(API + path, options); } catch { throw new Error('추출 프로그램에 연결하지 못했습니다. 프로그램이 켜져 있는지 확인해 주세요. 고친 내용은 이 화면에 남아 있습니다.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '저장할 수 없는 값이 있습니다. 프렛은 0~30, 템포는 30~300이어야 합니다.');
  return data;
}
const copy = (x) => JSON.parse(JSON.stringify(x));
const size = (b) => 4 / b.duration * [1, 1.5, 1.75][b.dots] * (b.triplet ? 2 / 3 : 1);
const total = (beats) => beats.reduce((a, b) => a + size(b), 0);
const parts = (t) => typeof t === 'string' ? (t.match(/^(\d+)\s*\/\s*(\d+)$/) || []).slice(1).map(Number) : t || [];
const newRest = (duration = 4) => ({ duration, dots: 0, triplet: false, rest: true, palm_mute: false, let_ring: false, tap: false, notes: [] });
const newNote = (string, fret) => ({ string, fret, muted: false, tied: false, hammer_or_pull: false, slide: false, bend: 0, vibrato: false, harmonic: '', slide_in: '', slide_out: '', ghost: false });
function timeAt(n) {        // 그 마디에 적용되는 박자표
  let t = [4, 4];
  for (const r of reads) { if (r.bar > n) break; const p = parts(open && open.n === r.bar ? open.bar.time : r.time); if (p.length === 2) t = p; }
  return t;
}

const LEFT = 26, GAP = 15, TOP = 34, W = 500, H = 165;
const el = (name, at, text) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const k in at) e.setAttribute(k, at[k]);
  if (text != null) e.textContent = text;
  return e;
};

// 판독 결과를 타브로 다시 그린다. 길이가 긴 박일수록 넓게 놓아 원본과 비교하기 쉽게 한다.
function drawBar(beats, cursor) {
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', preserveAspectRatio: 'xMinYMid' });
  const add = (name, at, text) => { const e = el(name, at, text); svg.append(e); return e; };
  const y = (s) => TOP + (s - 1) * GAP, foot = y(6);
  const wide = beats.map((b) => Math.max(.35, Math.sqrt(size(b)))), sum = wide.reduce((a, b) => a + b, 0) || 1;
  const xs = []; let at = LEFT + 8;
  const room = W - LEFT - 26;
  for (const w of wide) { xs.push(at + 8); at += w / sum * room; }
  const step = (i) => (xs[i + 1] ?? W - 8) - xs[i];
  if (cursor) add('rect', { class: 'column', x: xs[cursor.beat] - 12, y: 2, width: 24, height: H - 4 });
  for (let s = 1; s <= 6; s++) { add('line', { class: 'string', x1: LEFT, x2: W - 8, y1: y(s), y2: y(s) }); add('text', { class: 'small', x: 10, y: y(s) + 4 }, s); }
  for (const x of [LEFT, W - 8]) add('line', { x1: x, x2: x, y1: y(1), y2: foot });
  let time = 0; const starts = beats.map((b) => { const t = time; time += size(b); return t; });
  const stem = foot + 34;
  beats.forEach((b, i) => {
    const x = xs[i], next = x + step(i);
    for (const n of b.notes) {
      const label = n.tied ? `(${n.muted ? 'X' : n.fret})` : n.ghost ? `[${n.fret}]` : n.muted ? 'X' : String(n.fret);
      add('rect', { class: 'paper', x: x - label.length * 4 - 1, y: y(n.string) - 7, width: label.length * 8 + 2, height: 14 });
      add('text', { x, y: y(n.string) + 4.5 }, label);
      if (n.hammer_or_pull) add('path', { d: `M${x + 6} ${y(n.string) - 7} Q${(x + next) / 2} ${y(n.string) - 15} ${next - 6} ${y(n.string) - 7}` });
      if (n.slide) add('line', { x1: x + label.length * 4 + 3, x2: next - 8, y1: y(n.string) + 4, y2: y(n.string) - 4 });
      if (n.bend) add('text', { class: 'small', x: x + 15, y: y(n.string) - 5 }, `↑${n.bend === 1 ? '1' : n.bend}`);
      const w = label.length * 4 + 3, yy = y(n.string), stroke = (x1, x2, up) => add('line', { x1, x2, y1: yy + (up ? 5 : -5), y2: yy + (up ? -5 : 5) });
      if (n.slide_in) stroke(x - w - 8, x - w, n.slide_in === 'i');
      if (n.slide_out) stroke(x + w, x + w + 8, n.slide_out === 'u');
      if (n.harmonic) add('text', { class: 'small', x, y: y(n.string) - 9 }, HARMONICS[n.harmonic].slice(-4));
      if (n.vibrato) add('text', { class: 'small', x: x + 16, y: y(n.string) + 3 }, '~~');
    }
    const top = [b.slash && '/', b.palm_mute && 'PM', b.let_ring && '울림', b.tap && 'T'].filter(Boolean).join(' ');
    if (top) add('text', { class: 'small', x, y: 14 }, top);
    if (b.rest) { add('rect', { class: 'paper', x: x - 13, y: y(3) - 1, width: 26, height: 16 }); add('text', { x, y: y(3) + 12 }, `쉼${b.duration}`); }
    else if (b.duration >= 2) add('line', { x1: x, x2: x, y1: b.duration === 2 ? stem - 12 : foot + 8, y2: stem });
    for (let d = 0; d < b.dots; d++) add('circle', { cx: x + 5 + d * 5, cy: stem - 4, r: 1.7 });
    // 같은 4분음 안에 있는 음끼리 꼬리를 잇는다
    const tails = b.rest ? 0 : Math.max(0, Math.log2(b.duration) - 2);
    const joined = (j) => beats[j] && !beats[j].rest && beats[j].duration >= 8 && Math.floor(starts[j] + 1e-6) === Math.floor(starts[i] + 1e-6);
    for (let k = 0; k < tails; k++) {
      const yy = stem - k * 5, has = (j) => joined(j) && Math.log2(beats[j].duration) - 2 > k;
      if (has(i + 1)) add('line', { x1: x, x2: next, y1: yy, y2: yy, 'stroke-width': 3 });
      else if (!has(i - 1)) add('line', { x1: x, x2: x + (joined(i - 1) && !joined(i + 1) ? -8 : 8), y1: yy, y2: yy, 'stroke-width': 3 });
    }
    if (b.triplet) add('text', { class: 'small', x, y: stem + 13 }, '3');
    add('rect', { x: x - 12, y: 0, width: Math.max(16, step(i)), height: H, fill: 'transparent', 'data-beat': i });
  });
  if (cursor) add('rect', { class: 'cursor', x: xs[cursor.beat] - 11, y: y(cursor.string) - 8, width: 22, height: 16, rx: 3 });
  return svg;
}

const say = (issue) => issue.includes('줄 배치') ? '원본에서 찾은 숫자의 위치와 판독이 조금 다릅니다.' : issue.replace(/\.?$/, '.');
const need = (r) => !r.checked;
function drawRow(li, r) {
  const on = open && open.n === r.bar, bar = on ? open.bar : r, beats = bar.beats || [newRest(1)];
  const [a, b] = timeAt(r.bar), want = a * 4 / b, have = total(beats);
  li.className = [on && 'open', need(r) && 'bad'].filter(Boolean).join(' ');
  const state = [bar.time && `박자표 ${parts(bar.time).join('/')}`, bar.tempo && `템포 ${bar.tempo}`, Math.abs(want - have) > .01 && `길이 합 ${+have.toFixed(2)}박 (${want}박이어야 함)`,
    on && open.dirty ? '저장 안 됨' : r.confirmed ? '확인함' : r.original ? '고침' : need(r) ? '확인 필요' : ''].filter(Boolean).join(' · ');
  const head = li.querySelector('.head small'); head.textContent = state; head.classList.toggle('bad', need(r) || Math.abs(want - have) > .01);
  const svg = drawBar(beats, on ? open : null);
  svg.setAttribute('aria-label', `${r.bar + 1}번째 마디 판독 결과`);
  li.querySelector('svg').replaceWith(svg);
  li.querySelector('.issues').textContent = need(r) ? [...new Set([!r.beats && '읽지 못해 빈 마디로 두었습니다.', ...(r.issues || []).map(say)].filter(Boolean))].join(' ') : '';
}
const row = (n) => $('bars').querySelector(`[data-bar="${n}"]`);
const read = (n) => reads.find((r) => r.bar === n);
const redraw = (n) => { const li = row(n); if (li) drawRow(li, read(n)); };

function showList() {
  const list = reads.filter((r) => (!$('only').checked || need(r)) && (!$('edited-only').checked || r.original));
  $('bars').replaceChildren(...list.map((r) => {
    const li = document.createElement('li'); li.dataset.bar = r.bar;
    const head = document.createElement('div'); head.className = 'head';
    const name = document.createElement('b'); name.textContent = `${r.bar + 1}번째 마디`; head.append(name, document.createElement('small'));
    const img = new Image(); img.loading = 'lazy'; img.alt = `${r.bar + 1}번째 마디 원본`; if (STORE) STORE.picture(img, r.bar); else img.src = `${API}/api/songs/${SID}/bar/${r.bar}?v=${encodeURIComponent(song.extracted || '')}`;
    const p = document.createElement('p'); p.className = 'issues';
    // 원본이 작은 악보도 읽을 수 있게 키운다(최대 1.6배)
    // 한 곡의 마디 그림은 높이가 모두 같다. 높이를 미리 잡아 두어, 그림이 늦게 떠도 고치던 자리가 밀리지 않게 한다
    img.onload = () => {
      const h = `${Math.round(Math.min(230, img.naturalHeight * 1.6))}px`;
      if ($('bars').style.getPropertyValue('--h') !== h) { $('bars').style.setProperty('--h', h); if (open) keepInView(); }
    };
    li.append(head, img, el('svg', {}), p); drawRow(li, r); return li;
  }));
  $('none').hidden = list.length > 0; $('none').textContent = $('only').checked ? '확인이 필요한 마디가 없습니다.' : '고친 마디가 없습니다.';
  count();
}
function count() {
  const left = reads.filter(need).length;
  $('meta').textContent = [`${reads.length}마디`, left ? `확인 필요 ${left}마디` : '모두 확인됨', `고친 마디 ${reads.filter((r) => r.original).length}개`].join(' · ');
}

function start(n, beat = 0, string = 0) {
  const r = read(n); if (!r) return;
  const bar = copy({ beats: r.beats || [newRest(1)], time: r.time || null, tempo: r.tempo || null });
  open = { n, bar, beat: Math.min(beat, bar.beats.length - 1), string: string || (bar.beats[beat]?.notes[0]?.string ?? 1), undo: [], dirty: false, typed: '' };
  $('tools').hidden = false; $('time').value = parts(bar.time).join('/'); $('tempo').value = bar.tempo || ''; $('reset').disabled = !r.original;
  show(); keepInView();
  for (const wait of [150, 600]) setTimeout(() => { if (open && open.n === n) keepInView(); }, wait);
}
// 고치는 마디가 아래 도구 막대에 가리지 않게 한다
function keepInView() {
  const box = row(open.n).getBoundingClientRect(), bottom = innerHeight - $('tools').offsetHeight - 10;
  if (box.top < 10 || box.bottom > bottom) scrollBy({ top: box.height > bottom - 10 ? box.bottom - bottom : box.top < 10 ? box.top - 10 : box.bottom - bottom });
}
function show() {
  redraw(open.n);
  const b = open.bar.beats[open.beat], n = b.notes.find((x) => x.string === open.string);
  for (const e of $('lengths').children) e.setAttribute('aria-pressed', b.duration === +e.dataset.length);
  for (const e of $('marks').children) {
    const k = e.dataset.mark, own = k === 'dot' || OF_BEAT.includes(k);
    e.disabled = own ? false : !n; e.setAttribute('aria-pressed', !!(k === 'dot' ? b.dots : own ? b[k] : n && n[k]));
    if (k === 'harmonic') e.textContent = HARMONICS[(n && n.harmonic) || ''];
    if (NAMES[k]) e.textContent = NAMES[k][(n && n[k]) || ''];
    if (k === 'bend') e.textContent = n && n.bend ? `벤드 ${n.bend}` : '벤드';
  }
  if (document.activeElement !== $('fret')) $('fret').value = n && !n.muted ? n.fret : '';
}
function change(job) {
  open.undo.push(copy({ bar: open.bar, beat: open.beat })); if (open.undo.length > 100) open.undo.shift();
  job(open.bar.beats[open.beat], open.bar); open.dirty = true; show();
}
function close() { const n = open.n; open = null; $('tools').hidden = true; redraw(n); }

async function save(confirmed) {
  if (!open) return;
  const { n, bar } = open, r = read(n), t = $('time').value.trim(), time = t ? parts(t) : null;
  if (t && time.length !== 2) throw new Error('박자표는 3/4처럼 적어 주세요.');
  const body = { beats: bar.beats.map((b) => ({ ...newRest(), ...b })), time, tempo: +$('tempo').value || null, confirmed: confirmed || (!!r.confirmed && !open.dirty) };
  $('saved').textContent = '저장하는 중';
  try { await call(`/api/songs/${SID}/read/${n}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch (e) { $('saved').textContent = ''; throw e; }
  open.dirty = false; await refresh(); $('saved').textContent = `${n + 1}번째 마디 저장됨`;
}
async function refresh() {      // 박자표를 고치면 뒤 마디의 검사 결과도 달라지므로 모두 다시 받는다
  reads = await call(`/api/songs/${SID}/read`);
  for (const li of $('bars').children) drawRow(li, read(+li.dataset.bar));
  count();
}
const after = (n) => { const all = [...$('bars').children].map((li) => +li.dataset.bar); return all[all.indexOf(n) + 1]; };
function go(n, beat) { if (n == null) return close(); if (open) { const old = open.n; open = null; redraw(old); } start(n, beat); }

let working = Promise.resolve();
const run = (job) => (working = working.then(async () => { $('error').textContent = ''; try { await job(); } catch (e) { $('error').textContent = e.message; $('error').scrollIntoView({ block: 'nearest' }); } }));
const saveNext = (confirmed) => run(async () => { const n = open.n; if (open.dirty || confirmed) await save(confirmed); go(after(n)); });

const flip = (k) => {
  const b = open.bar.beats[open.beat], n = b.notes.find((x) => x.string === open.string);
  if (k === 'dot') return change((x) => { x.dots = (x.dots + 1) % 3; });
  if (OF_BEAT.includes(k)) return change((x) => { x[k] = !x[k]; });
  if (k === 'muted') return change((x) => { const m = x.notes.find((y) => y.string === open.string); if (m) { m.muted = !m.muted; if (m.muted) m.fret = 0; } else { x.rest = false; x.notes.push({ ...newNote(open.string, 0), muted: true }); } });
  if (n) change((x) => { const m = x.notes.find((y) => y.string === open.string); const all = CYCLE[k]; m[k] = all ? all[(Math.max(0, all.indexOf(m[k])) + 1) % all.length] : !m[k]; });
};
const fret = (v) => change((b) => { b.rest = b.slash = false; const n = b.notes.find((x) => x.string === open.string); if (n) { n.fret = v; n.muted = false; } else b.notes.push(newNote(open.string, v)); });
const DO = {
  erase: () => change((b) => { b.notes = b.notes.filter((n) => n.string !== open.string); b.rest = !b.notes.length; }),
  rest: () => change((b) => { b.notes = []; b.rest = true; b.palm_mute = b.let_ring = b.tap = false; }),
  insert: () => change((b, bar) => { bar.beats.splice(open.beat + 1, 0, { ...newRest(b.duration), dots: b.dots, triplet: b.triplet }); open.beat += 1; }),
  remove: () => change((b, bar) => { if (bar.beats.length === 1) bar.beats[0] = newRest(1); else bar.beats.splice(open.beat, 1); open.beat = Math.min(open.beat, bar.beats.length - 1); }),
  undo: () => { const u = open.undo.pop(); if (!u) return; open.bar.beats = u.bar.beats; open.beat = u.beat; open.dirty = open.undo.length > 0 || typedFields(); show(); },
  cancel: close,
  save: () => run(() => save(false)),
  confirm: () => saveNext(true),
  reset: () => run(async () => { const n = open.n; await call(`/api/songs/${SID}/read/${n}/reset`, { method: 'POST' }); await refresh(); start(n); $('saved').textContent = `${n + 1}번째 마디를 AI가 읽은 대로 되돌렸습니다`; }),
};
const typedFields = () => { const r = read(open.n); return $('time').value.trim() !== parts(r.time).join('/') || (+$('tempo').value || null) !== (r.tempo || null); };

$('lengths').append(...LENGTHS.map((d) => { const b = document.createElement('button'); b.dataset.length = d; b.textContent = d === 1 ? '온음' : `${d}분`; b.onclick = () => change((x) => { x.duration = d; }); return b; }));
$('marks').append(...MARKS.map(([k, label]) => { const b = document.createElement('button'); b.dataset.mark = k; b.textContent = label; b.onclick = () => flip(k); return b; }));
$('tools').addEventListener('click', (e) => { const k = e.target.dataset.do; if (k && open) DO[k](); });
$('fret').addEventListener('change', () => { const v = $('fret').value; if (open && v !== '' && +v >= 0 && +v <= 30) fret(+v); });
for (const id of ['time', 'tempo']) $(id).addEventListener('input', () => { open.dirty = true; const p = parts($('time').value.trim()); open.bar.time = p.length === 2 ? p : null; open.bar.tempo = +$('tempo').value || null; redraw(open.n); });
$('bars').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li) return;
  const n = +li.dataset.bar, svg = e.target.closest('svg'), beat = +(e.target.dataset.beat || 0);
  let string = 0;
  if (svg) { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); string = Math.min(6, Math.max(1, Math.round((p.y - TOP) / GAP) + 1)); }
  if (open && open.n === n) { if (svg) { open.beat = beat; open.string = string; open.typed = ''; show(); } return; }
  run(async () => { if (open && open.dirty) await save(false); if (open) close(); start(n, beat, string); });
});
addEventListener('keydown', (e) => {
  if (!open || e.target.closest('input,summary')) { if (open && e.key === 'Escape') e.target.blur(); return; }
  if (e.ctrlKey || e.metaKey) { if (e.key.toLowerCase() === 'z') { e.preventDefault(); DO.undo(); } return; }
  if (e.altKey || (e.target.closest('button,a') && (e.key === 'Enter' || e.key === ' ') && e.target.closest('#tools,a'))) return;
  const k = e.key.toLowerCase(), beats = open.bar.beats, b = beats[open.beat];
  const digit = /^[0-9]$/.test(k) && !e.shiftKey;
  if (!digit) open.typed = '';
  const MARK = { '.': 'dot', t: e.shiftKey ? 'triplet' : 'tied', h: 'hammer_or_pull', s: 'slide', b: 'bend', v: 'vibrato', n: 'harmonic', x: 'muted', p: 'palm_mute', l: 'let_ring', k: 'tap' };
  if (digit) {
    const two = open.typed && Date.now() - open.at < 900 && +(open.typed + k) <= 30 ? open.typed + k : k;
    open.typed = two.length === 2 ? '' : two; open.at = Date.now(); fret(+two);
  } else if (MARK[k]) flip(MARK[k]);
  else if (k === 'arrowleft') { if (open.beat) { open.beat -= 1; show(); } }
  else if (k === 'arrowright') { if (open.beat < beats.length - 1) { open.beat += 1; show(); } }
  else if (k === 'arrowup') { open.string = Math.max(1, open.string - 1); show(); }
  else if (k === 'arrowdown') { open.string = Math.min(6, open.string + 1); show(); }
  else if (k === '-' && b.duration > 1) change((x) => { x.duration /= 2; });
  else if ((k === '+' || k === '=') && b.duration < 32) change((x) => { x.duration *= 2; });
  else if (k === 'delete' || k === 'backspace') (e.shiftKey ? DO.remove : DO.erase)();
  else if (k === 'insert') DO.insert();
  else if (k === 'r') DO.rest();
  else if (k === 'enter') saveNext(false);
  else if (k === 'escape') close();
  else return;
  e.preventDefault();
});
for (const id of ['only', 'edited-only']) $(id).addEventListener('change', () => run(async () => { if (open && open.dirty) await save(false); if (open) close(); showList(); }));
$('jump').addEventListener('submit', (e) => { e.preventDefault(); run(async () => {
  const n = +$('to').value - 1; if (!read(n)) throw new Error('없는 마디 번호입니다.');
  if (open && open.dirty) await save(false);
  if (!row(n)) { $('only').checked = $('edited-only').checked = false; if (open) close(); showList(); }
  go(n);
}); });
addEventListener('beforeunload', (e) => { if (open && open.dirty) e.preventDefault(); });

run(async () => {
  song = await call(`/api/songs/${SID}`); reads = await call(`/api/songs/${SID}/read`);
  $('title').textContent = song.title; $('back').href = `./#${SID}`; document.title = `고치기: ${song.title}`;
  $('only').checked = reads.some(need) && new URLSearchParams(location.search).has('check');
  $('to').max = reads.length; showList();
});

const $ = (id) => document.getElementById(id);
let printing = false;
let songs = null, stops = [], open = null, urls = [];
const PIECES = ['list', 'song', 'login'];
const show = (id) => PIECES.forEach((x) => { $(x).hidden = x !== id; });
const notice = (text) => { $('notice').textContent = text; };
const info = (s) => [s.artist, s.folder, s.tuning, s.gp && 'GP', `${s.bars}마디`, s.source === 'web' && '웹에서 추출', s.extracted.slice(0, 10)].filter(Boolean).join(' · ');
const li = (...nodes) => { const x = document.createElement('li'); x.append(...nodes); return x; };
const el = (tag, text) => { const x = document.createElement(tag); x.textContent = text; return x; };

const byTitle = (a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true }), last = (x) => x || '힣';
const ORDER = { new: (a, b) => b.created.localeCompare(a.created), title: byTitle, artist: (a, b) => last(a.artist).localeCompare(last(b.artist), 'ko') || byTitle(a, b),
  tuning: (a, b) => last(a.tuning).localeCompare(last(b.tuning), 'ko') || byTitle(a, b) };
const names = (key) => [...new Set(songs.map((s) => s[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));

// 고르는 칸: 값 앞에 /를 붙여 '전체'(빈 값), '없음'(-)과 구별한다
const PICKS = { 'by-artist': ['artist', '아티스트 없음'], 'by-tuning': ['tuning', '튜닝 없음'], 'by-folder': ['folder', '폴더 없음'] };
function drawList() {
  for (const [id, [key, none]] of Object.entries(PICKS)) {
    const keep = $(id).value, all = names(key);
    $(id).replaceChildren(new Option('전체', ''), ...all.map((x) => new Option(x, '/' + x)), ...(songs.some((s) => !s[key]) ? [new Option(none, '-')] : []));
    $(id).value = [...$(id).options].some((o) => o.value === keep) ? keep : '';
    $(id).parentElement.hidden = !all.length && key !== 'artist';       // 폴더처럼 아직 아무 곡에도 없는 정보로는 거를 수 없다
  }
  const words = $('find').value.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (s) => words.every((w) => [s.title, s.artist, s.channel, s.folder, s.tuning].join(' ').toLowerCase().includes(w))
    && Object.entries(PICKS).every(([id, [key]]) => { const v = $(id).value; return !v || (v === '-' ? !s[key] : v === '/' + s[key]); })
    && (!$('by-state').value || ($('by-state').value === 'gp') === !!s.gp);
  const found = songs.filter(fits).sort(ORDER[$('sort').value]), filtered = words.length || $('by-state').value || Object.keys(PICKS).some((id) => $(id).value);
  $('filters').hidden = !songs.length; $('empty').hidden = songs.length > 0; $('none').hidden = !songs.length || found.length > 0;
  $('clear').hidden = !filtered; $('count').textContent = !songs.length ? '' : filtered ? `${songs.length}곡 중 ${found.length}곡` : `${songs.length}곡`;
  $('songs').replaceChildren(...found.map((s) => {
    const a = el('a', s.title), fix = el('button', '수정'), bin = el('button', '삭제'); a.href = '#' + s.id; a.append(el('small', info(s)));
    fix.setAttribute('aria-label', `${s.title} 정보 수정`); bin.setAttribute('aria-label', `${s.title} 삭제`); bin.className = 'bad';
    fix.addEventListener('click', () => askDetails(s)); bin.addEventListener('click', () => askRemove(s)); return li(a, fix, bin);
  }));
}

// 곡 정보 수정과 삭제. PC 악보는 웹에 먼저 반영하고, PC 프로그램이 켜졌을 때 PC 보관함에도 반영한다
let target_ = null;
function askDetails(s) {
  target_ = s; $('new-title').value = s.title; $('new-artist').value = s.artist || ''; $('new-folder').value = s.folder || ''; $('details-error').textContent = '';
  $('artists').replaceChildren(...names('artist').map((x) => new Option(x))); $('folders').replaceChildren(...names('folder').map((x) => new Option(x))); $('details').showModal();
}
function askRemove(s) {
  target_ = s; $('confirm-error').textContent = '';
  $('confirm-text').textContent = `"${s.title}" 악보를 지울까요? ` + (isWeb(s) ? '웹에서 만든 악보라 되돌릴 수 없습니다.' : '웹에서는 바로 사라지고, PC에서는 PC 프로그램이 켜졌을 때 영상, GP와 함께 윈도우 휴지통으로 갑니다.');
  $('confirm').showModal();
}
const tidy = (x) => x.trim().replace(/\s+/g, ' ');

const STATE = { waiting: 'PC를 기다리는 중', working: 'PC에서 처리하는 중' };
const stateOf = (r) => STATE[r.state] || `하지 못함: ${r.message || ''}`;
let asked = [];
function drawAsked(docs) {
  asked = docs; $('asked-title').hidden = !docs.length;
  $('asked').replaceChildren(...docs.map((d) => {
    const r = d.data(), text = document.createElement('div'), x = el('button', '부탁 취소');
    text.append(r.kind === 'delete' ? `PC에서 삭제: ${r.title || r.song}` : r.kind === 'read' ? `AI 판독: ${((songs || []).find((s) => s.id === r.song) || {}).title || r.song}` : String(r.url)); text.append(el('small', stateOf(r)));
    x.addEventListener('click', () => d.ref.delete()); return li(text, x);
  }));
  drawRead();
}

// PC에 AI 판독을 부탁하는 칸. 아직 GP가 없는 악보에만 보인다
const TUNINGS = ['E 표준', 'D# 표준', 'D 표준', 'C# 표준', 'C 표준', 'B 표준', '드롭 D', '드롭 C#', '드롭 C', '드롭 B', '드롭 A#', '드롭 A'];
let job = null;        // 이 기기에서 읽고 있는 악보: {id, title, message, progress}
const isWeb = (s) => s.source === 'web';
function drawRead() {
  $('read').hidden = !open || (!!open.gp && !isWeb(open));
  if ($('read').hidden) return;
  const r = asked.map((d) => d.data()).find((x) => x.kind === 'read' && x.song === open.id), going = r && STATE[r.state], mine = job && job.id === open.id;
  const again = !!open.gp, left = !again && localStorage.getItem(partial(open));
  if (again !== ($('read').parentNode === $('manage'))) { if (again) $('manage').append($('read')); else $('player').before($('read')); }     // 한 번 읽은 뒤에는 자주 쓰지 않으므로 아래 접힌 곳에 둔다
  $('read-title').textContent = again ? '튜닝·템포 바꾸기' : 'AI로 읽기';
  $('read-why').textContent = again ? '읽은 내용은 그대로 두고 GP 파일의 튜닝과 템포만 바꿉니다. AI는 쓰지 않습니다.' : 'AI가 악보를 읽으면 깔끔한 악보, 재생, GP 파일을 쓸 수 있습니다.';
  $('here').textContent = again ? '바꾸기' : left ? '이어서 읽기' : '이 기기에서 읽기';
  $('ai-line').hidden = again; $('here').hidden = !open.extra || !Engine.canExtract; $('here').disabled = !!job;
  $('read-go').hidden = isWeb(open); $('read-go').disabled = !!going || !!job;
  $('read-state').textContent = mine ? job.message : job ? `${job.title}을(를) 읽는 중입니다. 끝난 뒤에 할 수 있습니다.` : r ? stateOf(r) : failed && failed.id === open.id ? failed.message : '';
  $('read-bar').hidden = $('read-stop').hidden = !mine; if (mine) $('read-bar').value = job.progress || 0;
  if (again && document.activeElement !== $('tempo') && !$('tuning').value) { $('tuning').value = open.tuning; $('tempo').value = open.tempo; }
  $('tuning-note').hidden = !open.tuning_note; $('tuning-note').textContent = `영상 설명에 적힌 튜닝: ${open.tuning_note || ''}`;
}

// 줄 간격이 정한 픽셀이 되도록 모든 마디를 같은 배율로 놓는다
function resize() {
  if (!open) return;
  const chosen = localStorage.getItem('tab-size');
  if (!printing && !chosen) {       // 고른 적이 없으면 좁은 화면에서도 두 마디는 한 줄에 들어가게 한다
    const usual = [...open.widths].sort((a, b) => a - b)[Math.floor(open.widths.length * .85)] / open.spacing;
    $('size').value = Math.min(14, Math.floor(($('score').clientWidth - 24) / usual) / 2);
  } else if (!printing) $('size').value = chosen;
  const k = Number($('size').value) / open.spacing;
  [...$('score').children].forEach((img, n) => { img.style.width = `${open.widths[n] * k}px`; });
}
async function openSong(s) {
  if (open && open.id === s.id && open.version === s.version) { Object.assign(open, s); fill(open); return; }
  close(); open = s; fill(s); $('score').replaceChildren(); $('gp').disabled = $('clean').disabled = true; notice('악보를 불러오는 중');
  try {
    const bytes = await Cloud.body(s.id, s);
    if (open !== s) return;
    let at = 0;
    const images = s.sizes.map((size, n) => {
      const img = new Image(s.widths[n], s.height), url = URL.createObjectURL(new Blob([bytes.subarray(at, at += size)], { type: 'image/webp' }));
      urls.push(url); img.src = url; img.alt = ''; return img;
    });
    $('score').setAttribute('role', 'img'); $('score').setAttribute('aria-label', `${s.title} 악보, ${s.bars}마디`);
    $('score').replaceChildren(...images); resize(); notice(''); open.bytes = bytes;
    if (s.gp) { open.file = new Blob([bytes.subarray(at, at + s.gp)], { type: 'application/octet-stream' }); $('gp').disabled = $('clean').disabled = false; }
  } catch (e) {
    if (open !== s) return;
    open = null; notice('');
    $('song-error').textContent = e.code === 'missing' || e.code === 'unavailable'
      ? '이 악보를 아직 받지 못했습니다. 인터넷에 연결한 뒤 다시 열어 주세요.' : Cloud.explain(e);
  }
}
function fill(s) {
  drawRead(); $('clean').hidden = !s.gp;
  $('title').textContent = s.title; document.title = s.title;
  $('meta').textContent = [s.channel, info(s), s.tempo && `템포 ${s.tempo}`].filter(Boolean).join(' · ');
  $('gp').hidden = !s.gp; $('video').hidden = !/^https:\/\/youtu\.be\/[\w-]{11}$/.test(s.url); $('video').href = $('video').hidden ? '#' : s.url;
  $('song-error').textContent = '';
  $('edit').hidden = !s.gp || !s.extra || !Engine.canExtract; $('edit').textContent = isWeb(s) ? '악보 고치기' : '사본을 만들어 악보 고치기';
  $('check').hidden = !(isWeb(s) && s.gp && s.check); $('check').textContent = `AI가 읽은 결과 가운데 ${s.check}마디는 원본과 비교해 확인해 주세요. "악보 고치기"에서 볼 수 있습니다.`;
  $('manage').hidden = !isWeb(s) || !s.gp;
}
function close() { endClean(); $('read').reset(); urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; open = null; $('score').replaceChildren(); document.title = '내 타브 악보'; }

// 깔끔한 악보: GP 내용을 새로 그리고 재생한다. 프로그램이 커서(약 3MB) 처음 누를 때만 받는다
let api = null, loading = null;
function endClean() {
  if (api) { api.destroy(); api = null; }
  $('sheet').replaceChildren(); $('sheet').hidden = $('player').hidden = true; $('score').hidden = $('size-box').hidden = false;
  $('play').disabled = $('rewind').disabled = true; $('play').textContent = '재생'; $('speed').value = '1'; $('clean').textContent = '깔끔한 악보·재생';
}
const needPlayer = () => loading || (loading = new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'player/alphaTab.min.js'; s.onload = ok;
  s.onerror = () => { loading = null; s.remove(); no(new Error()); }; document.head.append(s);
}));
async function startClean() {
  const s = open; $('clean').disabled = true; $('player-state').textContent = '악보를 그리는 중'; $('player').hidden = false; $('song-error').textContent = '';
  try {
    await needPlayer(); const bytes = await s.file.arrayBuffer();
    if (open !== s) return;
    $('sheet').hidden = false; $('score').hidden = $('size-box').hidden = true; $('clean').textContent = '원본 그림 보기';
    const base = new URL('player/', location.href.split('#')[0]).href, small = innerWidth < 700;
    api = new alphaTab.AlphaTabApi($('sheet'), {
      core: { fontDirectory: base + 'font/', scriptFile: base + 'alphaTab.min.js' },
      display: { staveProfile: alphaTab.StaveProfile.Tab, scale: small ? .75 : .95 }, notation: { rhythmMode: alphaTab.TabRhythmMode.ShowWithBars, elements: new Map(small ? [[alphaTab.NotationElement.ScoreTitle, false]] : []) },      // 좁은 화면에서는 제목이 잘린다. 페이지 위에 이미 있다
      player: { enablePlayer: true, soundFont: base + 'sonivox.sf3', scrollElement: document.documentElement, scrollOffsetY: -80 },
    });
    api.error.on(() => { $('player-state').textContent = '악보를 그리지 못했습니다.'; });
    api.renderFinished.on(() => { $('player-state').textContent = $('play').disabled ? '소리를 준비하는 중' : ''; });
    api.playerReady.on(() => { $('play').disabled = $('rewind').disabled = false; $('player-state').textContent = ''; });
    api.playerStateChanged.on((e) => { $('play').textContent = e.state === 1 ? '멈춤' : '재생'; });
    api.load(bytes);
  } catch { if (open === s) { endClean(); $('song-error').textContent = '재생 프로그램을 받지 못했습니다. 인터넷 연결을 확인해 주세요.'; } }
  finally { if (open === s) $('clean').disabled = false; }
}

function route() {
  if (!songs) return;
  const s = songs.find((x) => x.id === location.hash.slice(1));
  if (s) { show('song'); openSong(s); } else { close(); notice(''); show('list'); drawList(); }
}

function signedOut() {
  if (job) Engine.call('stop').catch(() => {});
  songs = null; close(); stops.forEach((f) => f()); stops = [];
  $('out').hidden = $('ai-open').hidden = true; document.querySelectorAll('dialog[open]').forEach((d) => d.close()); notice(''); $('songs').replaceChildren(); $('asked').replaceChildren(); show('login');
}

if (!Cloud) notice('인터넷에 연결한 뒤 새로 고침해 주세요.');
else {
  Cloud.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});      // 화면을 켜 둔 채 인터넷이 끊겨도, 한 번 연 악보는 다시 열린다
  Cloud.auth.onAuthStateChanged((u) => {
    signedOut();
    if (!u) return;
    show(''); $('out').hidden = $('ai-open').hidden = false; notice('불러오는 중');
    const fail = (e) => { notice(Cloud.explain(e)); };
    stops = [Cloud.songs().onSnapshot((q) => { songs = q.docs.map((d) => ({ ...d.data(), id: d.id })); route(); }, fail),
      Cloud.requests().onSnapshot((q) => drawAsked(q.docs), fail)];
  });
}
$('in').addEventListener('click', async () => {
  $('login-error').textContent = '';
  try { await Cloud.signIn(); } catch (e) { $('login-error').textContent = Cloud.explain(e); }
});
$('out').addEventListener('click', async () => {
  // 함께 쓰는 기기에 악보가 남지 않도록 저장해 둔 내용도 지운다
  Engine.settings.clear(); Object.keys(localStorage).filter((k) => /^(read|edit)-/.test(k)).forEach((k) => localStorage.removeItem(k));
  await Cloud.signOut(); await Cloud.db.terminate(); await Cloud.db.clearPersistence().catch(() => {}); location.hash = ''; location.reload();
});
['find', 'sort', 'by-state', ...Object.keys(PICKS)].forEach((id) => $(id).addEventListener('input', drawList));
$('clear').addEventListener('click', () => { ['find', 'by-state', ...Object.keys(PICKS)].forEach((id) => { $(id).value = ''; }); drawList(); });
$('size').addEventListener('input', () => { localStorage.setItem('tab-size', $('size').value); resize(); });
$('print').addEventListener('click', () => (api ? api.print() : print()));
$('clean').addEventListener('click', () => (api ? endClean() || resize() : startClean()));
$('play').addEventListener('click', () => api && api.playPause());
$('rewind').addEventListener('click', () => api && api.stop());
$('speed').addEventListener('change', () => { if (api) api.playbackSpeed = Number($('speed').value); });
$('tuning').append(...TUNINGS.map((t) => new Option(t, t)));
$('read-go').addEventListener('click', async () => {
  if (!$('read').reportValidity()) return;
  $('read-go').disabled = true;
  try {
    // 실패한 예전 부탁은 새 부탁으로 바꾼다
    await Promise.all(asked.filter((d) => d.data().kind === 'read' && d.data().song === open.id).map((d) => d.ref.delete()));
    await Cloud.requests().add({ kind: 'read', song: open.id, tuning: $('tuning').value, tempo: Number($('tempo').value), state: 'waiting', at: Cloud.now() });
  } catch (err) { $('read-go').disabled = false; $('read-state').textContent = Cloud.explain(err); }
});
// 이 기기에서 읽기: 웹 보관함에 있는 그림을 Gemini에 보내 읽고, GP까지 만들어 다시 저장한다
const partial = (s) => `read-${s.id}-${s.version}`;
let failed = null;
const webId = () => `web-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// PC에서 만든 악보는 PC가 다시 올리면 덮이므로, 웹에서 바꾼 것은 따로 저장한다
const target = (s) => isWeb(s) ? { id: s.id, extra: {} } : { id: webId(), extra: { source: 'web', title: `${s.title} (웹)`.slice(0, 200) } };
const plain = ({ id, bytes, file, web, ...meta }) => meta;
$('read').addEventListener('submit', async (e) => {
  e.preventDefault(); const s = open; if (!s || job || !s.bytes) return;
  const tuning = $('tuning').value, tempo = Number($('tempo').value), again = !!s.gp;
  if (!again && !Engine.settings.key) { openAi('이 기기에서 읽으려면 먼저 API 키를 등록해 주세요.'); return; }
  job = { id: s.id, title: s.title, message: '준비하는 중', progress: 0 }; failed = null; drawRead();
  const step = (d) => { if (d.message) job.message = d.message; if (d.note) job.message = d.note; if (d.progress != null) job.progress = d.progress; drawRead(); };
  try {
    const got = again ? await Engine.during(step, () => Engine.retune(plain(s), s.bytes, tuning, tempo))
      : await Engine.during(step, () => Engine.read(plain(s), s.bytes, tuning, tempo, localStorage.getItem(partial(s)), (text) => { try { localStorage.setItem(partial(s), text); } catch { /* 저장 공간이 모자라면 이어하기만 안 된다 */ } }));
    step({ message: '웹 보관함에 저장하는 중' });
    const to = target(s), now = (isWeb(s) && songs.find((x) => x.id === s.id)) || got.meta;        // 읽는 사이에 바꾼 곡 정보를 지킨다
    await Cloud.put(to.id, { ...got.meta, title: now.title, artist: now.artist || '', folder: now.folder, ...to.extra }, got.bytes); localStorage.removeItem(partial(s));
    job = null; $('read').reset(); if (to.id !== s.id && open === s) location.hash = to.id;
  } catch (err) { job = null; failed = { id: s.id, message: err.code ? Cloud.explain(err) : err.message }; }
  drawRead();
});
$('read-stop').addEventListener('click', () => { Engine.call('stop'); job.message = '멈추는 중'; drawRead(); });
addEventListener('beforeunload', (e) => { if (job) e.preventDefault(); });

// Gemini 키는 이 브라우저에만 둔다
function drawKey(list) {
  const has = !!Engine.settings.key, model = Engine.settings.model, good = localStorage.getItem('gemini-ok');
  $('model-row').hidden = $('key-clear').hidden = !has; $('key').value = ''; $('key').placeholder = has ? '등록됨 (바꾸려면 새 키를 넣으세요)' : '';
  $('key-check').textContent = has ? '다시 확인' : '등록하고 확인';
  $('ai-open').textContent = has ? 'AI 설정 ✓' : 'AI 설정';
  $('ai-status').textContent = !has ? '아직 등록된 키가 없습니다.' : good ? `등록됨 · ${model} · ${good}에 응답 확인` : `키는 저장됐지만 ${model} 모델의 응답은 확인하지 못했습니다.`;
  $('ai-now').textContent = has ? `이 기기의 AI: ${model}` : '이 기기에는 AI 키가 아직 등록되지 않았습니다.';
  if (has && (list || !$('model').options.length)) $('model').replaceChildren(...(list || [{ id: model, name: model }]).map((m) => new Option(m.name, m.id)));
  if (has) $('model').value = model;
}
function openAi(text = '') { drawKey(); $('key-state').textContent = text; $('ai').showModal(); if (!Engine.settings.key) $('key').focus(); }
async function checkKey() {
  const key = $('key').value.trim() || Engine.settings.key; if (!key) { $('key-state').textContent = 'API 키를 넣어 주세요.'; return; }
  $('key-check').disabled = $('model').disabled = true; $('key-state').textContent = '키를 확인하는 중';
  try {
    const list = await Engine.models(key), old = Engine.settings.model; if (!list.length) throw new Error('이 키로 쓸 수 있는 모델이 없습니다.');
    const model = list.some((m) => m.id === old) ? old : list[0].id;
    Engine.settings.save(key, model); localStorage.removeItem('gemini-ok'); drawKey(list);
    $('key-state').textContent = `${model}에 물어보는 중`; await Engine.test(key, model);
    localStorage.setItem('gemini-ok', new Date().toLocaleString('ko', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })); drawKey();
    $('key-state').textContent = '키가 등록됐고, AI가 답하는 것까지 확인했습니다.';
  } catch (e) { $('key-state').textContent = e.message; }
  $('key-check').disabled = $('model').disabled = false;
}
$('ai-form').addEventListener('submit', (e) => { e.preventDefault(); checkKey(); });
$('model').addEventListener('change', () => { Engine.settings.save(Engine.settings.key, $('model').value); checkKey(); });
$('key-clear').addEventListener('click', () => { Engine.settings.clear(); drawKey(); $('key-state').textContent = '이 브라우저에서 키를 지웠습니다.'; });
$('ai-open').addEventListener('click', () => openAi()); $('ai-here').addEventListener('click', () => openAi()); $('ai-close').addEventListener('click', () => $('ai').close());
drawKey();

$('edit').addEventListener('click', async () => {
  const s = open; if (isWeb(s)) { location.href = `edit.html?id=${s.id}`; return; }
  $('edit').disabled = true;
  try { const to = target(s); await Cloud.put(to.id, { ...plain(s), ...to.extra }, s.bytes); location.href = `edit.html?id=${to.id}`; }
  catch (e) { $('song-error').textContent = Cloud.explain(e); }
  $('edit').disabled = false;
});
$('info').addEventListener('click', () => askDetails(open)); $('remove').addEventListener('click', () => askRemove(open));
$('details-close').addEventListener('click', () => $('details').close()); $('confirm-no').addEventListener('click', () => $('confirm').close());
$('details-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const s = target_, next = { title: tidy($('new-title').value), artist: tidy($('new-artist').value), folder: tidy($('new-folder').value) };
  if (!next.title) { $('details-error').textContent = '곡 이름을 적어 주세요.'; return; }
  e.submitter.disabled = true;
  try { await Cloud.songs().doc(s.id).update(isWeb(s) ? next : { ...next, web: { ...next, at: Date.now() } }); $('details').close(); } catch (err) { $('details-error').textContent = Cloud.explain(err); }
  e.submitter.disabled = false;
});
$('confirm-yes').addEventListener('click', async () => {
  const s = target_; if (job && job.id === s.id) { $('confirm-error').textContent = 'AI가 읽는 중입니다. 멈춘 뒤에 지워 주세요.'; return; }
  $('confirm-yes').disabled = true;
  try {
    // PC가 다시 올리지 않도록 부탁을 먼저 남기고 지운다
    if (!isWeb(s)) await Cloud.requests().add({ kind: 'delete', song: s.id, title: s.title, state: 'waiting', at: Cloud.now() });
    await Cloud.remove(s.id); localStorage.removeItem(partial(s)); $('confirm').close(); if (location.hash) location.hash = '';
  } catch (e) { $('confirm-error').textContent = Cloud.explain(e); }
  $('confirm-yes').disabled = false;
});
addEventListener('beforeprint', () => { printing = true; $('size').value = 9; resize(); });
addEventListener('afterprint', () => { printing = false; resize(); });
addEventListener('resize', () => { if (!printing) resize(); });
$('gp').addEventListener('click', () => {
  const a = document.createElement('a'), url = URL.createObjectURL(open.file);
  a.href = url; a.download = `${open.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80)}.gp`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
addEventListener('hashchange', route);

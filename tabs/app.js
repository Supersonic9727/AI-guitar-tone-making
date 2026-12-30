const $ = (id) => document.getElementById(id);
let printing = false;
let songs = null, stops = [], open = null, urls = [];
const PIECES = ['list', 'song', 'login'];
const show = (id) => PIECES.forEach((x) => { $(x).hidden = x !== id; });
const notice = (text) => { $('notice').textContent = text; };
const info = (s) => [s.folder, s.tuning, s.gp && 'GP', `${s.bars}마디`, s.extracted.slice(0, 10)].filter(Boolean).join(' · ');
const li = (...nodes) => { const x = document.createElement('li'); x.append(...nodes); return x; };
const el = (tag, text) => { const x = document.createElement(tag); x.textContent = text; return x; };

const byTitle = (a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true });
const ORDER = { new: (a, b) => b.created.localeCompare(a.created), title: byTitle, tuning: (a, b) => (a.tuning || '힣').localeCompare(b.tuning || '힣', 'ko') || byTitle(a, b) };

function drawList() {
  const folders = [...new Set(songs.map((s) => s.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko')), keep = $('folder').value;
  $('folder').replaceChildren(new Option('전체', ''), ...folders.map((f) => new Option(f, f)));
  $('folder').value = folders.includes(keep) ? keep : '';
  const words = $('find').value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = songs.filter((s) => (!$('folder').value || s.folder === $('folder').value)
    && words.every((w) => [s.title, s.channel, s.folder, s.tuning].join(' ').toLowerCase().includes(w))).sort(ORDER[$('sort').value]);
  $('filters').hidden = !songs.length; $('empty').hidden = songs.length > 0; $('none').hidden = !songs.length || found.length > 0;
  $('songs').replaceChildren(...found.map((s) => { const a = el('a', s.title); a.href = '#' + s.id; a.append(el('small', info(s))); return li(a); }));
}

const STATE = { waiting: 'PC를 기다리는 중', working: 'PC에서 추출하는 중' };
function drawAsked(docs) {
  $('asked').replaceChildren(...docs.map((d) => {
    const r = d.data(), text = document.createElement('div'), x = el('button', '지우기');
    text.append(String(r.url)); text.append(el('small', STATE[r.state] || `추출하지 못함: ${r.message || ''}`));
    x.addEventListener('click', () => d.ref.delete()); return li(text, x);
  }));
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
  if (open && open.id === s.id && open.version === s.version) { fill(s); return; }
  close(); open = s; fill(s); $('score').replaceChildren(); $('gp').disabled = true; notice('악보를 불러오는 중');
  try {
    const bytes = await Cloud.body(s.id, s);
    if (open !== s) return;
    let at = 0;
    const images = s.sizes.map((size, n) => {
      const img = new Image(s.widths[n], s.height), url = URL.createObjectURL(new Blob([bytes.subarray(at, at += size)], { type: 'image/webp' }));
      urls.push(url); img.src = url; img.alt = ''; return img;
    });
    $('score').setAttribute('role', 'img'); $('score').setAttribute('aria-label', `${s.title} 악보, ${s.bars}마디`);
    $('score').replaceChildren(...images); resize(); notice('');
    if (s.gp) { open.file = new Blob([bytes.subarray(at)], { type: 'application/octet-stream' }); $('gp').disabled = false; }
  } catch (e) {
    if (open !== s) return;
    open = null; notice('');
    $('song-error').textContent = e.code === 'missing' || e.code === 'unavailable'
      ? '이 악보를 아직 받지 못했습니다. 인터넷에 연결한 뒤 다시 열어 주세요.' : Cloud.explain(e);
  }
}
function fill(s) {
  $('title').textContent = s.title; document.title = s.title;
  $('meta').textContent = [s.channel, info(s), s.tempo && `템포 ${s.tempo}`].filter(Boolean).join(' · ');
  $('gp').hidden = !s.gp; $('video').hidden = !/^https:\/\/youtu\.be\/[\w-]{11}$/.test(s.url); $('video').href = $('video').hidden ? '#' : s.url;
  $('song-error').textContent = '';
}
function close() { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; open = null; $('score').replaceChildren(); document.title = '내 타브 악보'; }

function route() {
  if (!songs) return;
  const s = songs.find((x) => x.id === location.hash.slice(1));
  if (s) { show('song'); openSong(s); } else { close(); notice(''); show('list'); drawList(); }
}

function signedOut() {
  songs = null; close(); stops.forEach((f) => f()); stops = [];
  $('out').hidden = true; notice(''); $('songs').replaceChildren(); $('asked').replaceChildren(); show('login');
}

if (!Cloud) notice('인터넷에 연결한 뒤 새로 고침해 주세요.');
else {
  Cloud.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});      // 화면을 켜 둔 채 인터넷이 끊겨도, 한 번 연 악보는 다시 열린다
  Cloud.auth.onAuthStateChanged((u) => {
    signedOut();
    if (!u) return;
    show(''); $('out').hidden = false; notice('불러오는 중');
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
  await Cloud.signOut(); await Cloud.db.terminate(); await Cloud.db.clearPersistence().catch(() => {}); location.hash = ''; location.reload();
});
$('ask').addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = $('url').value.trim();
  if (!/^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\/\S+$/.test(url) || url.length > 300) { $('ask-error').textContent = '유튜브 영상 링크를 넣어 주세요.'; return; }
  $('ask-error').textContent = '';
  try { $('url').value = ''; await Cloud.requests().add({ url, state: 'waiting', at: Cloud.now() }); }
  catch (err) { $('url').value = url; $('ask-error').textContent = Cloud.explain(err); }
});
['find', 'folder', 'sort'].forEach((id) => $(id).addEventListener('input', drawList));
$('size').addEventListener('input', () => { localStorage.setItem('tab-size', $('size').value); resize(); });
$('print').addEventListener('click', () => print());
addEventListener('beforeprint', () => { printing = true; $('size').value = 9; resize(); });
addEventListener('afterprint', () => { printing = false; resize(); });
addEventListener('resize', () => { if (!printing) resize(); });
$('gp').addEventListener('click', () => {
  const a = document.createElement('a'), url = URL.createObjectURL(open.file);
  a.href = url; a.download = `${open.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80)}.gp`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
addEventListener('hashchange', route);

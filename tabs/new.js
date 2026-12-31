const $ = (id) => document.getElementById(id);
const PIECES = ['login', 'source', 'recording', 'working', 'confirm', 'finished'];
const show = (...ids) => PIECES.forEach((x) => { $(x).hidden = !ids.includes(x); });
const say = (e) => { $('error').textContent = e ? e.message || String(e) : ''; };
let video = null, box = null, tape = null, tick = null, busy = false;

const listen = (d) => { if ('message' in d) { $('message').textContent = d.message; if (d.progress == null) $('bar').removeAttribute('value'); else $('bar').value = d.progress; } };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const link = () => { const m = $('url').value.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})(?![\w-])/); return m ? `https://youtu.be/${m[1]}` : ''; };

async function open(file, name) {
  busy = true; say(''); show('working'); $('stop').hidden = true; $('message').textContent = '영상을 여는 중'; $('bar').removeAttribute('value');
  try {
    video = await Engine.during(listen, () => Engine.call('open', { file }));
    box = video.region && { x: video.region.x, y: video.region.y, w: video.region.w, h: video.region.h };
    $('ask-region').textContent = box ? '노란 상자 안에 타브 여섯 줄, 마디 번호, 음표 기둥이 모두 들어 있으면 그대로 추출하세요. 아니면 화면 위를 끌어서 상자를 다시 그리세요.'
      : `${video.error} 화면 위를 끌어서 타브가 있는 자리에 상자를 그려 주세요. 여섯 줄과 마디 번호, 음표 기둥이 모두 들어가야 합니다.`;
    if (name && !$('title').value) $('title').value = name;
    show('confirm'); $('at').value = .4; await picture();
  } catch (e) { say(e); show('source'); }
  busy = false;
}
async function picture() {
  const img = await Engine.call('picture', { at: Number($('at').value) }); if (!img) return;
  $('frame').width = img.width; $('frame').height = img.height; $('frame').getContext('2d').drawImage(img, 0, 0); img.close(); draw();
}
function draw() {
  $('box').hidden = !box; if (!box) return;
  const pct = (v, of) => `${v / of * 100}%`;
  Object.assign($('box').style, { left: pct(box.x, video.width), top: pct(box.y, video.height), width: pct(box.w, video.width), height: pct(box.h, video.height) });
}
let drawn = false;
$('stage').addEventListener('pointerdown', (e) => {
  const r = $('stage').getBoundingClientRect(), at = (v) => ({ x: Math.min(Math.max((v.clientX - r.left) / r.width, 0), 1) * video.width, y: Math.min(Math.max((v.clientY - r.top) / r.height, 0), 1) * video.height }), a = at(e);
  $('stage').setPointerCapture(e.pointerId);
  $('stage').onpointermove = (v) => { const b = at(v); if (Math.hypot(b.x - a.x, b.y - a.y) < 12) return; drawn = true; box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }; draw(); };
  $('stage').onpointerup = $('stage').onpointercancel = () => { $('stage').onpointermove = null; };
});
$('at').addEventListener('change', () => picture().catch(say));

$('go').addEventListener('submit', async (e) => {
  e.preventDefault(); say('');
  if (!box || box.w < 100 || box.h < 40) { say('타브 여섯 줄이 들어가게 상자를 그려 주세요.'); return; }
  busy = true; show('working'); $('stop').hidden = false;
  try {
    const { meta, bytes } = await Engine.during(listen, async () => { if (drawn) await Engine.call('choose', box); return Engine.call('extract'); });
    $('stop').hidden = true; $('message').textContent = '웹 보관함에 저장하는 중'; $('bar').removeAttribute('value');
    const id = `web-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    const { missed, warnings, ...pack } = meta;
    await Cloud.put(id, { ...pack, title: $('title').value.trim(), artist: $('artist').value.trim().replace(/\s+/g, ' '), channel: '', url: link(), folder: '', tuning: '', tempo: 0, tuning_note: '', created: now, extracted: now, source: 'web' }, bytes);
    $('result').textContent = `${meta.bars}마디를 추출했습니다`;
    $('result-note').textContent = missed ? `악보가 나온 시간 가운데 ${missed}초를 이어 붙이지 못했습니다. 빠진 마디가 있을 수 있으니 원본과 비교해 주세요.` : '빠진 구간 없이 이어졌습니다. 악보 화면에서 AI로 읽으면 재생과 GP 파일도 쓸 수 있습니다.';
    $('view').href = `./#${id}`; show('finished');
  } catch (err) { say(err.code ? Cloud.explain(err) : err); show('source'); }
  busy = false;
});
$('stop').addEventListener('click', () => { Engine.call('stop'); $('stop').hidden = true; $('message').textContent = '멈추는 중'; });

const reset = () => { video = box = null; drawn = false; $('title').value = $('artist').value = ''; $('url').value = ''; $('file').value = ''; say(''); show('source'); };
$('restart').addEventListener('click', reset); $('more').addEventListener('click', reset);
$('file').addEventListener('change', () => { const f = $('file').files[0]; if (f) open(f, f.name.replace(/\.[^.]+$/, '')); });

// 유튜브 탭 담기
$('share').addEventListener('click', async () => {
  say(''); let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: false, selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude', monitorTypeSurfaces: 'exclude' }); }
  catch (e) { if (e.name !== 'NotAllowedError') say('화면을 담을 수 없습니다. 크롬이나 엣지의 최신 버전에서 다시 해 주세요.'); return; }
  try {
    const track = stream.getVideoTracks()[0]; track.contentHint = 'detail';
    tape = await Engine.record(track, () => finish());
    busy = true; $('live').srcObject = stream; $('live').play().catch(() => {}); show('recording');
    tick = setInterval(() => { $('clock').textContent = clock(tape.seconds()); }, 500);
  } catch (e) { stream.getTracks().forEach((t) => t.stop()); say(e); }
});
async function finish() {
  if (!tape) return;
  const t = tape; tape = null; clearInterval(tick); $('live').srcObject = null;
  show('working'); $('stop').hidden = true; $('message').textContent = '담은 화면을 정리하는 중';
  try { await open(await t.stop()); } catch (e) { busy = false; say(e); show('source'); }
}
$('done').addEventListener('click', finish);
$('drop').addEventListener('click', async () => { const t = tape; tape = null; clearInterval(tick); $('live').srcObject = null; busy = false; show('source'); if (t) await t.stop().catch(() => {}); });
addEventListener('beforeunload', (e) => { if (busy) e.preventDefault(); });

if (!Cloud) $('notice').textContent = '인터넷에 연결한 뒤 새로 고침해 주세요.';
else Cloud.auth.onAuthStateChanged((u) => {
  $('notice').textContent = '';
  if (!u) { show('login'); return; }
  if (!Engine.canExtract) { $('notice').textContent = '이 브라우저에서는 추출할 수 없습니다. 크롬이나 엣지의 최신 버전에서 열어 주세요.'; return; }
  $('by-tab').hidden = !Engine.canRecord; $('no-tab').hidden = Engine.canRecord;
  if (!busy) show('source');
  Cloud.songs().get().then((q) => $('artists').replaceChildren(...[...new Set(q.docs.map((d) => d.data().artist).filter(Boolean))].map((x) => new Option(x)))).catch(() => {});
});
$('ask').addEventListener('submit', async (e) => {
  e.preventDefault(); const url = $('pc-url').value.trim();
  if (!/^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\/\S+$/.test(url) || url.length > 300) { $('ask-state').textContent = '유튜브 영상 링크를 넣어 주세요.'; return; }
  e.submitter.disabled = true;
  try { await Cloud.requests().add({ url, state: 'waiting', at: Cloud.now() }); $('pc-url').value = ''; $('ask-state').textContent = 'PC에 보냈습니다. 진행 상황은 목록 아래에서 볼 수 있습니다.'; }
  catch (err) { $('ask-state').textContent = Cloud.explain(err); }
  e.submitter.disabled = false;
});
$('in').addEventListener('click', async () => { say(''); try { await Cloud.signIn(); } catch (e) { say(Cloud.explain(e)); } });

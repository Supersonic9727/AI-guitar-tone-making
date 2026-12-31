// 브라우저 안에서 추출과 판독 계산을 맡는다. PC 프로그램과 같은 파이썬 코드(tabx)를 Pyodide로 돌린다.
import { Input, ALL_FORMATS, BlobSource, VideoSampleSink } from './mediabunny.min.mjs';

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';
let py = null, web = null, video = null, job = null, reading = null, editing = null, stopped = false;
const say = (p, message) => postMessage({ progress: p, message });
const fail = (message) => Object.assign(new Error(message), { known: true });

let ready = null;
const load = () => ready || (ready = (async () => {
  say(null, '추출 프로그램을 받는 중(처음 한 번, 약 30MB)');
  const { loadPyodide } = await import(PYODIDE + 'pyodide.mjs');
  const p = await loadPyodide({ indexURL: PYODIDE });
  const [, zip] = await Promise.all([p.loadPackage(['numpy', 'opencv-python']), fetch(new URL('tabx.zip', import.meta.url), { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error('zip'); return r.arrayBuffer();
  })]);
  p.unpackArchive(zip, 'zip', { extractDir: '/app' });
  p.runPython("import sys; sys.path.insert(0, '/app')");
  web = p.pyimport('tabx.web'); py = p;
})().catch(() => { ready = null; throw fail('추출 프로그램을 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 해 주세요.'); }));

// 화면에서 밝기만 꺼낸다. PC에서 FFmpeg가 주는 회색조와 같은 값(0~255)이다
const canvas = new OffscreenCanvas(2, 2), pen = canvas.getContext('2d', { willReadFrequently: true });
const LIMITED = Uint8Array.from({ length: 256 }, (_, v) => Math.max(0, Math.min(255, Math.round((v - 16) * 255 / 219))));
let scratch = new Uint8Array(0);
async function gray(sample, { x, y, w, h }) {
  const out = new Uint8Array(w * h), f = sample.format;
  if (f && /^(NV12|I420A?|I422A?|I444A?)$/.test(f) && !sample.rotation) {
    const x0 = x & ~1, y0 = y & ~1, rect = { x: x0 + sample.visibleRect.left, y: y0 + sample.visibleRect.top, width: Math.min(sample.codedWidth - x0, (x + w - x0 + 1) & ~1), height: Math.min(sample.codedHeight - y0, (y + h - y0 + 1) & ~1) };
    const size = sample.allocationSize({ rect });
    if (scratch.length < size) scratch = new Uint8Array(size);
    const [plane] = await sample.copyTo(scratch, { rect }), full = sample.colorSpace && sample.colorSpace.fullRange;
    for (let r = 0; r < h; r++) {
      let at = plane.offset + (y - y0 + r) * plane.stride + (x - x0), to = r * w;
      if (full) out.set(scratch.subarray(at, at + w), to);
      else for (const end = to + w; to < end;) out[to++] = LIMITED[scratch[at++]];
    }
    return out;
  }
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  sample.draw(pen, x, y, w, h, 0, 0, w, h);
  const d = pen.getImageData(0, 0, w, h).data;
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (d[j] * 54 + d[j + 1] * 183 + d[j + 2] * 19) >> 8;
  return out;
}

async function* frames(times) { for await (const s of video.sink.samplesAtTimestamps(times.map((t) => t + video.half))) { yield s; if (s) s.close(); } }
const whole = () => ({ x: 0, y: 0, w: video.width, h: video.height });
const box = () => { const r = JSON.parse(video.region); return { x: r.x, y: r.y, w: r.w, h: r.h }; };

const ops = {
  async open({ file }) {
    if (video) video.input.dispose?.();
    video = null; stopped = false;
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    let track;
    try { track = await input.getPrimaryVideoTrack(); } catch { throw fail('영상 파일을 읽을 수 없습니다. mp4나 webm 파일을 넣어 주세요.'); }
    if (!track) throw fail('파일에 영상이 없습니다.');
    if (!await track.canDecode()) throw fail('이 브라우저가 풀 수 없는 형식의 영상입니다. 크롬이나 엣지에서 열거나 mp4(H.264) 파일을 넣어 주세요.');
    const first = await track.getFirstTimestamp(), duration = await track.computeDuration() - first;
    const stats = await track.computePacketStats(300), fps = Math.min(60, Math.max(5, stats.averagePacketRate || 30));
    if (duration < 5) throw fail('영상이 너무 짧습니다.');
    video = { input, sink: new VideoSampleSink(track), width: await track.getDisplayWidth(), height: await track.getDisplayHeight(), fps, half: first + .4 / fps, duration };
    await load();
    say(.02, '타브가 나오는 자리를 찾는 중');
    job = web.Extractor(video.width, video.height, fps, duration);
    const times = job.sample_times().toJs();
    let n = 0;
    for await (const s of frames(times)) { if (s) job.sample(await gray(s, whole())); say(.02 + .06 * ++n / times.length, '타브가 나오는 자리를 찾는 중'); }
    let error = '';
    try { video.region = job.detect(); } catch (e) { error = python(e); video.region = null; }
    return { width: video.width, height: video.height, duration, region: video.region && JSON.parse(video.region), error };
  },
  async picture({ at }) {
    for await (const s of frames([video.duration * at])) {
      if (!s) continue;
      const c = new OffscreenCanvas(video.width, video.height); s.draw(c.getContext('2d'), 0, 0); return createImageBitmap(c);
    }
    return null;
  },
  choose({ x, y, w, h }) { video.region = job.choose(x, y, w, h); return JSON.parse(video.region); },
  async extract() {
    stopped = false;
    say(.08, '화면이 움직이는 방식을 살펴보는 중');
    const area = box(), pairs = job.pair_times().toJs();
    for await (const s of frames(pairs)) job.pair(s ? await gray(s, area) : new Uint8Array(area.w * area.h));
    const rate = job.start(), total = Math.floor(video.duration * rate);
    let i = 0, told = 0;
    for await (const s of frames(Array.from({ length: total }, (_, n) => n / rate))) {
      if (stopped) throw fail('추출을 멈췄습니다.');
      if (s) job.push(i, await gray(s, area));
      i++;
      if (performance.now() - told > 300) { told = performance.now(); say(.1 + .8 * i / total, '악보를 이어 붙이는 중'); await new Promise((r) => setTimeout(r)); }
    }
    say(.92, '재생선과 강조색을 지우는 중');
    const got = job.finish(), [meta, blob] = got.toJs(); got.destroy(); job.destroy(); job = null;
    return { meta: JSON.parse(meta), bytes: blob };
  },
  stop() { stopped = true; },

  // AI 판독: 물어볼 그림을 만들고, 이 컴퓨터에서 바로 Gemini에 묻는다
  async read({ meta, bytes, tempo, known, key, model, base }) {
    stopped = false; await load(); say(.02, 'AI에게 보낼 그림을 만드는 중');
    reading = web.Reading.callKwargs(JSON.stringify(meta), bytes, tempo, { known: known || '{}' });
    try {
      for (let pass = 0, n; (n = reading.waiting()) > 0; pass++) {
        const replies = new Array(n); let next = 0, done = 0, limit = '';
        const again = reading.again(), what = again ? '어긋난 마디를 다시 읽는 중' : 'AI가 마디를 읽는 중';
        say(again ? .72 : .05, what);
        await Promise.all(Array.from({ length: Math.min(4, n) }, async () => {
          while (next < n) {
            const k = next++;
            if (stopped) limit = limit || '판독을 멈췄습니다. 읽은 마디는 남아 있어 이어서 할 수 있습니다.';
            if (limit) { replies[k] = 'limit:' + limit; continue; }
            const q = reading.ask(k), [image, note] = q.toJs(); q.destroy();
            replies[k] = await ask(image, note, { key, model, base, again });
            if (replies[k].startsWith('limit:')) limit = replies[k].slice(6);
            else { reading.remember(k, replies[k]); postMessage({ partial: reading.partial() }); }
            say((again ? .72 : .05) + (again ? .25 : .65) * ++done / n, what);
          }
        }));
        try { reading.answers(replies); }
        catch (e) { throw Object.assign(fail(python(e)), { partial: reading.partial() }); }
      }
      say(.98, 'GP 파일을 만드는 중');
      return { reads: reading.reads() };
    } finally { reading.destroy(); reading = null; }
  },
  async tex({ reads, title, tempo, tuning }) { await load(); return web.tex(reads, title, tempo, tuning); },
  async edit({ meta, bytes }) {
    await load(); if (editing) editing.destroy(); editing = null;
    try { editing = web.Editing(JSON.stringify(meta), bytes); } catch (e) { throw fail(python(e)); }
    return editing.reads();
  },
  picture_of({ n }) { const x = editing.picture(n), bytes = x.toJs(); x.destroy(); return new Blob([bytes], { type: 'image/png' }); },
  change({ n, data }) { editing.change(n, data ?? undefined); return editing.reads(); },
  async differs({ reads, back }) { await load(); const x = web.gp_differs(reads, back), out = x.toJs(); x.destroy(); return out; },
  async repack({ meta, bytes, reads, gp }) {
    await load(); const got = web.repack(JSON.stringify(meta), bytes, reads, gp), [m, blob] = got.toJs(); got.destroy(); return { meta: JSON.parse(m), bytes: blob };
  },
};

const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function ask(image, note, { key, model, base, again }) {
  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: base64(image) } }, { text: note }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: again ? .3 : 0 },
  });
  let last = '';
  for (let turn = 0; turn < 5 && !stopped; turn++) {
    let res, data;
    try {
      res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body, signal: AbortSignal.timeout(180000) });
      data = await res.json();
    } catch { last = 'AI에 연결하지 못했습니다.'; await pause(2000 * (turn + 1)); continue; }
    if (res.ok) {
      const text = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
      if (text.includes('{')) return text;
      last = 'AI가 답하지 않았습니다.'; continue;
    }
    const why = String(data.error?.message || '');
    if (res.status === 429) {
      if (/limit: 0\b/.test(why)) return 'limit:이 모델은 무료 키로 쓸 수 없습니다. 설정에서 다른 모델을 골라 주세요. 읽은 마디는 남아 있습니다.';
      // 1분 한도면 기다렸다 다시 묻고, 하루 한도면 멈춘다
      const wait = Number((JSON.stringify(data.error?.details || '').match(/"retryDelay":"([\d.]+)s"/) || why.match(/retry in ([\d.]+)s/i) || [])[1]) || 20 * (turn + 1);
      if (/per.?day|PerDay/i.test(JSON.stringify(data.error)) || wait > 90) return 'limit:Gemini의 오늘 사용 한도를 다 썼습니다. 내일 이어서 하거나 다른 모델을 골라 주세요. 읽은 마디는 남아 있습니다.';
      postMessage({ note: `Gemini 분당 한도 때문에 ${Math.ceil(wait)}초 기다리는 중` }); last = 'Gemini 사용 한도에 걸렸습니다.'; await pause(wait * 1000 + 500); continue;
    }
    if (res.status === 400 && /key/i.test(why) || res.status === 401 || res.status === 403) return 'limit:Gemini API 키가 맞지 않거나 이 모델을 쓸 권한이 없습니다. 설정에서 키를 확인해 주세요.';
    if (res.status === 404) return 'limit:고른 모델을 쓸 수 없습니다. 설정에서 다른 모델을 골라 주세요.';
    last = `AI 오류(${res.status})`; await pause(3000 * (turn + 1));
  }
  return stopped ? 'limit:판독을 멈췄습니다. 읽은 마디는 남아 있어 이어서 할 수 있습니다.' : last.includes('한도') ? 'limit:' + last + ' 잠시 뒤 이어서 해 주세요. 읽은 마디는 남아 있습니다.' : 'error:' + last;
}

// 파이썬이 알려 주는 까닭 가운데 우리가 적은 한국어 안내만 화면에 보인다
function python(e) {
  const line = String(e.message || e).trim().split('\n').pop(), m = line.match(/^(?:ValueError|tabx\.read\.Limit|Limit): (.+)$/);
  if (!m) console.error(e);
  return m ? m[1] : '처리 중 문제가 생겼습니다. 다른 영상이나 영역으로 다시 해 주세요.';
}

onmessage = async ({ data: { id, op, args } }) => {
  try {
    const result = await ops[op](args || {}), move = result instanceof ImageBitmap ? [result] : result && result.bytes instanceof Uint8Array ? [result.bytes.buffer] : [];
    postMessage({ id, result }, move);
  } catch (e) { postMessage({ id, error: e.known ? e.message : python(e), partial: e.partial }); }
};

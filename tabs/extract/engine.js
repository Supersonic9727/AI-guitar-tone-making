// 추출 작업기와 이야기하는 부분. 새 악보 화면과 악보 화면이 함께 쓴다.
const Engine = (() => {
  const HERE = new URL('.', document.currentScript.src).href, GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
  let worker = null, count = 0; const waiting = new Map(), hear = new Set();
  function start() {
    worker = new Worker(HERE + 'worker.js?v=3', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (!data.id) { hear.forEach((f) => f(data)); return; }
      const w = waiting.get(data.id); waiting.delete(data.id);
      if (!w) return;
      if ('error' in data) w.no(Object.assign(new Error(data.error), { partial: data.partial })); else w.ok(data.result);
    };
    worker.onerror = () => { waiting.forEach((w) => w.no(new Error('추출 프로그램이 멈췄습니다. 페이지를 새로 고친 뒤 다시 해 주세요.'))); waiting.clear(); worker = null; };
  }
  const call = (op, args, move = []) => new Promise((ok, no) => { if (!worker) start(); const id = ++count; waiting.set(id, { ok, no }); worker.postMessage({ id, op, args }, move); });
  // 작업 하나를 하는 동안 진행 상황을 듣는다
  async function during(listen, work) { hear.add(listen); try { return await work(); } finally { hear.delete(listen); } }

  // 설정은 이 브라우저에만 둔다. 웹 보관함에는 올리지 않는다
  const settings = { get key() { return localStorage.getItem('gemini-key') || ''; }, get model() { return localStorage.getItem('gemini-model') || ''; },
    save(key, model) { localStorage.setItem('gemini-key', key); localStorage.setItem('gemini-model', model); }, clear() { localStorage.removeItem('gemini-key'); localStorage.removeItem('gemini-model'); localStorage.removeItem('gemini-ok'); } };
  const base = () => (location.hostname === 'localhost' && localStorage.getItem('gemini-base')) || GEMINI;       // 내 PC에서 시험할 때만 바꿀 수 있다
  async function models(key) {
    let res, data;
    try { res = await fetch(`${base()}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } }); data = await res.json(); } catch { throw new Error('구글에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'); }
    if (!res.ok) throw new Error('키가 맞지 않습니다. 구글 AI Studio에서 복사한 키인지 확인해 주세요.');
    const list = (data.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => ({ id: m.name.replace('models/', ''), name: m.displayName || m.name }))
      .filter((m) => /^gemini/.test(m.id) && !/image|tts|audio|live|embed|robot|computer|vision-only/i.test(m.id));
    // 빠르고 값싼 계열(neon, flash)의 새 버전을 먼저 권한다
    const rank = (m) => (/neon|flash/.test(m.id) ? 100 : 0) - (/lite|preview|exp/.test(m.id) ? 30 : 0) + (parseFloat((m.id.match(/\d+(\.\d+)?/) || [0])[0]) || 0);
    return list.sort((a, b) => rank(b) - rank(a));
  }

  // 실제로 한 번 물어봐서 판독에 쓸 수 있는지 본다
  async function test(key, model) {
    let res, data;
    try { res = await fetch(`${base()}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with the JSON {"ok":true}' }] }], generationConfig: { responseMimeType: 'application/json' } }), signal: AbortSignal.timeout(60000) }); data = await res.json(); }
    catch { throw new Error('키는 저장했지만 AI가 제때 답하지 않았습니다. 잠시 뒤 "다시 확인"을 눌러 주세요.'); }
    if (res.ok && (data.candidates?.[0]?.content?.parts || []).some((p) => p.text)) return;
    throw new Error(res.status === 429 && /limit: 0\b/.test(data.error?.message) ? '키는 맞지만 이 모델은 무료 키로 쓸 수 없습니다. 다른 모델을 골라 주세요.'
      : res.status === 429 ? '키는 맞지만 이 모델의 사용 한도에 걸렸습니다. 다른 모델을 고르거나 나중에 다시 확인해 주세요.'
      : res.status === 403 ? '키는 맞지만 이 모델을 쓸 권한이 없습니다. 다른 모델을 골라 주세요.' : res.status === 404 ? '이 키로는 쓸 수 없는 모델입니다. 다른 모델을 골라 주세요.' : `키는 저장했지만 AI가 답하지 못했습니다(${res.status}). 다른 모델을 고르거나 잠시 뒤 다시 확인해 주세요.`);
  }

  let player = null;
  const alpha = () => player || (player = new Promise((ok, no) => {
    if (window.alphaTab) { ok(); return; }
    const s = document.createElement('script'); s.src = new URL('../player/alphaTab.min.js', HERE).href; s.onload = ok;
    s.onerror = () => { player = null; s.remove(); no(new Error('악보 프로그램을 받지 못했습니다. 인터넷 연결을 확인해 주세요.')); }; document.head.append(s);
  }));

  // 판독 → GP. 저장한 파일을 다시 열어 내용이 그대로인지 확인한다(gp/make.mjs와 같은 방식)
  async function gp(reads, title, tempo, tuning) {
    await alpha(); const at = window.alphaTab, settings = new at.Settings();
    const score = at.importer.ScoreLoader.loadAlphaTex(await call('tex', { reads, title, tempo, tuning }), settings), bytes = new at.exporter.Gp7Exporter().export(score, settings);
    const back = at.importer.ScoreLoader.loadScoreFromBytes(bytes.slice(), settings), staff = back.tracks[0].staves[0], M = at.model;
    const bars = staff.bars.map((bar) => ({ tempo: bar.masterBar.tempoAutomations[0]?.value ?? 0, beats: bar.voices[0].beats.map((b) => ({
      duration: b.duration, dots: b.dots, triplet: b.tupletNumerator === 3, rest: b.isRest, tap: b.tap, notes: b.notes.map((n) => ({
        string: staff.tuning.length - n.string + 1, fret: n.isDead ? 0 : n.fret, muted: n.isDead, tied: n.isTieDestination, palm_mute: n.isPalmMute, let_ring: n.isLetRing,
        hammer_or_pull: n.isHammerPullOrigin, slide: [1, 2].includes(n.slideOutType), slide_in: { 1: 'i', 2: 'j' }[n.slideInType] ?? '', slide_out: { 3: 'u', 4: 'o' }[n.slideOutType] ?? '',
        bend: n.hasBend, vibrato: n.vibrato !== M.VibratoType.None, ghost: n.isGhost, harmonic: { 1: 'n', 2: 'a', 3: 'q' }[n.harmonicType] ?? '' })) })) }));
    const wrong = await call('differs', { reads, back: JSON.stringify({ bars }) });
    if (wrong.length) throw new Error(`GP로 저장한 뒤 내용이 달라진 마디가 ${wrong.length}개 있습니다.`);
    return bytes;
  }

  // 튜닝과 템포만 바꾸거나 마디를 고친 뒤: 판독으로 GP를 새로 만들어 꾸러미에 넣는다
  async function pack(meta, bytes, reads) { return call('repack', { meta, bytes, reads, gp: await gp(reads, meta.title, meta.tempo, meta.tuning) }); }
  const retune = async (meta, bytes, tuning, tempo) => pack({ ...meta, tuning, tempo }, bytes, await call('edit', { meta, bytes }));

  async function read(meta, bytes, tuning, tempo, known, onPartial) {
    const listen = (d) => { if (d.partial) onPartial(d.partial); };
    return during(listen, async () => {
      const { reads } = await call('read', { meta, bytes, tempo, known, key: settings.key, model: settings.model, base: base() });
      return { reads, ...await pack({ ...meta, tuning, tempo }, bytes, reads) };
    });
  }

  // 다른 탭의 화면을 영상 파일로 담는다. 노트북 안에서만 다루고 어디에도 보내지 않는다
  async function record(track, onEnd) {
    const { Output, Mp4OutputFormat, BufferTarget, MediaStreamVideoTrackSource, QUALITY_VERY_HIGH, getFirstEncodableVideoCodec } = await import(HERE + 'mediabunny.min.mjs');
    const size = { width: 1920, height: 1080 }, codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1', 'vp8'], { ...size, quality: QUALITY_VERY_HIGH });
    if (!codec) throw new Error('이 브라우저로는 화면을 담을 수 없습니다. 크롬이나 엣지에서 열어 주세요.');
    const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
    const source = new MediaStreamVideoTrackSource(track, { codec, quality: QUALITY_VERY_HIGH, sizeChangeBehavior: 'contain', transform: size }, { frameRate: 30 });
    output.addVideoTrack(source, { frameRate: 30 });
    let broken = null; source.errorPromise.catch((e) => { broken = e; });
    await output.start(); const began = performance.now(); track.addEventListener('ended', onEnd, { once: true });
    return { seconds: () => (performance.now() - began) / 1000, async stop() {
      track.removeEventListener('ended', onEnd);
      await output.finalize(); track.stop();
      if (broken && !output.target.buffer) throw new Error('화면을 담는 중에 문제가 생겼습니다. 다시 해 주세요.');
      return new Blob([output.target.buffer], { type: 'video/mp4' });
    } };
  }
  return { call, during, settings, models, test, gp, read, pack, retune, record, alpha, canRecord: !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.VideoEncoder), canExtract: !!(window.VideoDecoder && window.OffscreenCanvas) };
})();

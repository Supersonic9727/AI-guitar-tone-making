// 고치기 화면(edit.js)이 PC 프로그램에 묻는 것을 웹 보관함으로 답한다. 계산은 PC와 같은 파이썬 코드가 브라우저 안에서 한다.
window.TabStore = (() => {
  const id = new URLSearchParams(location.search).get('id') || '', $ = (x) => document.getElementById(x);
  let meta = null, bytes = null, reads = '', dirty = false, saving = null, timer = null;
  const explain = (e) => new Error(e.code === 'missing' ? '악보를 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.' : e.code ? Cloud.explain(e) : e.message);

  const ready = (async () => {
    if (!window.Cloud) throw new Error('인터넷에 연결한 뒤 새로 고침해 주세요.');
    const user = await new Promise((ok) => { const off = Cloud.auth.onAuthStateChanged((u) => { off(); ok(u); }); });
    if (!user) throw new Error('로그인이 필요합니다. 왼쪽 위 "내 타브 악보"에서 로그인한 뒤 다시 열어 주세요.');
    const text = $('meta'); text.textContent = '악보를 불러오는 중';
    try {
      const d = await Cloud.songs().doc(id).get(); meta = d.exists && d.data();
      if (!meta || meta.source !== 'web' || !meta.gp) throw new Error('여기서는 웹에서 읽은 악보만 고칠 수 있습니다.');
      bytes = await Cloud.body(id, meta);
      reads = await Engine.during((e) => { if (e.message) text.textContent = e.message; }, () => Engine.call('edit', { meta, bytes }));
      // 다른 기기에서 먼저 고쳐 저장하지 못한 것도, 고친 마디만 지금 악보에 얹는다
      const olds = Object.keys(localStorage).filter((k) => k.startsWith(`edit-${id}-`));
      const found = Object.assign({}, ...olds.map((k) => JSON.parse(localStorage.getItem(k)))); olds.forEach((k) => localStorage.removeItem(k));
      if (olds.length) {
        localStorage.setItem(draft(), JSON.stringify(found));
        for (const [n, data] of Object.entries(found)) reads = await Engine.call('change', { n: Number(n), data }).catch(() => reads);
        changed(); $('error').textContent = `지난번에 저장하지 못한 ${Object.keys(found).length}마디를 다시 불러왔습니다.`;
      }
    } catch (e) { throw explain(e); }
  })();
  ready.catch(() => {});

  // 고친 마디는 우선 이 브라우저에 적어 두고, 잠시 손을 멈추면 GP를 새로 만들어 웹 보관함에 한 번에 저장한다
  const draft = () => `edit-${id}-${meta.version}`;
  function note(n, data) { const all = JSON.parse(localStorage.getItem(draft()) || '{}'); all[n] = data; try { localStorage.setItem(draft(), JSON.stringify(all)); } catch { /* 저장 공간이 모자라면 웹 저장만 한다 */ } }
  function changed() { dirty = true; clearTimeout(timer); timer = setTimeout(save, 5000); }
  function save() {
    clearTimeout(timer);
    if (saving) return saving.then(save);
    if (!dirty) return Promise.resolve();
    saving = (async () => {
      const old = draft(); dirty = false; $('saved').textContent = '웹에 저장하는 중';
      try {
        const now = await Cloud.songs().doc(id).get({ source: 'server' });
        if (!now.exists) throw new Error('다른 곳에서 지운 악보입니다.');
        if (now.data().version !== meta.version) throw new Error('다른 기기에서 이 악보를 고쳤습니다. 이 화면을 새로 고침한 뒤 다시 고쳐 주세요.');
        const got = await Engine.pack({ ...meta, title: now.data().title, artist: now.data().artist || '', folder: now.data().folder }, bytes, reads);
        await Cloud.put(id, got.meta, got.bytes);
        const kept = localStorage.getItem(old); localStorage.removeItem(old); meta = got.meta; bytes = got.bytes;
        if (dirty && kept) localStorage.setItem(draft(), kept);        // 올리는 사이에 더 고친 것은 다음 저장에 들어간다
        $('saved').textContent = '웹에 저장됨';
      } catch (e) { dirty = true; $('saved').textContent = ''; $('error').textContent = `웹에 저장하지 못했습니다. ${explain(e).message} 고친 내용은 이 브라우저에 남아 있습니다.`; }
    })().finally(() => { saving = null; });
    return saving;
  }
  addEventListener('beforeunload', (e) => { if (dirty || saving) { e.preventDefault(); save(); } });
  document.addEventListener('click', (e) => {     // 화면을 떠나는 링크는 저장이 끝난 뒤에 따라간다
    const a = e.target.closest('a[href]'); if (!a || !(dirty || saving)) return;
    e.preventDefault(); save().then(() => { location.href = a.href; });
  });

  async function call(path, options = {}) {
    await ready;
    const change = path.match(/\/read\/(\d+)(\/reset)?$/);
    if (change) {
      const n = Number(change[1]), data = change[2] ? null : options.body;
      reads = await Engine.call('change', { n, data }); note(n, data); changed(); return {};
    }
    return path.endsWith('/read') ? JSON.parse(reads) : meta;
  }
  // 마디 그림은 화면에 가까이 왔을 때만 만든다
  const watch = new IntersectionObserver((all) => all.forEach(async (x) => {
    if (!x.isIntersecting) return;
    watch.unobserve(x.target); const url = URL.createObjectURL(await Engine.call('picture_of', { n: Number(x.target.dataset.n) }));
    x.target.addEventListener('load', () => URL.revokeObjectURL(url), { once: true }); x.target.src = url;
  }), { rootMargin: '600px' });
  return { call, picture: (img, n) => { img.removeAttribute('loading'); img.dataset.n = n; watch.observe(img); } };
})();

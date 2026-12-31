// 웹 보관함: 톤 앱과 같은 Firebase 프로젝트를 쓴다. PC 프로그램과 웹 화면이 함께 쓰는 파일이다.
// apiKey 등은 프로젝트를 가리키는 공개값이고, 실제 보호는 Firestore 규칙(본인 것만 읽기·쓰기)이 맡는다.
//   users/{uid}/tabs/{곡}            제목, 튜닝, 마디 그림 크기 등
//   users/{uid}/tabs/{곡}/parts/{n}  그림과 GP를 이어 붙인 내용(문서 하나는 1MiB까지라 나눠 담는다)
//   users/{uid}/tabRequests/{id}     다른 기기에서 넣은 추출 요청
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDnMp83KrkSAK220IeqHGaDAz-fbGBmoN0',
  authDomain: 'guitar-ai-tone-making-server.firebaseapp.com',
  projectId: 'guitar-ai-tone-making-server',
  storageBucket: 'guitar-ai-tone-making-server.firebasestorage.app',
  messagingSenderId: '675031523875',
  appId: '1:675031523875:web:b24d46f87adc66ca5e4796',
};
const PART = 900000;

window.Cloud = (() => {
  if (!window.firebase) return null;        // 인터넷이 끊겼거나 차단된 경우. PC 프로그램은 그대로 쓸 수 있다
  firebase.initializeApp(FIREBASE_CONFIG);
  const auth = firebase.auth(), db = firebase.firestore();
  if (location.hostname === 'localhost' && localStorage.getItem('emulator')) {      // 내 PC에서만 도는 시험용 서버
    auth.useEmulator('http://localhost:9099', { disableWarnings: true });
    db.useEmulator('localhost', 8080);
  }
  const ERRORS = {
    'auth/popup-blocked': '브라우저가 로그인 창을 막았습니다. 팝업을 허용한 뒤 다시 눌러 주세요.',
    'auth/network-request-failed': '인터넷 연결을 확인해 주세요.',
    'auth/unauthorized-domain': '이 주소에서는 로그인할 수 없습니다. 주소가 localhost로 시작하는지 확인해 주세요.',
    'permission-denied': '웹 보관함을 쓸 권한이 없습니다. Firebase의 Firestore 규칙에 타브 보관함 부분을 넣었는지 확인해 주세요.',
    'resource-exhausted': '오늘 무료 사용량을 다 썼습니다. 내일 다시 됩니다.',
    unavailable: '인터넷에 연결되지 않았습니다.',
  };
  const explain = (e) => ERRORS[e.code] || ERRORS[String(e.code || '').replace('firestore/', '')] || '웹 보관함에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.';
  const mine = () => db.collection('users').doc(auth.currentUser.uid);
  const songs = () => mine().collection('tabs'), requests = () => mine().collection('tabRequests');
  const parts = (id) => songs().doc(id).collection('parts');
  const partIds = (m) => Array.from({ length: Math.ceil(m.size / PART) }, (_, n) => `${m.version}-${n}`);

  async function signIn() {
    const google = new firebase.auth.GoogleAuthProvider();
    try { await auth.signInWithPopup(google); }
    catch (e) {
      if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) return;
      throw e;
    }
  }

  // 내용을 먼저 다 올린 뒤에 설명을 바꾼다. 도중에 끊겨도 다른 기기에서는 예전 악보가 온전히 보인다
  // web은 PC 악보를 웹에서 고친 내용({title, artist, folder, at})이다. PC가 받아 적용한 것과 달라졌으면 덮지 않는다
  async function set(id, meta, web) {
    await db.runTransaction(async (t) => {
      const d = await t.get(songs().doc(id)), now = d.exists && d.data().web;
      if (((now && now.at) || 0) !== ((web && web.at) || 0)) throw Object.assign(new Error('changed'), { code: 'changed' });
      t.set(songs().doc(id), meta);
    });
  }

  async function put(id, meta, bytes, web) {
    const ids = partIds(meta);
    for (let n = 0; n < ids.length; n++) {
      await parts(id).doc(ids[n]).set({ data: firebase.firestore.Blob.fromUint8Array(bytes.subarray(n * PART, (n + 1) * PART)) });
    }
    await set(id, meta, web);
    const old = await parts(id).get({ source: 'server' });
    await Promise.all(old.docs.filter((d) => !ids.includes(d.id)).map((d) => d.ref.delete()));
  }

  async function remove(id) {
    await songs().doc(id).delete();
    const left = await parts(id).get({ source: 'server' });
    await Promise.all(left.docs.map((d) => d.ref.delete()));
  }

  async function body(id, meta) {
    const docs = await Promise.all(partIds(meta).map((p) => parts(id).doc(p).get()));
    const all = new Uint8Array(meta.size);
    let at = 0;
    for (const d of docs) {
      const data = d.exists && d.data().data.toUint8Array();
      if (!data || at + data.length > meta.size) throw Object.assign(new Error('missing'), { code: 'missing' });
      all.set(data, at); at += data.length;
    }
    if (at !== meta.size) throw Object.assign(new Error('missing'), { code: 'missing' });
    return all;
  }

  return { auth, db, songs, requests, signIn, signOut: () => auth.signOut(), put, set, remove, body, explain, now: () => firebase.firestore.FieldValue.serverTimestamp() };
})();

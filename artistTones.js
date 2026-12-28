/**
 * artistTones.js — 밴드별 고유 톤표 (`window.ArtistTones`)
 *
 * AI TONE 은 원래 장르 태그 기준이라 같은 장르 밴드는 모두 같은 톤이 나옴.
 * 여기 등록한 밴드는 장르 룰보다 먼저 이 표의 체인을 씀 (표에 없는 밴드는 지금처럼 장르 톤).
 *
 * - names : 검색어·MusicBrainz 이름/별칭과 비교할 이름들 (대소문자·띄어쓰기·문장부호 무시)
 * - gear  : 판단 근거 (앱 화면 "판단 근거"에 나옴). 자료로 확인 못 한 장비는 '추정'이라고 적을 것
 * - chain : 저장 형식 5 (PARAM_SCHEMA) 기준 — 기기 파라미터 이름·범위 그대로 (EQ 밴드 -50~+50, Time ms)
 *           CAB 은 값만 채우고 active:false (앰프 리턴 연결 기준)
 */

'use strict';

(() => {
const cab = (model, lowCut = 80) => ({ cat: 'CAB', model, active: false, params: { Volume: 50, 'Low Cut': lowCut, 'Hi Cut': 0 } });
const gate2 = (Threshold, Attack, Release) => ({ cat: 'NS', model: 'Gate 2', active: true, params: { Threshold, Attack, Release } });
const geq1 = (b1, b2, b3, b4, b5, Volume = 50) => ({ cat: 'EQ', model: 'Guitar EQ 1', active: true,
  params: { 'Band 1': b1, 'Band 2': b2, 'Band 3': b3, 'Band 4': b4, 'Band 5': b5, Volume } });
const amp = (model, Gain, Presence, Volume, Bass, Middle, Treble) => ({ cat: 'AMP', model, active: true, params: { Gain, Presence, Volume, Bass, Middle, Treble } });
const dly = (model, Mix, Feedback, Time) => ({ cat: 'DLY', model, active: true, params: { Mix, Feedback, Time, Sync: false, Trail: true } });
const rvb = (model, Mix, preDelay, Decay) => ({ cat: 'RVB', model, active: true, params: { Mix, 'Pre Delay': preDelay, Decay, Trail: true } });

const LIST = [
  {
    artist: 'Crossfaith',
    names: ['Crossfaith', '크로스페이스', 'クロスフェイス'],
    style: 'Electronicore',
    gear: 'Kazuki — Zemaitis 기타. 앰프 자료 없음 → 타이트한 모던 하이게인 ENGL Powerball(Power LD) 추정',
    pickup: 'Position 1: Full Bridge',
    tags: ['high-gain', 'metalcore', 'electronicore'],
    chain: [
      { cat: 'DST', model: 'Scream OD', active: true, params: { Gain: 0, Volume: 80, Tone: 62, Fat: false, Air: false } },
      amp('Power LD', 70, 62, 60, 50, 44, 64),
      gate2(55, 8, 20),
      cab('Eagle', 90),
      geq1(-5, -12, 0, 6, 8),
      rvb('Room', 8, 10, 25),
    ],
  },
  {
    artist: 'coldrain',
    names: ['coldrain', 'cold rain', '콜드레인', 'コールドレイン'],
    style: 'Post-Hardcore',
    gear: 'Sugi — Peavey 6534+(5150 계열)·Kemper, Bogner Uberkab 캐비닛 (Equipboard)',
    pickup: 'Position 1: Full Bridge',
    tags: ['high-gain', 'metalcore', 'post-hardcore'],
    chain: [
      { cat: 'DST', model: 'Scream OD', active: true, params: { Gain: 0, Volume: 80, Tone: 60, Fat: false, Air: false } },
      amp('EV 51', 68, 58, 60, 55, 48, 60),
      gate2(50, 10, 25),
      cab('Uban'),
      geq1(0, -10, 0, 6, 4),
      dly('Analog', 10, 15, 360),
      rvb('Room', 12, 15, 32),
    ],
  },
  {
    artist: 'Fear, and Loathing in Las Vegas',
    names: ['Fear, and Loathing in Las Vegas', 'Fear and Loathing in Las Vegas', 'FALILV', '피어앤로딩인라스베가스', '피어 앤 로딩 인 라스베가스', 'ラスベガス'],
    style: 'Electronicore',
    gear: 'Taiki — ENGL Savage 120 + ENGL 4x12, Mesa Dual Rectifier도 사용 (Equipboard). Sxun 장비는 자료 없음',
    pickup: 'Position 1: Full Bridge',
    tags: ['high-gain', 'electronicore', 'tapping'],
    chain: [
      { cat: 'COMP', model: 'COMP', active: true, params: { Sustain: 35, Volume: 55 } },
      { cat: 'DST', model: 'Scream OD', active: true, params: { Gain: 5, Volume: 80, Tone: 65, Fat: false, Air: false } },
      amp('Eagle 120', 70, 66, 60, 50, 50, 66),
      gate2(48, 10, 30),
      cab('Eagle'),
      geq1(-6, -8, 4, 8, 6),
      dly('Digital Delay S', 14, 20, 340),
      rvb('Hall', 14, 25, 38),
    ],
  },
  {
    artist: 'Slipknot',
    names: ['Slipknot', '슬립낫', 'スリップノット'],
    style: 'Nu Metal',
    gear: 'Jim Root — Orange Rockerverb 100 + Orange PPC412, EMG 픽업. Mick Thomson은 Omega Obsidian(기기에 없음) (PMT 장비 가이드)',
    pickup: 'Position 1: Full Bridge',
    tags: ['high-gain', 'nu-metal', 'drop-b'],
    chain: [
      { cat: 'DST', model: 'Green OD', active: true, params: { Gain: 0, Tone: 55, Volume: 80 } },
      amp('Juice R100', 72, 60, 60, 58, 52, 56),
      gate2(58, 5, 18),
      cab('Juice'),
      geq1(4, -6, 4, 2, -4),
      rvb('Room', 6, 5, 20),
    ],
  },
  {
    artist: 'ONE OK ROCK',
    names: ['ONE OK ROCK', 'ONEOKROCK', '원오크록', '원 오크 록', 'ワンオクロック', 'ワンオク'],
    style: 'Alternative Rock',
    gear: 'Toru — PRS Custom 22, Marshall JCM2000·Friedman Brown Eye 100, Strymon TimeLine (Equipboard)',
    pickup: 'Position 1: Full Bridge',
    tags: ['high-gain', 'j-rock', 'alternative'],
    chain: [
      { cat: 'DST', model: 'Scream OD', active: true, params: { Gain: 10, Volume: 75, Tone: 55, Fat: false, Air: false } },
      amp('Flagman+ 1', 64, 58, 60, 50, 58, 60),
      gate2(40, 20, 35),
      cab('UK LD'),
      geq1(-6, -2, 6, 8, 0),
      dly('Digital Delay S', 14, 20, 380),
      rvb('Room', 15, 20, 35),
    ],
  },
  {
    artist: 'SPYAIR',
    names: ['SPYAIR', 'SPY AIR', '스파이에어', 'スパイエアー'],
    style: 'J-Rock',
    gear: 'UZ — 앰프 자료를 찾지 못함 → 직선적인 J-록 하드록 Marshall JCM900(UK 900) + TS 부스트 추정',
    pickup: 'Position 1: Full Bridge',
    tags: ['crunch', 'j-rock', 'hard-rock'],
    chain: [
      { cat: 'DST', model: 'Green OD', active: true, params: { Gain: 15, Tone: 55, Volume: 75 } },
      amp('UK 900', 58, 60, 62, 52, 60, 62),
      gate2(36, 20, 40),
      cab('UK LD'),
      geq1(-2, -4, 4, 6, 2),
      dly('Analog', 12, 18, 400),
      rvb('Room', 14, 20, 32),
    ],
  },
  {
    artist: '브로큰 발렌타인',
    names: ['브로큰 발렌타인', '브로큰발렌타인', 'Broken Valentine', '브발'],
    style: 'Alternative Metal',
    gear: '리드 기타 Byun G 등 — 장비 자료를 찾지 못함 → 무겁고 두꺼운 얼터너티브 하드록 Mesa Dual Rectifier 모던(Mess DualM) 추정',
    pickup: 'Position 1: Full Bridge',
    tags: ['high-gain', 'k-rock', 'alternative-metal'],
    chain: [
      { cat: 'DST', model: 'Green OD', active: true, params: { Gain: 5, Tone: 50, Volume: 78 } },
      amp('Mess DualM', 66, 55, 60, 56, 50, 58),
      gate2(44, 15, 30),
      cab('Mess'),
      geq1(2, -6, 2, 4, 0),
      dly('Analog', 10, 15, 420),
      rvb('Hall', 14, 25, 40),
    ],
  },
  {
    artist: 'Vaundy',
    names: ['Vaundy', '바운디', 'バウンディ'],
    style: 'Indie Rock',
    gear: '녹음·서포트 기타(TAIKING 등) 장비 자료를 찾지 못함 → 인디 록 크런치 VOX AC30 탑부스트(Foxy 30TB) + 가벼운 OD 추정',
    pickup: 'Position 3: Both Humbuckers',
    tags: ['crunch', 'j-pop', 'indie-rock'],
    chain: [
      { cat: 'DST', model: 'Timmy OD', active: true, params: { Gain: 30, Volume: 65, Bass: 50, Middle: 50, Treble: 55, Mode: 'II' } },
      { cat: 'AMP', model: 'Foxy 30TB', active: true, params: { Gain: 42, 'Tone Cut': 40, Volume: 65, Bass: 50, Treble: 60, Char: 'Hot' } },
      cab('FOXY 2'),
      geq1(-4, 0, 4, 4, 2),
      dly('Analog', 15, 22, 320),
      { cat: 'RVB', model: 'Plate', active: true, params: { Mix: 18, Decay: 40, 'High Damp': 50, Trail: true } },
    ],
  },
  {
    artist: 'Official髭男dism',
    names: ['Official髭男dism', 'Official HIGE DANdism', 'Official Hige Dandism', 'ヒゲダン', '히게단', '오피셜히게단디즘', '오피셜 히게단디즘', '髭男'],
    style: 'J-Pop Rock',
    gear: '小笹大輔 — Marshall 1959SLP·VOX AC30·Hiwatt DR103, Les Paul·Strat, JHS AT+·Zendrive, Strymon 딜레이 (Equipboard)',
    pickup: 'Position 1: Full Bridge',
    tags: ['crunch', 'j-pop', 'lead'],
    chain: [
      { cat: 'DST', model: 'Timmy OD', active: true, params: { Gain: 45, Volume: 68, Bass: 48, Middle: 55, Treble: 55, Mode: 'II' } },
      amp('UK SLP', 55, 58, 65, 50, 62, 58),
      { cat: 'NS', model: 'Gate 1', active: true, params: { Threshold: 25 } },
      cab('UK TD'),
      geq1(-4, 0, 6, 6, 0),
      dly('Digital Delay S', 20, 25, 420),
      rvb('Hall', 18, 25, 45),
    ],
  },
  {
    artist: '서태지와 아이들',
    names: ['서태지와 아이들', '서태지와아이들', 'Seo Taiji and Boys', 'Seo Taiji & Boys'],
    style: '90s Rock',
    gear: '4집 녹음 기타 장비 자료를 찾지 못함 → 90년대 LA 하드록 세션식 Marshall JCM800 + 부스트(PRE, 하이라이트용 OFF) 추정',
    pickup: 'Position 1: Full Bridge',
    tags: ['crunch', 'k-rock', '90s'],
    chain: [
      { cat: 'BOOST', model: 'Boost', active: false, params: { Volume: 70, '+3dB': true, Bright: false } },
      amp('UK 800', 68, 55, 65, 55, 62, 58),
      { cat: 'NS', model: 'Gate 1', active: true, params: { Threshold: 40 } },
      cab('UK LD'),
      rvb('Room', 8, 20, 25),
    ],
  },
];

// 비교용 이름: 대소문자·띄어쓰기·문장부호(, . · & ' - _ !) 무시, 전각 → 반각
const key = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s,.·・&'’\-_!]/g, '');
const INDEX = new Map(LIST.flatMap(t => t.names.map(n => [key(n), t])));

window.ArtistTones = {
  list: LIST,
  // 이름 후보 중 하나라도 표에 있으면 그 밴드 톤 (없으면 null)
  find(names) {
    for (const n of [].concat(names)) { const t = n && INDEX.get(key(n)); if (t) return t; }
    return null;
  },
};
})();

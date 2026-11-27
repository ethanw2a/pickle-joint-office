/*!
 * 치이카와 합동 피클 비서실 — 마스코트 SVG 모음
 * 모든 캐릭터는 이 프로젝트를 위해 직접 그린 오리지널 SVG입니다.
 * (치이카와/하치와레/우사기 느낌의 둥글둥글한 '감성'만 참고했어요)
 */
(function (global) {
  'use strict';

  var INK = '#5A4638';

  var CHARACTERS = [
    { id: 'mochi',   name: '모찌',   kind: '포동 고양이',  bg: '#FFE7EF', accent: '#FF9EBB' },
    { id: 'bora',    name: '보라',   kind: '파란 후드',    bg: '#E2F1FF', accent: '#6FC4F2' },
    { id: 'tori',    name: '토리',   kind: '노란 토끼',    bg: '#FFF5C7', accent: '#F2C64B' },
    { id: 'pudding', name: '푸딩',   kind: '곰돌이',       bg: '#F7EADA', accent: '#D8A66B' },
    { id: 'pickle',  name: '피클',   kind: '아삭 오이지',  bg: '#E7F4D1', accent: '#7FA94B' }
  ];

  function blush(x1, x2, y, rx, ry) {
    return '<ellipse cx="' + x1 + '" cy="' + y + '" rx="' + (rx || 9) + '" ry="' + (ry || 5.4) + '" fill="#FFB3C6" opacity=".72"/>' +
           '<ellipse cx="' + x2 + '" cy="' + y + '" rx="' + (rx || 9) + '" ry="' + (ry || 5.4) + '" fill="#FFB3C6" opacity=".72"/>';
  }

  function eyes(x1, x2, y, rx, ry) {
    rx = rx || 4.4; ry = ry || 5.6;
    return '<g class="m-eyes">' +
      '<ellipse cx="' + x1 + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + INK + '"/>' +
      '<ellipse cx="' + x2 + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + INK + '"/>' +
      '<circle cx="' + (x1 + 1.4) + '" cy="' + (y - 1.9) + '" r="1.5" fill="#FFFFFF"/>' +
      '<circle cx="' + (x2 + 1.4) + '" cy="' + (y - 1.9) + '" r="1.5" fill="#FFFFFF"/>' +
      '</g>';
  }

  function paws(c1, c2, y, fill) {
    fill = fill || '#FFFDF8';
    return '<ellipse class="m-paw" cx="' + c1 + '" cy="' + y + '" rx="10" ry="7" fill="' + fill + '" stroke="' + INK + '" stroke-width="3"/>' +
           '<ellipse class="m-paw" cx="' + c2 + '" cy="' + y + '" rx="10" ry="7" fill="' + fill + '" stroke="' + INK + '" stroke-width="3"/>';
  }

  function catMouth(x, y, w) {
    w = w || 8;
    return '<path class="m-mouth" d="M' + (x - w) + ' ' + y + ' q' + (w / 2) + ' 5.5 ' + w + ' 0 q' + (w / 2) + ' 5.5 ' + w + ' 0" ' +
      'fill="none" stroke="' + INK + '" stroke-width="2.4" stroke-linecap="round"/>';
  }

  var ART = {
    /* ── 모찌: 포동포동 흰 고양이 ───────────────────────────── */
    mochi:
      '<path class="m-tail" d="M97 96 q13 1 11 10 q-1 7 -9 5" fill="none" stroke="' + INK + '" stroke-width="10" stroke-linecap="round"/>' +
      '<path d="M97 96 q13 1 11 10 q-1 7 -9 5" fill="none" stroke="#FFFDF8" stroke-width="5" stroke-linecap="round"/>' +
      '<path class="ear-l" d="M26 46 C20 24 26 13 37 16 C46 19 51 30 49 41 Z" fill="#FFFDF8" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M32 42 C28 27 32 20 38 22 C44 24 46 32 45 40 Z" fill="#FFC7D6"/>' +
      '<path class="ear-r" d="M94 46 C100 24 94 13 83 16 C74 19 69 30 71 41 Z" fill="#FFFDF8" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M88 42 C92 27 88 20 82 22 C76 24 74 32 75 40 Z" fill="#FFC7D6"/>' +
      '<ellipse class="m-head" cx="60" cy="68" rx="42" ry="36" fill="#FFFDF8" stroke="' + INK + '" stroke-width="3"/>' +
      '<g stroke="#DCC8B8" stroke-width="2" stroke-linecap="round">' +
        '<path d="M24 69 l-11 -3"/><path d="M24 76 l-12 1"/><path d="M96 69 l11 -3"/><path d="M96 76 l12 1"/>' +
      '</g>' +
      eyes(46, 74, 64) +
      blush(31, 89, 77) +
      '<path d="M56 71 h8 l-4 4.2 z" fill="#FF9EBB" stroke="' + INK + '" stroke-width="1.4" stroke-linejoin="round"/>' +
      catMouth(60, 79) +
      paws(45, 75, 104),

    /* ── 보라: 파란 후드를 쓴 말랑이 ────────────────────────── */
    bora:
      '<path class="m-tail" d="M23 97 q-14 -1 -12 -9" fill="none" stroke="' + INK + '" stroke-width="10" stroke-linecap="round"/>' +
      '<path d="M23 97 q-14 -1 -12 -9" fill="none" stroke="#A9DAFF" stroke-width="5" stroke-linecap="round"/>' +
      '<ellipse class="ear-l" cx="34" cy="29" rx="13" ry="15" transform="rotate(-18 34 29)" fill="#A9DAFF" stroke="' + INK + '" stroke-width="3"/>' +
      '<ellipse class="ear-r" cx="86" cy="29" rx="13" ry="15" transform="rotate(18 86 29)" fill="#A9DAFF" stroke="' + INK + '" stroke-width="3"/>' +
      '<ellipse class="m-head" cx="60" cy="70" rx="39" ry="35" fill="#FFFDF8" stroke="' + INK + '" stroke-width="3"/>' +
      '<path class="m-hood" d="M19 62 C17 31 36 15 60 15 C84 15 103 31 101 62 C101 71 92 73 87 64 C81 54 72 49 60 49 C48 49 39 54 33 64 C28 73 19 71 19 62 Z" ' +
        'fill="#A9DAFF" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M27 46 l-2 11 M34 41 l-2 11 M93 46 l2 11 M86 41 l2 11" stroke="#74BEEE" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M40 26 q20 -8 40 0" stroke="#D6EEFF" stroke-width="3.4" fill="none" stroke-linecap="round" opacity=".9"/>' +
      '<path d="M33 64 C39 54 48 49 60 49 C72 49 81 54 87 64" fill="none" stroke="#D6EEFF" stroke-width="4" stroke-linecap="round"/>' +
      eyes(46, 74, 70) +
      blush(31, 89, 81) +
      '<path d="M56.5 80 h7 l-3.5 4 z" fill="#FF9EBB" stroke="' + INK + '" stroke-width="1.3" stroke-linejoin="round"/>' +
      catMouth(60, 87, 7) +
      paws(44, 76, 105, '#FFFDF8'),

    /* ── 토리: 노란 토끼 ─────────────────────────────────────── */
    tori:
      '<rect class="ear-l" x="43" y="3" width="15" height="41" rx="7.5" transform="rotate(-9 50.5 23.5)" fill="#FFF3D0" stroke="' + INK + '" stroke-width="3"/>' +
      '<rect x="46.5" y="8" width="8.5" height="29" rx="4.2" transform="rotate(-9 50.5 23.5)" fill="#FFC0D3"/>' +
      '<rect class="ear-r" x="62" y="3" width="15" height="41" rx="7.5" transform="rotate(9 69.5 23.5)" fill="#FFF3D0" stroke="' + INK + '" stroke-width="3"/>' +
      '<rect x="65" y="8" width="8.5" height="29" rx="4.2" transform="rotate(9 69.5 23.5)" fill="#FFC0D3"/>' +
      '<ellipse class="m-head" cx="60" cy="74" rx="39" ry="33" fill="#FFF3D0" stroke="' + INK + '" stroke-width="3"/>' +
      eyes(45, 75, 71) +
      blush(30, 90, 83, 9.5, 5.6) +
      '<path d="M57 79 h6 l-3 4 z" fill="#FF9EBB" stroke="' + INK + '" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<path class="m-mouth" d="M60 83 v4 M60 87 q-5 4 -8 0 M60 87 q5 4 8 0" fill="none" stroke="' + INK + '" stroke-width="2.3" stroke-linecap="round"/>' +
      paws(43, 77, 105, '#FFF3D0'),

    /* ── 푸딩: 곰돌이 ───────────────────────────────────────── */
    pudding:
      '<circle class="ear-l" cx="33" cy="36" r="13.5" fill="#F3DEC2" stroke="' + INK + '" stroke-width="3"/>' +
      '<circle cx="33" cy="37" r="7" fill="#E7C9A3"/>' +
      '<circle class="ear-r" cx="87" cy="36" r="13.5" fill="#F3DEC2" stroke="' + INK + '" stroke-width="3"/>' +
      '<circle cx="87" cy="37" r="7" fill="#E7C9A3"/>' +
      '<ellipse class="m-head" cx="60" cy="72" rx="40" ry="34" fill="#F9EBD8" stroke="' + INK + '" stroke-width="3"/>' +
      eyes(44, 76, 68) +
      blush(29, 91, 79, 8.5, 5) +
      '<ellipse cx="60" cy="85" rx="17" ry="11" fill="#FFF9F0"/>' +
      '<ellipse cx="60" cy="79" rx="5.4" ry="4.2" fill="' + INK + '"/>' +
      '<path class="m-mouth" d="M60 83.5 v4 M60 87.5 q-5.5 4 -8.5 -1 M60 87.5 q5.5 4 8.5 -1" fill="none" stroke="' + INK + '" stroke-width="2.3" stroke-linecap="round"/>' +
      paws(42, 78, 105, '#F9EBD8'),

    /* ── 피클: 아삭한 오이지 ────────────────────────────────── */
    pickle:
      '<path d="M60 16 C57 4 45 1 37 7 C45 14 53 16 60 16 Z" fill="#9DC96A" stroke="#5F7F33" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M60 17 v-6" stroke="#5F7F33" stroke-width="4" stroke-linecap="round"/>' +
      '<path class="m-head" d="M60 15 C87 15 100 37 100 65 C100 93 84 111 60 111 C36 111 20 93 20 65 C20 37 33 15 60 15 Z" ' +
        'fill="#CCE59D" stroke="#5F7F33" stroke-width="3" stroke-linejoin="round"/>' +
      '<g fill="#B3D47F">' +
        '<ellipse cx="37" cy="46" rx="5" ry="4" transform="rotate(-18 37 46)"/>' +
        '<ellipse cx="85" cy="55" rx="5.5" ry="4" transform="rotate(20 85 55)"/>' +
        '<ellipse cx="74" cy="31" rx="4" ry="3.2" transform="rotate(12 74 31)"/>' +
        '<ellipse cx="30" cy="74" rx="4.4" ry="3.6" transform="rotate(8 30 74)"/>' +
        '<ellipse cx="88" cy="84" rx="4.2" ry="3.4" transform="rotate(-14 88 84)"/>' +
      '</g>' +
      '<g fill="#93B85C"><circle cx="37" cy="46" r="1.1"/><circle cx="85" cy="55" r="1.2"/><circle cx="74" cy="31" r=".9"/><circle cx="30" cy="74" r="1"/><circle cx="88" cy="84" r="1"/></g>' +
      eyes(45, 75, 68) +
      blush(31, 89, 80, 8.5, 5) +
      '<path class="m-mouth" d="M54 82 q6 7 12 0" fill="none" stroke="' + INK + '" stroke-width="2.4" stroke-linecap="round"/>' +
      '<ellipse class="m-paw" cx="42" cy="106" rx="9" ry="6" fill="#CCE59D" stroke="#5F7F33" stroke-width="2.6"/>' +
      '<ellipse class="m-paw" cx="78" cy="106" rx="9" ry="6" fill="#CCE59D" stroke="#5F7F33" stroke-width="2.6"/>'
  };

  function find(id) {
    for (var i = 0; i < CHARACTERS.length; i++) {
      if (CHARACTERS[i].id === id) return CHARACTERS[i];
    }
    return CHARACTERS[0];
  }

  /**
   * 마스코트 SVG 한 개를 문자열로 돌려줍니다.
   * opts: { className, title, animated (기본 true) }
   */
  function svg(id, opts) {
    opts = opts || {};
    var ch = find(id);
    var cls = 'mascot mascot-' + ch.id;
    if (opts.className) cls += ' ' + opts.className;
    if (opts.animated === false) cls += ' is-static';
    var label = opts.title || (ch.name + ' (' + ch.kind + ')');
    return '<svg class="' + cls + '" viewBox="0 0 120 124" role="img" aria-label="' + label + '">' +
      '<g class="m-body">' + ART[ch.id] + '</g></svg>';
  }

  function avatar(id, opts) {
    opts = opts || {};
    var ch = find(id);
    var size = opts.size || 'md';
    return '<span class="avatar avatar-' + size + '" style="--avatar-bg:' + ch.bg + '">' + svg(id, { animated: false }) + '</span>';
  }

  global.JointOfficeMascots = {
    characters: CHARACTERS,
    get: find,
    svg: svg,
    avatar: avatar,
    names: CHARACTERS.map(function (c) { return c.name; })
  };
})(window);

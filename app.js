/*!
 * 치이카와 합동 피클 비서실 — 앱 로직
 */
(function () {
  'use strict';

  var CFG = window.JOINT_OFFICE_CONFIG || {};
  var M = window.JointOfficeMascots;
  var Store = window.JointOfficeStore;
  var C = window.JointOfficeCrypto;
  var Finance = window.JointOfficeFinance;

  var LS = {
    me: 'pickle-office:me',
    room: 'pickle-office:room',
    provider: 'pickle-office:provider',
    supabase: 'pickle-office:supabase',
    firebase: 'pickle-office:firebase',
    roomName: 'pickle-office:room-name:',
    roomKey: 'pickle-office:room-key:',
    seeded: 'pickle-office:seeded:',
    lockPrompted: 'pickle-office:lock-prompted:'
  };

  var STATUSES = [
    { id: 'working', label: '근무 중', emoji: '🖥️', color: '#C9F2DF' },
    { id: 'coffee', label: '커피 타임', emoji: '☕', color: '#FFF3B8' },
    { id: 'errand', label: '심부름 중', emoji: '🏃', color: '#FFD9E2' },
    { id: 'meeting', label: '회의 중', emoji: '📎', color: '#DCEBFF' },
    { id: 'away', label: '자리 비움', emoji: '🌙', color: '#EDE3FF' }
  ];

  var TAGS = [
    { id: 'schedule', label: '#일정', color: '#FFD9E2' },
    { id: 'errand', label: '#심부름', color: '#FFF3B8' },
    { id: 'notice', label: '#공지', color: '#DCEBFF' },
    { id: 'chat', label: '#수다', color: '#D6F5E6' }
  ];

  var NOTE_COLORS = ['#FFF3B8', '#FFDDE7', '#D8F5E7', '#DBECFF', '#EFE6FF'];
  var QUICK_CHATS = ['화이팅! 💪', '커피 한 잔 어때요? ☕', '오늘도 수고 많았어요 🍀', '확인했어요! ✅', '고마워요 💕', '잠깐 쉬어 가요 ~'];
  var SPEECHES = ['오늘도 화이팅이에요!', '커피 타임은 언제나 옳아요 ☕', '다 같이 힘내 봐요 ~', '초대 링크로 친구 피클을 불러 보세요!', '포스트잇에 할 일을 붙여 봐요 📌'];
  var ONLINE_MS = 3 * 60 * 1000;

  var state = {
    room: '',
    roomName: '',
    roomNameDirty: false,
    items: {},
    me: null,
    store: null,
    conn: { state: 'demo', provider: 'local', message: '' },
    noteFilter: { status: 'all', tag: 'all' },
    selectedTag: 'schedule',
    pendingTag: null,
    speechIndex: 0,
    heartbeat: null,
    messageTimer: null,
    key: null,
    roomKey: '',
    lockMode: 'unlock',
    autoUnlockTried: false,
    roomLocked: false,
    plain: {},
    plainCache: {},
    tab: 'office',
    itemsLoaded: false,
    decryptWarned: false,
    finance: null
  };

  /* ─────────────────────────── 작은 도구들 ─────────────────────────── */

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function newId(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function readJSON(key) {
    try { return JSON.parse(window.localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }

  function writeJSON(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 공간 부족 */ }
  }

  function timeAgo(ts) {
    if (!ts) return '';
    var diff = Date.now() - ts;
    if (diff < 0) diff = 0;
    if (diff < 60000) return '방금';
    if (diff < 3600000) return Math.floor(diff / 60000) + '분 전';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '시간 전';
    if (diff < 172800000) return '어제';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }

  function clockTime(ts) {
    var d = new Date(ts || Date.now());
    var h = d.getHours();
    var m = d.getMinutes();
    var ampm = h < 12 ? '오전' : '오후';
    var hh = h % 12;
    if (hh === 0) hh = 12;
    return ampm + ' ' + hh + ':' + (m < 10 ? '0' : '') + m;
  }

  function statusOf(id) {
    for (var i = 0; i < STATUSES.length; i++) if (STATUSES[i].id === id) return STATUSES[i];
    return STATUSES[0];
  }

  function tagOf(id) {
    for (var i = 0; i < TAGS.length; i++) if (TAGS[i].id === id) return TAGS[i];
    return TAGS[0];
  }

  function tintFor(seed) {
    var total = 0;
    for (var i = 0; i < seed.length; i++) total += seed.charCodeAt(i);
    return NOTE_COLORS[total % NOTE_COLORS.length];
  }

  function tiltFor(seed) {
    var total = 0;
    for (var i = 0; i < seed.length; i++) total += seed.charCodeAt(i) * (i + 1);
    return ((total % 5) - 2) * 0.6;
  }

  function toast(message, tone) {
    var host = $('toasts');
    if (!host) return;
    var item = document.createElement('div');
    item.className = 'toast' + (tone ? ' toast-' + tone : '');
    item.textContent = message;
    host.appendChild(item);
    window.setTimeout(function () { item.classList.add('is-out'); }, 2800);
    window.setTimeout(function () { if (item.parentNode) item.parentNode.removeChild(item); }, 3400);
  }

  function copyText(text) {
    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(area);
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(fallback);
    }
    return Promise.resolve(fallback());
  }

  /* ─────────────────────────── 내 정보 & 방 ─────────────────────────── */

  function loadMe() {
    var me = readJSON(LS.me);
    if (!me || !me.id || !me.name) return null;
    if (!M.get(me.char)) me.char = 'mochi';
    if (!me.status) me.status = 'working';
    if (typeof me.message !== 'string') me.message = '';
    return me;
  }

  function persistMe() {
    if (state.me) writeJSON(LS.me, state.me);
  }

  function resolveRoom() {
    var params = new URLSearchParams(window.location.search);
    var fromUrl = params.get('room');
    var room = fromUrl ? Store.sanitizeRoom(fromUrl) : '';
    if (!room) room = Store.sanitizeRoom(window.localStorage.getItem(LS.room) || '');
    if (!room) room = Store.sanitizeRoom(CFG.defaultRoom || '');
    if (!room) room = 'chii-house';
    return room;
  }

  function inviteLink() {
    var url = new URL(window.location.href);
    url.search = '?room=' + encodeURIComponent(state.room);
    url.hash = '';
    return url.toString();
  }

  function defaultRoomName(roomId) {
    if (roomId === 'chii-house') return '치이네 비서실';
    return roomId.replace(/-/g, ' ');
  }

  /* 방 정보 항목의 id. pickle_items 의 pk 는 id 하나뿐이라 방마다 다른 id 를 쓴다.
   * (chii-house 는 예전부터 쓰던 id 'room' 을 그대로 쓴다.) */
  function roomItemId() {
    return state.room === 'chii-house' ? 'room' : 'room:' + state.room;
  }

  /* ── 방 키(x-room-key) ────────────────────────────────────────
   * Supabase RLS 는 요청 헤더 x-room-key 의 SHA-256 해시가 room_keys 와
   * 일치하는 방만 읽고 쓸 수 있게 한다. 키는 공개 소스에 두지 않고
   * 이 브라우저의 localStorage 에만 기억한다. */

  function savedRoomKey(roomId) {
    try { return window.localStorage.getItem(LS.roomKey + roomId) || ''; } catch (e) { return ''; }
  }

  function rememberRoomKey(roomId, key) {
    try { window.localStorage.setItem(LS.roomKey + roomId, key); } catch (e) { /* noop */ }
  }

  function forgetRoomKey(roomId) {
    try { window.localStorage.removeItem(LS.roomKey + roomId); } catch (e) { /* noop */ }
  }

  function needsRoomKey() {
    return activeBackend().type === 'supabase';
  }

  function activeSupabaseConfig() {
    var saved = Store.normalizeSupabaseConfig(readJSON(LS.supabase));
    if (Store.isSupabaseConfigured(saved)) return saved;
    var cfg = Store.normalizeSupabaseConfig(CFG.supabase || {});
    if (Store.isSupabaseConfigured(cfg)) return cfg;
    return null;
  }

  function activeFirebaseConfig() {
    var saved = readJSON(LS.firebase);
    if (Store.isFirebaseConfigured(saved)) return saved;
    var cfg = CFG.firebase || {};
    if (Store.isFirebaseConfigured(cfg)) return cfg;
    return null;
  }

  function isDemoForced() {
    return window.localStorage.getItem(LS.provider) === 'demo';
  }

  function activeBackend() {
    if (isDemoForced()) return { type: 'local' };
    var supabase = activeSupabaseConfig();
    if (supabase) return { type: 'supabase', config: supabase };
    var firebase = activeFirebaseConfig();
    if (firebase) return { type: 'firebase', config: firebase };
    return { type: 'local' };
  }

  /* ─────────────────────────── 연결 ─────────────────────────── */

  function setConn(next) {
    state.conn = next;
    var badge = $('connBadge');
    var label = $('connLabel');
    if (!badge || !label) return;

    badge.className = 'conn-badge state-' + next.state;
    if (next.state === 'connected') {
      label.textContent = '실시간 연결됨';
      badge.title = (next.provider === 'supabase' ? 'Supabase · ' : 'Firebase · ') + (next.detail || '') + ' · 눌러서 설정';
    } else if (next.state === 'connecting') {
      label.textContent = '연결 중…';
      badge.title = '실시간 DB에 연결하는 중이에요';
    } else if (next.state === 'offline') {
      label.textContent = '재연결 중…';
      badge.title = next.message || '연결이 끊겨 다시 연결하는 중';

    } else if (next.state === 'error') {
      label.textContent = '연결 오류';
      badge.title = next.message || '연결에 문제가 있어요';
    } else if (next.state === 'fallback') {
      label.textContent = '데모 모드 (연결 실패)';
      badge.title = next.message || '실시간 DB 연결에 실패해 데모로 열었어요';
    } else {
      label.textContent = '데모 모드';
      badge.title = '이 브라우저에만 저장돼요 · 눌러서 실시간 DB 연결';
    }

    var heroState = $('heroRoomState');
    if (heroState) {
      heroState.textContent = next.state === 'connected'
        ? (next.provider === 'supabase' ? 'Supabase로 실시간 동기화 중' : 'Firebase로 실시간 동기화 중')
        : (next.state === 'connecting' ? '실시간 연결 준비 중…' : '데모 모드로 놀아보는 중');
    }
  }

  function connect() {
    if (state.store) {
      try { state.store.stop(); } catch (e) { /* noop */ }
      state.store = null;
    }

    var backend = activeBackend();
    var store;
    if (backend.type === 'supabase') {
      setConn({ state: 'connecting', provider: 'supabase', message: 'Supabase에 연결하는 중…' });
      if (!state.roomKey) {
        // 방 키가 없으면 RLS 가 아무 행도 돌려주지 않는다 → 키 화면을 먼저 띄운다.
        if (needsRoomKey()) {
          showLockScreen('key');
          return Promise.resolve();
        }
      }
      store = Store.createSupabaseStore(state.room, Object.assign({}, backend.config, { roomKey: state.roomKey || '' }));
    } else if (backend.type === 'firebase') {
      setConn({ state: 'connecting', provider: 'firebase', message: 'Firebase에 연결하는 중…' });
      store = Store.createFirebaseStore(state.room, backend.config);
    } else {
      setConn({ state: 'demo', provider: 'local', message: '이 브라우저에만 저장되는 데모 모드예요.' });
      store = Store.createLocalStore(state.room);
    }
    state.store = store;

    return store.start(handleItems, function (status) {
      if (state.store !== store) return;
      setConn(status);
    }).catch(function (err) {
      if (state.store !== store) return null;
      try { store.stop(); } catch (e) { /* noop */ }
      var local = Store.createLocalStore(state.room);
      state.store = local;
      var message = err && err.message ? err.message : '실시간 DB에 연결하지 못했어요.';
      toast('실시간 연결에 실패해 데모 모드로 열었어요.', 'warn');
      return local.start(handleItems, function () {
        setConn({ state: 'fallback', provider: 'local', message: message });
      });
    });
  }

  /* ─────────────────────────── 데이터 처리 ─────────────────────────── */

  function handleItems(items) {
    state.items = items || {};
    state.itemsLoaded = true;
    var rid = roomItemId();
    if (rid !== 'room' && state.items[rid] && !state.items.room) state.items.room = state.items[rid];
    var roomItem = state.items.room;
    state.roomLocked = !!(roomItem && roomItem.locked);
    if (roomItem && roomItem.name) {
      state.roomName = roomItem.name;
      try { window.localStorage.setItem(LS.roomName + state.room, roomItem.name); } catch (e) { /* noop */ }
    } else {
      var saved = window.localStorage.getItem(LS.roomName + state.room);
      state.roomName = saved || defaultRoomName(state.room);
    }

    maybeSeed();
    ensureMyPresence(false);

    if (state.roomLocked && !state.key) {
      if (state.roomKey && !state.autoUnlockTried) {
        // 방 키와 방 비밀번호가 같으면(치이네 방) 방 키로 바로 잠금을 푼다.
        state.autoUnlockTried = true;
        tryAutoUnlock();
        renderAll();
        return;
      }
      showLockScreen('unlock');
      renderAll();
      return;
    }
    hideLockScreen();
    renderAll();
    if (state.key) decryptAll(state.items).then(function () { renderAll(); });
  }

  function members() {
    var out = [];
    var keys = Object.keys(state.items);
    for (var i = 0; i < keys.length; i++) {
      var item = state.items[keys[i]];
      if (item && item.kind === 'member') out.push(item);
    }
    return out;
  }

  function notes() {
    var out = [];
    var keys = Object.keys(state.items);
    for (var i = 0; i < keys.length; i++) {
      var raw = state.items[keys[i]];
      if (!raw || raw.kind !== 'note') continue;
      var item = plainOf(raw);
      if (!item || item._locked) continue;
      out.push(item);
    }
    out.sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return out;
  }

  function chats() {
    var out = [];
    var keys = Object.keys(state.items);
    for (var i = 0; i < keys.length; i++) {
      var raw = state.items[keys[i]];
      if (!raw || raw.kind !== 'chat') continue;
      var item = plainOf(raw);
      if (!item || item._locked) continue;
      out.push(item);
    }
    out.sort(function (a, b) {
      var d = (a.createdAt || 0) - (b.createdAt || 0);
      if (d !== 0) return d;
      return String(a.id) < String(b.id) ? -1 : 1;
    });
    if (out.length > 120) out = out.slice(out.length - 120);
    return out;
  }

  function myMemberId() { return state.me ? 'm-' + state.me.id : ''; }

  function presenceData() {
    return {
      id: myMemberId(),
      kind: 'member',
      uid: state.me.id,
      name: state.me.name,
      char: state.me.char,
      status: state.me.status || 'working',
      message: state.me.message || '',
      updatedAt: Date.now()
    };
  }

  function ensureMyPresence(force) {
    if (!state.me || !state.store) return;
    var current = state.items[myMemberId()];
    var want = presenceData();
    var changed = !current ||
      current.name !== want.name ||
      current.char !== want.char ||
      current.status !== want.status ||
      (current.message || '') !== want.message;
    if (force || changed) {
      state.store.put(want).catch(function (err) {
        // 연결이 막 시작된 순간(클라이언트 생성 전)의 요청은 조용히 넘어간다.
        if (err && err.message === '아직 연결되지 않았어요.') return;
        toast(err && err.message ? err.message : '내 상태를 저장하지 못했어요.', 'warn');
      });
    }
  }

  function ensureRoomItem() {
    if (!state.store) return;
    if (!state.itemsLoaded) return;
    if (state.items.room) return;
    if (state.conn.state === 'connecting') return;
    state.store.put({
      id: roomItemId(),
      kind: 'room',
      name: state.roomName || defaultRoomName(state.room),
      createdAt: Date.now()
    }).catch(function () { /* noop */ });
  }

  /* ─────────────────────────── 방 잠금 & 암호화 ─────────────────────────── */

  var ENCRYPTED_KINDS = { ledger: true, asset: true, note: true, chat: true };

  function kindNeedsEncryption(kind) { return !!ENCRYPTED_KINDS[kind]; }

  function stampFor(raw) {
    return String((raw && raw.iv) || '') + '|' + String((raw && raw.ct) || '').slice(-32);
  }

  function plainPayload(item) {
    var copy = Object.assign({}, item);
    delete copy.enc;
    delete copy.iv;
    delete copy.ct;
    delete copy.v;
    return copy;
  }

  function plainOf(item) {
    if (!item) return null;
    if (!item.enc) return item;
    var cached = state.plain[item.id];
    if (cached) return cached;
    return { id: item.id, kind: item.kind, _locked: true, updatedAt: item.updatedAt };
  }

  function decryptedList(kind) {
    var out = [];
    Object.keys(state.items).forEach(function (id) {
      var raw = state.items[id];
      if (!raw || raw.kind !== kind) return;
      var item = plainOf(raw);
      if (item && !item._locked) out.push(item);
    });
    return out;
  }

  /** 방이 잠겨 있으면 내용을 암호화해서 저장하고, 열려 있으면 그대로 저장해요. */
  function saveItem(item) {
    if (!state.store) return Promise.reject(new Error('아직 연결되지 않았어요.'));
    if (!state.key || !kindNeedsEncryption(item.kind)) return state.store.put(item);
    var plain = plainPayload(item);
    return C.encryptJSON(state.key, plain).then(function (payload) {
      var row = {
        id: item.id,
        kind: item.kind,
        enc: true,
        v: 1,
        iv: payload.iv,
        ct: payload.ct,
        updatedAt: Date.now()
      };
      return state.store.put(row).then(function () {
        state.plain[item.id] = plain;
        state.plainCache[item.id] = { stamp: stampFor(row), value: plain };
        return plain;
      });
    });
  }

  function removeItem(id) {
    if (!state.store) return Promise.reject(new Error('아직 연결되지 않았어요.'));
    delete state.plain[id];
    delete state.plainCache[id];
    return state.store.remove(id);
  }

  function decryptAll(items) {
    if (!state.key) return Promise.resolve();
    var jobs = [];
    var failed = 0;
    Object.keys(items || {}).forEach(function (id) {
      var raw = items[id];
      if (!raw || !raw.enc) return;
      var stamp = stampFor(raw);
      var cached = state.plainCache[id];
      if (cached && cached.stamp === stamp) { state.plain[id] = cached.value; return; }
      jobs.push(C.decryptJSON(state.key, raw).then(function (value) {
        if (!value || typeof value !== 'object') return;
        value.id = id;
        value.kind = raw.kind;
        state.plainCache[id] = { stamp: stamp, value: value };
        state.plain[id] = value;
      }).catch(function () {
        failed += 1;
        delete state.plain[id];
        delete state.plainCache[id];
      }));
    });
    if (!jobs.length) return Promise.resolve();
    return Promise.all(jobs).then(function () {
      if (failed && !state.decryptWarned) {
        state.decryptWarned = true;
        toast('비밀번호가 바뀐 것 같아요. 잠금을 다시 풀어 주세요 🔒', 'warn');
      }
    });
  }

  function setLockError(message) {
    var box = $('lockError');
    if (!box) return;
    box.textContent = message || '';
    box.hidden = !message;
    if (message) {
      var card = document.querySelector('#lockScreen .lock-card');
      if (card) {
        card.classList.remove('is-shake');
        void card.offsetWidth;
        card.classList.add('is-shake');
      }
    }
  }

  var LOCK_TEXT = {
    key: {
      kicker: '🔐 방 키 확인',
      title: '방 키를 넣어 주세요',
      sub: '이 방의 데이터는 방 키를 아는 사람만 읽고 쓸 수 있어요. 입력한 키는 이 브라우저에만 기억돼요.',
      label: '방 키 (방 비밀번호)',
      placeholder: '방 키',
      submit: '🔓 확인하고 들어가기',
      foot: '방 키를 모르면 방에 들어갈 수 없어요. 방을 만든 사람에게 물어보세요.'
    },
    unlock: {
      kicker: '🔒 부부 전용 비서실',
      title: '비밀번호를 넣어 주세요',
      sub: '우리 둘만 보는 방이에요. 비밀번호는 이 기기에서만 쓰고, 서버에는 암호문만 저장돼요.',
      label: '방 비밀번호',
      placeholder: '비밀번호',
      submit: '🔓 잠금 해제',
      foot: '비밀번호를 잊으면 우리 둘도 열 수 없어요. 메모해 두세요 💗'
    }
  };

  function showLockScreen(mode) {
    var el = $('lockScreen');
    if (!el) return;
    var m = mode === 'key' ? 'key' : 'unlock';
    state.lockMode = m;
    el.dataset.mode = m;
    var text = LOCK_TEXT[m];
    var wasHidden = el.hidden;
    el.hidden = false;
    document.body.classList.add('is-locked');
    var setText = function (id, value) { var n = $(id); if (n) n.textContent = value; };
    setText('lockKicker', text.kicker);
    setText('lockTitle', text.title);
    setText('lockSub', text.sub);
    setText('lockFoot', text.foot);
    setText('lockPasswordLabel', text.label);
    setText('lockSubmitBtn', text.submit);
    var input = $('lockPassword');
    if (input) input.placeholder = text.placeholder;
    if (!wasHidden && el.dataset.shownMode === m) return;
    el.dataset.shownMode = m;
    var nameEl = $('lockRoomName');
    if (nameEl) nameEl.textContent = state.roomName || defaultRoomName(state.room);
    setLockError('');
    if (input) {
      input.value = '';
      window.setTimeout(function () { try { input.focus(); } catch (e) { /* noop */ } }, 150);
    }
  }

  function hideLockScreen() {
    var el = $('lockScreen');
    if (el) el.hidden = true;
    document.body.classList.remove('is-locked');
  }

  function renderLockState() {
    var chip = $('lockChip');
    var icon = $('lockChipIcon');
    var label = $('lockChipLabel');
    if (chip && icon && label) {
      if (state.roomLocked && state.key) {
        chip.hidden = false;
        chip.dataset.mode = 'lock';
        icon.textContent = '🔒';
        label.textContent = '잠그기';
        chip.title = '지금 방을 잠가요';
      } else if (!state.roomLocked) {
        chip.hidden = false;
        chip.dataset.mode = 'set';
        icon.textContent = '🔓';
        label.textContent = '잠금 설정';
        chip.title = '부부 전용 방 비밀번호를 설정해요';
      } else {
        chip.hidden = true;
      }
    }

    var note = $('lockSettingNote');
    if (note) {
      if (state.roomLocked && state.key) {
        note.textContent = '🔓 지금은 잠금이 풀린 상태예요. 「지금 잠그기」를 누르거나 이 탭을 닫으면 다시 비밀번호를 물어봐요.';
      } else {
        note.textContent = '이 방은 아직 열려 있어요. 비밀번호를 정하면 가계부·자산 내용과 새로 남기는 글이 암호화되어 저장되고, 서버에는 열쇠가 남지 않아요.';
      }
    }
    var setBtn = $('setPwBtn');
    if (setBtn) setBtn.hidden = !!state.roomLocked;
    var lockBtn = $('lockNowBtn');
    if (lockBtn) lockBtn.hidden = !(state.roomLocked && state.key);
    var changeBtn = $('changePwBtn');
    if (changeBtn) changeBtn.hidden = !(state.roomLocked && state.key);
  }

  /** 방 키를 서버에 확인하고, 맞으면 이 브라우저에 기억한 뒤 연결한다. */
  function submitRoomKey(keyValue) {
    var key = String(keyValue || '').trim();
    if (!key) { setLockError('방 키를 넣어 주세요.'); return Promise.resolve(false); }
    var cfg = activeSupabaseConfig();
    if (!cfg) { setLockError('Supabase 설정이 없어요.'); return Promise.resolve(false); }
    var btn = $('lockSubmitBtn');
    if (btn) { btn.disabled = true; btn.textContent = '확인 중…'; }
    return Store.checkRoomKey(state.room, cfg, key).then(function (ok) {
      if (btn) { btn.disabled = false; btn.textContent = LOCK_TEXT.key.submit; }
      if (!ok) {
        setLockError('방 키가 맞지 않아요. 다시 확인해 주세요.');
        return false;
      }
      rememberRoomKey(state.room, key);
      state.roomKey = key;
      state.autoUnlockTried = false;
      state.key = null;
      state.plain = {};
      state.plainCache = {};
      setLockError('');
      hideLockScreen();
      return startOnline().then(function () { return true; });
    }).catch(function (err) {
      if (btn) { btn.disabled = false; btn.textContent = LOCK_TEXT.key.submit; }
      setLockError(err && err.message ? err.message : '방 키를 확인하지 못했어요.');
      return false;
    });
  }

  /** 방이 E2E 잠금 상태이고 방 키가 곧 그 비밀번호면 자동으로 잠금을 푼다. */
  function tryAutoUnlock() {
    var room = state.items.room;
    if (!room || !room.locked || !state.roomKey) return Promise.resolve(false);
    if (!C || !C.supported()) return Promise.resolve(false);
    return C.unlockWithPassword(state.roomKey, room).then(function (key) {
      if (!key) {
        showLockScreen('unlock');
        renderAll();
        return false;
      }
      state.key = key;
      state.decryptWarned = false;
      setLockError('');
      hideLockScreen();
      return decryptAll(state.items).then(function () {
        renderAll();
        toast('잠금을 풀었어요 🔓', 'good');
        if (!state.me) openModal('onboardModal');
        return true;
      });
    });
  }

  function unlockWithPassword(password) {
    var room = state.items.room;
    if (!room || !room.locked) return Promise.resolve(true);
    if (!C || !C.supported()) {
      setLockError('이 브라우저에서는 암호화를 쓸 수 없어요. 다른 브라우저로 열어 주세요.');
      return Promise.resolve(false);
    }
    var btn = $('lockSubmitBtn');
    if (btn) { btn.disabled = true; btn.textContent = '확인 중…'; }
    return C.unlockWithPassword(password, room).then(function (key) {
      if (btn) { btn.disabled = false; btn.textContent = '🔓 잠금 해제'; }
      if (!key) {
        setLockError('비밀번호가 맞지 않아요. 다시 확인해 주세요.');
        return false;
      }
      state.key = key;
      setLockError('');
      hideLockScreen();
      state.decryptWarned = false;
      return decryptAll(state.items).then(function () {
        renderAll();
        toast('잠금을 풀었어요 🔓', 'good');
        if (!state.me) openModal('onboardModal');
        return true;
      });
    }).catch(function (err) {
      if (btn) { btn.disabled = false; btn.textContent = '🔓 잠금 해제'; }
      toast(err && err.message ? err.message : '잠금을 풀지 못했어요.', 'warn');
      return false;
    });
  }

  function lockNow(silent) {
    if (!state.roomLocked) { openSetLockModal('setup'); return; }
    state.key = null;
    state.plain = {};
    state.plainCache = {};
    if (state.finance && state.finance.reset) state.finance.reset();
    showLockScreen();
    renderAll();
    if (!silent) toast('방을 잠갔어요 🔒', '');
  }

  /** 이미 있는 평문/구 암호문(가계부·자산)을 새 열쇠로 다시 암호화 */
  function encryptExisting(newKey, oldKey) {
    var jobs = [];
    Object.keys(state.items).forEach(function (id) {
      var raw = state.items[id];
      if (!raw || (raw.kind !== 'ledger' && raw.kind !== 'asset')) return;
      var value = null;
      if (raw.enc) {
        if (!oldKey) return;
        var cached = state.plainCache[id];
        value = cached && cached.value ? cached.value : null;
        if (!value) return;
      } else {
        value = raw;
      }
      var plain = plainPayload(value);
      jobs.push(C.encryptJSON(newKey, plain).then(function (payload) {
        var row = { id: id, kind: raw.kind, enc: true, v: 1, iv: payload.iv, ct: payload.ct, updatedAt: Date.now() };
        return state.store.put(row).then(function () {
          state.plain[id] = plain;
          state.plainCache[id] = { stamp: stampFor(row), value: plain };
        });
      }));
    });
    return Promise.all(jobs);
  }

  function applyRoomLock(password) {
    var room = state.items.room || {};
    return C.createLock(password).then(function (lock) {
      state.key = lock.key;
      return encryptExisting(lock.key, null).then(function () {
        var next = Object.assign({}, room, {
          id: roomItemId(),
          kind: 'room',
          name: room.name || state.roomName || defaultRoomName(state.room),
          createdAt: room.createdAt || Date.now(),
          locked: true,
          salt: lock.salt,
          iterations: lock.iterations,
          verifier: lock.verifier,
          lockedAt: Date.now()
        });
        return state.store.put(next).then(function () {
          state.roomLocked = true;
          state.items.room = next;
          return decryptAll(state.items);
        });
      });
    });
  }

  function changeRoomPassword(oldPassword, newPassword) {
    var room = state.items.room;
    if (!room || !room.locked) return applyRoomLock(newPassword);
    return C.unlockWithPassword(oldPassword, room).then(function (oldKey) {
      if (!oldKey) throw new Error('지금 비밀번호가 맞지 않아요.');
      return C.createLock(newPassword).then(function (lock) {
        state.key = oldKey;
        return decryptAll(state.items).then(function () {
          return encryptExisting(lock.key, oldKey);
        }).then(function () {
          var next = Object.assign({}, room, {
            locked: true,
            salt: lock.salt,
            iterations: lock.iterations,
            verifier: lock.verifier,
            lockedAt: Date.now(),
            passwordChangedAt: Date.now()
          });
          return state.store.put(next).then(function () {
            state.key = lock.key;
            state.roomLocked = true;
            state.items.room = next;
            return decryptAll(state.items);
          });
        });
      });
    });
  }

  function rememberLockPrompt() {
    try { window.localStorage.setItem(LS.lockPrompted + state.room, '1'); } catch (e) { /* noop */ }
  }

  function openSetLockModal(mode) {
    var isChange = mode === 'change';
    var modal = $('setLockModal');
    if (!modal) return;
    modal.dataset.mode = isChange ? 'change' : 'setup';
    if (!C || !C.supported()) {
      toast('이 브라우저에서는 암호화를 쓸 수 없어요.', 'warn');
      return;
    }
    var title = $('setLockTitle');
    if (title) title.textContent = isChange ? '🔑 방 비밀번호 바꾸기' : '🔒 부부 전용 방 비밀번호를 설정해 주세요';
    var sub = $('setLockSub');
    if (sub) {
      sub.textContent = isChange
        ? '지금 비밀번호를 확인한 뒤 새 비밀번호로 다시 잠가요. 가계부·자산 내용은 새 열쇠로 다시 암호화돼요.'
        : '이 방은 부부 둘만 쓰는 공간이에요. 비밀번호를 정하면 가계부·자산 내용과 새로 남기는 글이 암호화되어 저장돼요. (종단간 암호화)';
    }
    var oldField = $('oldLockField');
    if (oldField) oldField.hidden = !isChange;
    var later = $('setLockLater');
    if (later) later.hidden = isChange;
    var submit = $('setLockSubmit');
    if (submit) submit.textContent = isChange ? '🔑 바꾸기' : '🔒 잠그기';
    ['setLockPw', 'setLockPw2', 'oldLockPw'].forEach(function (id) {
      var el = $(id);
      if (el) el.value = '';
    });
    openModal('setLockModal');
  }

  function submitSetLock() {
    var modal = $('setLockModal');
    var isChange = !!(modal && modal.dataset.mode === 'change');
    var pw = $('setLockPw') ? $('setLockPw').value : '';
    var pw2 = $('setLockPw2') ? $('setLockPw2').value : '';
    var oldPw = $('oldLockPw') ? $('oldLockPw').value : '';
    if (!pw || pw.length < 4) { toast('비밀번호는 4자 이상으로 정해 주세요 🔒', 'warn'); return; }
    if (pw !== pw2) { toast('비밀번호 확인이 서로 달라요. 다시 확인해 주세요.', 'warn'); return; }
    if (isChange && !oldPw) { toast('지금 비밀번호를 먼저 넣어 주세요.', 'warn'); return; }

    var btn = $('setLockSubmit');
    if (btn) { btn.disabled = true; btn.textContent = isChange ? '바꾸는 중…' : '잠그는 중…'; }
    var work = isChange ? changeRoomPassword(oldPw, pw) : applyRoomLock(pw);
    work.then(function () {
      if (btn) { btn.disabled = false; btn.textContent = isChange ? '🔑 바꾸기' : '🔒 잠그기'; }
      closeModal('setLockModal');
      rememberLockPrompt();
      renderAll();
      toast(isChange ? '비밀번호를 바꿨어요 🔑' : '방을 잠갔어요 🔒 이제 우리 둘만 열 수 있어요', 'good');
    }).catch(function (err) {
      if (btn) { btn.disabled = false; btn.textContent = isChange ? '🔑 바꾸기' : '🔒 잠그기'; }
      toast(err && err.message ? err.message : '잠그지 못했어요.', 'warn');
    });
  }

  function maybePromptLockSetup() {
    if (!state.me || state.roomLocked) return;
    if (!C || !C.supported()) return;
    try {
      if (window.localStorage.getItem(LS.lockPrompted + state.room)) return;
    } catch (e) { /* noop */ }
    rememberLockPrompt();
    openSetLockModal('setup');
  }

  var financeApi = {
    list: function (kind) { return decryptedList(kind); },
    save: function (item) { return saveItem(item); },
    remove: function (id) { return removeItem(id); },
    me: function () { return state.me ? state.me.name : ''; },
    ask: function (opts) { return askDialog(opts); },
    toast: function (message, tone) { toast(message, tone); },
    isLocked: function () { return state.roomLocked; },
    hasKey: function () { return !!state.key; }
  };

  /* ─────────────────────────── 예시(데모) 데이터 ─────────────────────────── */

  function maybeSeed() {
    if (!state.store || state.store.provider !== 'local') return;
    if (window.localStorage.getItem(LS.seeded + state.room)) return;
    if (Object.keys(state.items).length > 0) {
      try { window.localStorage.setItem(LS.seeded + state.room, '1'); } catch (e) { /* noop */ }
      return;
    }
    try { window.localStorage.setItem(LS.seeded + state.room, '1'); } catch (e) { /* noop */ }
    seedDemo();
  }

  function seedDemo() {
    var now = Date.now();
    var seeds = [
      { id: 'demo-m1', kind: 'member', uid: 'demo-m1', name: '모찌', char: 'mochi', status: 'working', message: '오늘은 정리 정돈의 날!', updatedAt: now - 40000, demo: true },
      { id: 'demo-m2', kind: 'member', uid: 'demo-m2', name: '보라', char: 'bora', status: 'coffee', message: '라떼 한 잔 마시고 올게요 ☕', updatedAt: now - 120000, demo: true },
      { id: 'demo-m3', kind: 'member', uid: 'demo-m3', name: '토리', char: 'tori', status: 'errand', message: '택배 찾으러 갑니다~', updatedAt: now - 240000, demo: true },
      { id: 'demo-n1', kind: 'note', text: '금요일 3시 주간 회의 자료 준비하기', tag: 'schedule', done: false, author: '모찌', char: 'mochi', createdAt: now - 3600000, demo: true },
      { id: 'demo-n2', kind: 'note', text: '현관 비밀번호 바꾸기', tag: 'errand', done: false, author: '보라', char: 'bora', createdAt: now - 7200000, demo: true },
      { id: 'demo-n3', kind: 'note', text: '이번 주 분리수거는 수요일!', tag: 'notice', done: true, author: '토리', char: 'tori', createdAt: now - 86400000, demo: true },
      { id: 'demo-n4', kind: 'note', text: '주말에 같이 브런치 어때요?', tag: 'chat', done: false, author: '모찌', char: 'mochi', createdAt: now - 9000000, demo: true },
      { id: 'demo-c1', kind: 'chat', text: '비서실 오픈했어요! 다들 어서 오세요 🎀', author: '모찌', char: 'mochi', createdAt: now - 3000000, demo: true },
      { id: 'demo-c2', kind: 'chat', text: '와~ 여기 너무 귀엽다 ✨', author: '보라', char: 'bora', createdAt: now - 2400000, demo: true },
      { id: 'demo-c3', kind: 'chat', text: '저는 택배 다녀올게요. 필요하면 불러 주세요!', author: '토리', char: 'tori', createdAt: now - 600000, demo: true }
    ];
    seeds.forEach(function (item) {
      if (!state.store) return;
      state.store.put(item).catch(function () { /* noop */ });
    });
    ensureRoomItem();
  }

  /* ─────────────────────────── 렌더링: 공통 ─────────────────────────── */

  function renderAll() {
    renderHeader();
    renderMembers();
    renderNotes();
    renderChat();
    renderSettingsValues();
    renderLockState();
    if (state.finance) state.finance.render();

    if (state.speechIndex >= SPEECHES.length) state.speechIndex = 0;
    var speech = $('heroSpeech');
    if (speech && !speech.dataset.busy) speech.textContent = SPEECHES[state.speechIndex];
  }

  function renderHeader() {
    var name = state.roomName || defaultRoomName(state.room);
    var chipName = $('roomChipName');
    if (chipName) chipName.textContent = name;
    var heroCode = $('heroRoomCode');
    if (heroCode) heroCode.textContent = state.room;
    var invite = $('inviteInput');
    if (invite) invite.value = inviteLink();
    var settingsInvite = $('settingsInviteInput');
    if (settingsInvite) settingsInvite.value = inviteLink();
    document.title = '🎀 ' + name + ' · 합동 비서실';
  }

  /* ─────────────────────────── 렌더링: 출근 현황판 ─────────────────────────── */

  function renderMembers() {
    var mine = myMemberId();
    if (state.me) {
      var meItem = state.items[mine] || presenceData();
      var status = statusOf(meItem.status);

      $('meAvatar').innerHTML = M.avatar(meItem.char || state.me.char, { size: 'lg' });
      $('meName').textContent = meItem.name || state.me.name;

      if (document.activeElement !== $('meMessage')) {
        $('meMessage').value = meItem.message || '';
      }
      $('meCard').style.setProperty('--me-tint', status.color);
      renderStatusChips(meItem.status);
    }
    renderMemberGrid();
  }

  function renderStatusChips(activeId) {
    var host = $('statusChips');
    if (!host) return;
    var html = '';
    STATUSES.forEach(function (s) {
      html += '<button type="button" class="status-chip' + (s.id === activeId ? ' is-active' : '') + '"' +
        ' data-status="' + s.id + '" style="--chip:' + s.color + '" aria-pressed="' + (s.id === activeId) + '">' +
        '<span aria-hidden="true">' + s.emoji + '</span>' + esc(s.label) + '</button>';
    });
    host.innerHTML = html;
  }

  function renderMemberGrid() {
    var host = $('memberGrid');
    if (!host) return;
    var mine = myMemberId();
    var list = members().filter(function (m) { return m.id !== mine; })
      .sort(function (a, b) {
        var order = { working: 0, meeting: 1, errand: 2, coffee: 3, away: 4 };
        var oa = order[a.status] == null ? 5 : order[a.status];
        var ob = order[b.status] == null ? 5 : order[b.status];
        if (oa !== ob) return oa - ob;
        return String(a.name).localeCompare(String(b.name));
      });

    var onlineCount = state.me ? 1 : 0;
    list.forEach(function (m) {
      if (Date.now() - (m.updatedAt || 0) < ONLINE_MS) onlineCount++;
    });
    $('memberCount').textContent = onlineCount + '명 출근';
    $('memberEmpty').hidden = list.length > 0;

    var html = '';
    list.forEach(function (m) {
      var s = statusOf(m.status);
      var online = Date.now() - (m.updatedAt || 0) < ONLINE_MS;
      html += '<li class="member-card' + (online ? '' : ' is-idle') + '">' +
        '<div class="member-avatar">' + M.avatar(m.char, { size: 'md' }) +
          '<span class="online-dot' + (online ? ' is-on' : '') + '" title="' + (online ? '지금 접속 중' : '잠시 자리를 비웠어요') + '"></span>' +
        '</div>' +
        '<div class="member-info">' +
          '<div class="member-name-row"><span class="member-name">' + esc(m.name) + '</span>' +
            (m.demo ? '<span class="demo-tag">예시</span>' : '') +
          '</div>' +
          '<span class="status-pill" style="--pill:' + s.color + '"><span aria-hidden="true">' + s.emoji + '</span>' + esc(s.label) + '</span>' +
          '<p class="member-message">' + (m.message ? esc(m.message) : '<span class="muted">상태 메시지가 없어요</span>') + '</p>' +
        '</div>' +
        '<span class="member-time">' + esc(timeAgo(m.updatedAt)) + '</span>' +
      '</li>';
    });
    host.innerHTML = html;
  }

  /* ─────────────────────────── 렌더링: 포스트잇 ─────────────────────────── */

  function renderNotes() {
    renderTagPicker();
    renderNoteFilters();

    var all = notes();
    $('noteCount').textContent = all.length + '장';

    var list = all.filter(function (n) {
      if (state.noteFilter.status === 'open' && n.done) return false;
      if (state.noteFilter.status === 'done' && !n.done) return false;
      if (state.noteFilter.tag !== 'all' && n.tag !== state.noteFilter.tag) return false;
      return true;
    });

    $('noteEmpty').hidden = list.length > 0;
    var host = $('noteGrid');
    var html = '';
    list.forEach(function (n) {
      var tag = tagOf(n.tag);
      var tint = tintFor(n.id || 'note');
      html += '<article class="note-card' + (n.done ? ' is-done' : '') + '" data-id="' + esc(n.id) + '" style="--note:' + tint + '; --tilt:' + tiltFor(n.id || 'note') + 'deg">' +
        '<button type="button" class="note-check" data-action="toggle" aria-pressed="' + (!!n.done) + '" aria-label="' + (n.done ? '완료 취소' : '완료 표시') + '">' +
          '<span aria-hidden="true">' + (n.done ? '✔' : '') + '</span>' +
        '</button>' +
        '<p class="note-text">' + esc(n.text) + '</p>' +
        '<div class="note-meta">' +
          '<span class="note-tag" style="--tag:' + tag.color + '">' + esc(tag.label) + '</span>' +
          (n.demo ? '<span class="demo-tag">예시</span>' : '') +
          '<span class="note-author">' + M.avatar(n.char || 'mochi', { size: 'xs' }) + esc(n.author || '피클') + '</span>' +
          '<span class="note-time">' + esc(timeAgo(n.createdAt)) + '</span>' +
        '</div>' +
        '<button type="button" class="note-del" data-action="delete" aria-label="포스트잇 지우기" title="지우기">✕</button>' +
      '</article>';
    });
    host.innerHTML = html;
  }

  function renderTagPicker() {
    var host = $('tagPicker');
    if (!host) return;
    var html = '';
    TAGS.forEach(function (t) {
      html += '<button type="button" class="tag-chip' + (t.id === state.selectedTag ? ' is-active' : '') + '" data-tag="' + t.id + '" style="--tag:' + t.color + '" aria-pressed="' + (t.id === state.selectedTag) + '">' + esc(t.label) + '</button>';
    });
    host.innerHTML = html;
  }

  function renderNoteFilters() {
    var host = $('noteFilters');
    if (!host) return;
    var html = '';
    var statuses = [
      { id: 'all', label: '전체' },
      { id: 'open', label: '하는 중' },
      { id: 'done', label: '다 했어요' }
    ];
    statuses.forEach(function (s) {
      html += '<button type="button" class="filter-chip' + (state.noteFilter.status === s.id ? ' is-active' : '') + '" data-status="' + s.id + '">' + esc(s.label) + '</button>';
    });
    html += '<span class="filter-sep" aria-hidden="true"></span>';
    html += '<button type="button" class="filter-chip' + (state.noteFilter.tag === 'all' ? ' is-active' : '') + '" data-tag="all">모든 태그</button>';
    TAGS.forEach(function (t) {
      html += '<button type="button" class="filter-chip tag' + (state.noteFilter.tag === t.id ? ' is-active' : '') + '" data-tag="' + t.id + '">' + esc(t.label) + '</button>';
    });
    host.innerHTML = html;
  }

  /* ─────────────────────────── 렌더링: 한마디 ─────────────────────────── */

  function renderChat() {
    var host = $('chatList');
    if (!host) return;
    var list = chats();
    $('chatCount').textContent = list.length + '개';
    $('chatEmpty').hidden = list.length > 0;

    var atBottom = host.scrollHeight - host.scrollTop - host.clientHeight < 60;
    var mine = state.me ? state.me.name : '';
    var html = '';
    var prev = null;
    list.forEach(function (c) {
      var own = (c.uid && state.me && c.uid === state.me.id) || (!c.uid && c.author === mine);
      var sameAuthor = prev && prev.author === c.author && (c.createdAt - (prev.createdAt || 0)) < 120000;
      html += '<div class="chat-row' + (own ? ' is-own' : '') + (sameAuthor ? ' is-grouped' : '') + '">' +
        (own ? '' : '<div class="chat-avatar">' + (sameAuthor ? '' : M.avatar(c.char, { size: 'sm' })) + '</div>') +
        '<div class="chat-bubble-wrap">' +
          (own || sameAuthor ? '' : '<span class="chat-author">' + esc(c.author) + '</span>') +
          '<div class="chat-bubble">' + esc(c.text) + '</div>' +
          '<span class="chat-time">' + esc(clockTime(c.createdAt)) + '</span>' +
        '</div>' +
      '</div>';
      prev = c;
    });
    if (!html) html = '';
    host.innerHTML = html;
    if (atBottom) host.scrollTop = host.scrollHeight;
  }

  function renderChatQuick() {
    var host = $('chatQuick');
    if (!host) return;
    var html = '';
    QUICK_CHATS.forEach(function (text) {
      html += '<button type="button" class="quick-chip" data-text="' + esc(text) + '">' + esc(text) + '</button>';
    });
    host.innerHTML = html;
  }

  /* ─────────────────────────── 렌더링: 설정 값 ─────────────────────────── */

  function renderSettingsValues() {
    var roomNameInput = $('roomNameInput');
    if (roomNameInput && document.activeElement !== roomNameInput) {
      roomNameInput.value = state.roomName || defaultRoomName(state.room);
    }
    var roomKeyNote = $('roomKeyNote');
    if (roomKeyNote) {
      if (needsRoomKey()) {
        roomKeyNote.textContent = state.roomKey
          ? '🔐 이 방은 방 키로 보호되고 있어요. 방 키는 이 브라우저에만 저장돼요. 키를 바꾸려면 새 방 키를 넣고 확인해 주세요.'
          : '🔐 이 방은 방 키가 필요해요. 방 키를 넣어 주세요.';
      } else {
        roomKeyNote.textContent = '데모 모드에서는 방 키가 필요 없어요. Supabase에 연결하면 방 키로 방을 보호해요.';
      }
    }
    var note = $('supabaseNote');
    if (note) {
      var saved = Store.normalizeSupabaseConfig(readJSON(LS.supabase));
      var cfg = activeSupabaseConfig();
      if (state.conn.state === 'connected') {
        note.className = 'conn-note is-good';
        note.textContent = '✓ 연결됨 · ' + (state.conn.detail || '') + ' / 테이블 ' + Store.supabaseTable + ' · 방 ' + state.room;
      } else if (state.conn.state === 'error' || nextStateIsFallback()) {
        note.className = 'conn-note is-bad';
        note.textContent = '연결에 문제가 있어요: ' + (state.conn.message || '설정을 다시 확인해 주세요.');
      } else if (isDemoForced() && cfg) {
        note.className = 'conn-note';
        note.textContent = '지금은 데모 모드예요. 연결하면 ' + cfg.url.replace(/^https?:\/\//, '') + ' 로 실시간 동기화돼요.';
      } else if (cfg) {
        note.className = 'conn-note';
        note.textContent = '저장된 프로젝트: ' + (cfg.url ? cfg.url.replace(/^https?:\/\//, '') : '') + ' · 연결 중이에요';
      } else if (saved && (saved.url || saved.anonKey)) {
        note.className = 'conn-note is-bad';
        note.textContent = '저장된 설정이 불완전해요. Project URL과 anon public 키를 다시 확인해 주세요.';
      } else {
        note.className = 'conn-note';
        note.textContent = '아직 Supabase가 연결되지 않았어요. 지금은 데모 모드예요.';
      }
    }
  }

  function nextStateIsFallback() {
    return state.conn.state === 'fallback';
  }

  /* ─────────────────────────── 동작: 프로필/상태 ─────────────────────────── */

  function setMyStatus(statusId) {
    if (!state.me) return;
    state.me.status = statusId;
    persistMe();
    ensureMyPresence(true);
    var s = statusOf(statusId);
    toast(s.emoji + ' ' + s.label + '으로 바꿨어요');
  }

  function setMyMessage(text) {
    if (!state.me) return;
    state.me.message = text.slice(0, 40);
    persistMe();
    ensureMyPresence(true);
  }

  function updateProfile(name, char) {
    if (!state.me) return;
    var nextName = String(name || '').trim().slice(0, 12);
    if (nextName) state.me.name = nextName;
    if (M.get(char)) state.me.char = char;
    persistMe();
    ensureMyPresence(true);
    renderAll();
    renderProfilePicker();
  }

  function renderProfilePicker() {
    var host = $('profileCharPicker');
    if (!host) return;
    var html = '';
    M.characters.forEach(function (c) {
      var active = state.me && state.me.char === c.id;
      html += '<button type="button" class="char-option small' + (active ? ' is-active' : '') + '" data-char="' + c.id + '" aria-pressed="' + active + '">' +
        M.avatar(c.id, { size: 'sm' }) + '<span>' + esc(c.name) + '</span></button>';
    });
    host.innerHTML = html;
    var preview = $('profilePreview');
    if (preview && state.me) preview.innerHTML = M.avatar(state.me.char, { size: 'lg' });
    var nameInput = $('profileName');
    if (nameInput && document.activeElement !== nameInput && state.me) nameInput.value = state.me.name;
  }

  /* ─────────────────────────── 동작: 포스트잇 ─────────────────────────── */

  function addNote(text, tagId) {
    if (!state.me) return;
    var body = String(text || '').trim();
    if (!body) { toast('적을 내용을 먼저 써 주세요 ✏️', 'warn'); return; }
    var item = {
      id: newId('note'),
      kind: 'note',
      text: body.slice(0, 200),
      tag: tagId || 'schedule',
      done: false,
      author: state.me.name,
      char: state.me.char,
      uid: state.me.id,
      createdAt: Date.now()
    };
    saveItem(item).catch(function (err) {
      toast(err && err.message ? err.message : '포스트잇을 붙이지 못했어요.', 'warn');
    });
  }

  function toggleNote(id) {
    var item = plainOf(state.items[id]);
    if (!item || item._locked) return;
    var next = Object.assign({}, item, { done: !item.done, doneAt: !item.done ? Date.now() : null });
    saveItem(next).catch(function () { toast('바꾸지 못했어요.', 'warn'); });
  }

  function deleteNote(id) {
    var item = plainOf(state.items[id]);
    if (!item) return;
    askDialog({
      title: '포스트잇을 지울까요?',
      text: '“' + String(item.text || '').slice(0, 40) + (String(item.text || '').length > 40 ? '…' : '') + '”',
      okText: '지우기',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      removeItem(id).catch(function () { toast('지우지 못했어요.', 'warn'); });
    });
  }

  /* ─────────────────────────── 동작: 한마디 ─────────────────────────── */

  function sendChat(text) {
    if (!state.me) return;
    var body = String(text || '').trim();
    if (!body) return;
    var item = {
      id: newId('chat'),
      kind: 'chat',
      text: body.slice(0, 200),
      author: state.me.name,
      char: state.me.char,
      uid: state.me.id,
      createdAt: Date.now()
    };
    saveItem(item).catch(function (err) {
      toast(err && err.message ? err.message : '한마디를 보내지 못했어요.', 'warn');
    });
  }

  /* ─────────────────────────── 모달 & 대화상자 ─────────────────────────── */

  var openModals = [];

  function openModal(id) {
    var modal = $(id);
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    if (openModals.indexOf(id) === -1) openModals.push(id);
    var focusable = modal.querySelector('input, button');
    if (focusable) window.setTimeout(function () { focusable.focus(); }, 60);
  }

  function closeModal(id) {
    var modal = $(id);
    if (!modal) return;
    modal.hidden = true;
    var idx = openModals.indexOf(id);
    if (idx !== -1) openModals.splice(idx, 1);
    if (!openModals.length) document.body.classList.remove('modal-open');
  }

  function closeAllModals() {
    openModals.slice().forEach(closeModal);
  }

  function askDialog(opts) {
    return new Promise(function (resolve) {
      var modal = $('dialogModal');
      $('dialogTitle').textContent = opts.title || '확인';
      $('dialogText').textContent = opts.text || '';
      var field = $('dialogField');
      var input = $('dialogInput');
      var okBtn = $('dialogOkBtn');
      okBtn.textContent = opts.okText || '확인';
      okBtn.classList.toggle('is-danger', !!opts.danger);
      if (opts.input) {
        field.hidden = false;
        $('dialogFieldLabel').textContent = opts.inputLabel || '입력';
        input.value = opts.inputValue || '';
        input.placeholder = opts.placeholder || '';
      } else {
        field.hidden = true;
        input.value = '';
      }

      function cleanup(result) {
        okBtn.removeEventListener('click', onOk);
        $('dialogCancelBtn').removeEventListener('click', onCancel);
        modal.removeEventListener('click', onBackdrop);
        document.removeEventListener('keydown', onKey);
        closeModal('dialogModal');
        resolve(result);
      }
      function onOk() { cleanup(opts.input ? (input.value.trim() || '') : true); }
      function onCancel() { cleanup(false); }
      function onBackdrop(ev) { if (ev.target === modal) cleanup(false); }
      function onKey(ev) {
        if (ev.key === 'Escape') cleanup(false);
        if (ev.key === 'Enter') { ev.preventDefault(); onOk(); }
      }

      okBtn.addEventListener('click', onOk);
      $('dialogCancelBtn').addEventListener('click', onCancel);
      modal.addEventListener('click', onBackdrop);
      document.addEventListener('keydown', onKey);
      openModal('dialogModal');
      if (opts.input) window.setTimeout(function () { input.focus(); input.select(); }, 80);
    });
  }

  /* ─────────────────────────── 온보딩 ─────────────────────────── */

  function renderOnboarding() {
    var art = $('onboardArt');
    if (art) art.innerHTML = M.svg('mochi', { animated: false }) + M.svg('bora', { animated: false });

    var picker = $('charPicker');
    if (picker) {
      var chosen = (state.me && state.me.char) || 'mochi';
      picker.innerHTML = M.characters.map(function (c) {
        var active = c.id === chosen;
        return '<button type="button" class="char-option' + (active ? ' is-active' : '') + '" data-char="' + c.id + '" aria-pressed="' + active + '">' +
          M.avatar(c.id, { size: 'md' }) + '<span>' + esc(c.name) + '</span></button>';
      }).join('');
      picker.dataset.chosen = chosen;
    }
    var nameInput = $('onboardName');
    if (nameInput) nameInput.value = state.me ? state.me.name : '';
    var hint = $('onboardRoomHint');
    if (hint) {
      var remoteName = state.conn.provider === 'firebase' ? 'Firebase' : 'Supabase';
      hint.textContent = '지금 방: ' + state.room + ' · ' + (state.conn.state === 'connected' ? remoteName + '로 실시간 연결 중' : '데모 모드');
    }
  }

  function startOnboarding() {
    var nameInput = $('onboardName');
    var picker = $('charPicker');
    var name = String(nameInput ? nameInput.value : '').trim();
    var char = picker ? picker.dataset.chosen : 'mochi';
    if (!name) {
      toast('피클 이름을 먼저 적어 주세요 🎀', 'warn');
      if (nameInput) nameInput.focus();
      return;
    }
    if (!state.me) {
      state.me = { id: newId('u'), name: name.slice(0, 12), char: char, status: 'working', message: '' };
    } else {
      state.me.name = name.slice(0, 12);
      state.me.char = char;
    }
    persistMe();
    closeModal('onboardModal');
    ensureMyPresence(true);
    ensureRoomItem();
    renderAll();
    toast('어서 오세요, ' + state.me.name + ' 님! 🎀', 'good');
    maybePromptLockSetup();
  }

  /* ─────────────────────────── 설정 ─────────────────────────── */

  function openSettings() {
    if (!state.me) {
      openModal('onboardModal');
      return;
    }
    renderProfilePicker();
    renderSettingsValues();

    var saved = Store.normalizeSupabaseConfig(readJSON(LS.supabase));
    var cfg = activeSupabaseConfig();
    var urlInput = $('supabaseUrlInput');
    var keyInput = $('supabaseKeyInput');
    if (urlInput && document.activeElement !== urlInput) {
      urlInput.value = (cfg && cfg.url) || (saved && saved.url) || (CFG.supabase && CFG.supabase.url) || '';
    }
    if (keyInput && document.activeElement !== keyInput) {
      keyInput.value = (cfg && cfg.anonKey) || (saved && saved.anonKey) || (CFG.supabase && CFG.supabase.anonKey) || '';
    }

    var demoRadio = document.querySelector('input[name="provider"][value="demo"]');
    var sbRadio = document.querySelector('input[name="provider"][value="supabase"]');
    var useRemote = !isDemoForced() && !!cfg;
    if (demoRadio && sbRadio) {
      demoRadio.checked = !useRemote;
      sbRadio.checked = useRemote;
    }
    var box = $('supabaseSettings');
    if (box) box.hidden = !useRemote;
    openModal('settingsModal');
  }

  function applySupabaseFromInput() {
    var urlInput = $('supabaseUrlInput');
    var keyInput = $('supabaseKeyInput');
    var cfg = Store.normalizeSupabaseConfig({
      url: urlInput ? urlInput.value : '',
      anonKey: keyInput ? keyInput.value : ''
    });

    if (!cfg || !/^https:\/\/[^\s]+$/i.test(cfg.url)) {
      toast('Project URL을 https://….supabase.co 형식으로 넣어 주세요.', 'warn');
      return;
    }
    if (cfg.anonKey.length < 20) {
      toast('anon public 키를 다시 확인해 주세요. (eyJ…로 시작하는 긴 문자열)', 'warn');
      return;
    }
    if (!Store.isSupabaseConfigured(cfg)) {
      toast('Project URL과 anon public 키를 모두 채워 주세요.', 'warn');
      return;
    }

    writeJSON(LS.supabase, cfg);
    window.localStorage.removeItem(LS.provider);
    closeModal('settingsModal');
    connect().then(function () {
      if (!state.me) return;
      ensureMyPresence(true);
      ensureRoomItem();
      if (state.conn.state === 'connected') {
        toast('Supabase에 연결됐어요! 이제 실시간으로 함께 써요 ⚡', 'good');
      } else if (state.conn.state === 'connecting') {
        toast('Supabase에 연결하는 중이에요…', '');
      } else {
        toast('연결하지 못했어요. URL·키와 테이블 설정을 확인해 주세요.', 'warn');
      }
    });
  }

  function switchToDemo(keepOpen) {
    window.localStorage.removeItem(LS.supabase);
    window.localStorage.removeItem(LS.firebase);
    try { window.localStorage.setItem(LS.provider, 'demo'); } catch (e) { /* noop */ }
    var urlInput = $('supabaseUrlInput');
    var keyInput = $('supabaseKeyInput');
    if (urlInput) urlInput.value = '';
    if (keyInput) keyInput.value = '';
    var box = $('supabaseSettings');
    if (box) box.hidden = true;
    var demoRadio = document.querySelector('input[name="provider"][value="demo"]');
    if (demoRadio) demoRadio.checked = true;
    if (!keepOpen) closeModal('settingsModal');
    connect().then(function () {
      ensureMyPresence(true);
      renderSettingsValues();
      toast('데모 모드로 돌아왔어요. 이 브라우저에만 저장돼요.', '');
    });
  }

  function saveRoomName() {
    var input = $('roomNameInput');
    var name = String(input ? input.value : '').trim().slice(0, 24);
    if (!name) { toast('방 이름을 적어 주세요.', 'warn'); return; }
    state.roomName = name;
    try { window.localStorage.setItem(LS.roomName + state.room, name); } catch (e) { /* noop */ }
    var prev = state.items.room || {};
    var next = Object.assign({}, prev, { id: roomItemId(), kind: 'room', name: name, createdAt: prev.createdAt || Date.now() });
    state.store.put(next).catch(function () {
      toast('방 이름을 저장하지 못했어요.', 'warn');
    });
    renderHeader();
    toast('방 이름을 “' + name + '”(으)로 바꿨어요 🏠', 'good');
  }

  function exportData() {
    var payload = {
      app: 'pickle-joint-office',
      room: state.room,
      roomName: state.roomName,
      exportedAt: new Date().toISOString(),
      items: state.items
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'joint-office-' + state.room + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast('비서실 데이터를 내려받았어요 💾', 'good');
  }

  function clearDemoData() {
    var demos = Object.keys(state.items).filter(function (id) { return state.items[id] && state.items[id].demo; });
    if (!demos.length) { toast('지울 예시 데이터가 없어요.', ''); return; }
    askDialog({
      title: '예시 데이터를 지울까요?',
      text: '모찌·보라·토리와 샘플 포스트잇, 샘플 한마디가 사라져요. 우리가 남긴 글은 그대로 남아요.',
      okText: '지우기',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      demos.forEach(function (id) { state.store.remove(id).catch(function () { /* noop */ }); });
      toast('예시 데이터를 정리했어요.', 'good');
    });
  }

  function createNewRoom() {
    askDialog({
      title: '새 방 만들기',
      text: '새 비서실의 방 이름을 정해 주세요. 지금 방은 그대로 남아 있어요.',
      input: true,
      inputLabel: '방 이름',
      placeholder: '예: 우리집 비서실',
      okText: '다음'
    }).then(function (name) {
      if (!name) return;
      var clean = String(name).trim().slice(0, 24);
      var id = Store.sanitizeRoom(clean);
      if (!id || id.length < 2) id = Store.randomRoomId();
      var go = function (key) {
        try { window.localStorage.setItem(LS.roomName + id, clean); } catch (e) { /* noop */ }
        if (key) rememberRoomKey(id, key);
        var url = new URL(window.location.href);
        url.search = '?room=' + encodeURIComponent(id);
        url.hash = '';
        window.location.href = url.toString();
      };
      if (!needsRoomKey()) { go(''); return; }
      askDialog({
        title: '새 방의 방 키를 정해 주세요',
        text: '이 방에 들어갈 때 쓰는 열쇠예요. 4자 이상으로 정하고, 함께 쓸 사람에게는 따로 알려 주세요. (초대 링크에는 키가 들어가지 않아요.)',
        input: true,
        inputLabel: '방 키',
        placeholder: '4자 이상',
        okText: '방 만들기'
      }).then(function (key) {
        if (!key) return;
        key = String(key).trim();
        if (key.length < 4) { toast('방 키는 4자 이상으로 정해 주세요.', 'warn'); return; }
        var cfg = activeSupabaseConfig();
        Store.registerRoomKey(id, cfg, key).then(function (ok) {
          if (!ok) { toast('이미 쓰이고 있는 방 코드예요. 다른 방 이름으로 만들어 주세요.', 'warn'); return; }
          go(key);
        }).catch(function (err) {
          toast(err && err.message ? err.message : '새 방을 만들지 못했어요.', 'warn');
        });
      });
    });
  }

  /* ─────────────────────────── 이벤트 연결 ─────────────────────────── */

  function bindEvents() {
    $('noteForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var input = $('noteText');
      addNote(input.value, state.selectedTag);
      input.value = '';
      input.focus();
    });

    $('tagPicker').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-tag]');
      if (!btn) return;
      state.selectedTag = btn.getAttribute('data-tag');
      renderTagPicker();
    });

    $('noteFilters').addEventListener('click', function (ev) {
      var btn = ev.target.closest('.filter-chip');
      if (!btn) return;
      if (btn.hasAttribute('data-status')) state.noteFilter.status = btn.getAttribute('data-status');
      if (btn.hasAttribute('data-tag')) state.noteFilter.tag = btn.getAttribute('data-tag');
      renderNotes();
    });

    $('noteGrid').addEventListener('click', function (ev) {
      var actionBtn = ev.target.closest('[data-action]');
      var card = ev.target.closest('.note-card');
      if (!card) return;
      var id = card.getAttribute('data-id');
      if (!actionBtn) return;
      if (actionBtn.getAttribute('data-action') === 'toggle') toggleNote(id);
      if (actionBtn.getAttribute('data-action') === 'delete') deleteNote(id);
    });

    $('chatForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var input = $('chatInput');
      sendChat(input.value);
      input.value = '';
      input.focus();
    });

    $('chatQuick').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-text]');
      if (!btn) return;
      sendChat(btn.getAttribute('data-text'));
    });

    $('statusChips').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-status]');
      if (!btn) return;
      setMyStatus(btn.getAttribute('data-status'));
    });

    var messageInput = $('meMessage');
    messageInput.addEventListener('input', function () {
      if (state.messageTimer) window.clearTimeout(state.messageTimer);
      state.messageTimer = window.setTimeout(function () {
        setMyMessage(messageInput.value);
      }, 700);
    });
    messageInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (state.messageTimer) window.clearTimeout(state.messageTimer);
        setMyMessage(messageInput.value);
        messageInput.blur();
      }
    });

    $('editProfileBtn').addEventListener('click', function () { openSettings(); });

    $('roomChip').addEventListener('click', function () { copyInvite(); });
    $('inviteBtn').addEventListener('click', function () { copyInvite(); });
    $('copyInviteBtn').addEventListener('click', function () { copyInvite(); });
    $('connBadge').addEventListener('click', function () { openSettings(); });
    $('heroSettingsBtn').addEventListener('click', function () { openSettings(); });
    $('settingsBtn').addEventListener('click', function () { openSettings(); });

    // 상단 탭
    Array.prototype.forEach.call(document.querySelectorAll('.tab-btn'), function (btn) {
      btn.addEventListener('click', function () { setTab(btn.getAttribute('data-tab')); });
    });
    window.addEventListener('hashchange', function () {
      var next = initialTab();
      if (next !== state.tab) {
        state.tab = next;
        applyTabVisibility();
        if (state.finance) state.finance.render();
      }
    });

    // 방 잠금
    var lockChip = $('lockChip');
    if (lockChip) {
      lockChip.addEventListener('click', function () {
        if (lockChip.dataset.mode === 'lock') lockNow();
        else openSetLockModal('setup');
      });
    }
    var lockForm = $('lockForm');
    if (lockForm) {
      lockForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var input = $('lockPassword');
        var pw = input ? input.value : '';
        if (!pw) {
          setLockError(state.lockMode === 'key' ? '방 키를 넣어 주세요.' : '비밀번호를 넣어 주세요.');
          return;
        }
        if (state.lockMode === 'key') submitRoomKey(pw);
        else unlockWithPassword(pw);
      });
    }
    var setLockForm = $('setLockForm');
    if (setLockForm) {
      setLockForm.addEventListener('submit', function (ev) { ev.preventDefault(); submitSetLock(); });
    }
    var setLockSubmit = $('setLockSubmit');
    if (setLockSubmit) setLockSubmit.addEventListener('click', submitSetLock);
    var setLockLater = $('setLockLater');
    if (setLockLater) {
      setLockLater.addEventListener('click', function () {
        rememberLockPrompt();
        closeModal('setLockModal');
        toast('나중에 ⚙️ 설정에서 잠글 수 있어요.', '');
      });
    }
    var setPwBtn = $('setPwBtn');
    if (setPwBtn) setPwBtn.addEventListener('click', function () { closeModal('settingsModal'); openSetLockModal('setup'); });
    var changePwBtn = $('changePwBtn');
    if (changePwBtn) changePwBtn.addEventListener('click', function () { closeModal('settingsModal'); openSetLockModal('change'); });
    var lockNowBtn = $('lockNowBtn');
    if (lockNowBtn) lockNowBtn.addEventListener('click', function () { closeModal('settingsModal'); lockNow(); });

    // 설정: 프로필
    $('profileName').addEventListener('change', function (ev) {      updateProfile(ev.target.value, state.me ? state.me.char : 'mochi');
    });
    $('profileName').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); }
    });
    $('profileCharPicker').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-char]');
      if (!btn || !state.me) return;
      updateProfile(state.me.name, btn.getAttribute('data-char'));
      if (state.conn.state === 'connected') toast('프로필을 바꿨어요 ✨', '');
    });

    // 설정: 연결 방식 선택
    var radios = document.querySelectorAll('input[name="provider"]');
    Array.prototype.forEach.call(radios, function (radio) {
      radio.addEventListener('change', function () {
        if (!radio.checked) return;
        var box = $('supabaseSettings');
        if (radio.value === 'supabase') {
          if (box) box.hidden = false;
          var urlInput = $('supabaseUrlInput');
          if (urlInput) window.setTimeout(function () { urlInput.focus(); }, 80);
        } else {
          if (box) box.hidden = true;
          if (!isDemoForced() && activeBackend().type !== 'local') switchToDemo(true);
        }
      });
    });

    $('applySupabaseBtn').addEventListener('click', applySupabaseFromInput);
    var applyRoomKeyBtn = $('applyRoomKeyBtn');
    if (applyRoomKeyBtn) {
      applyRoomKeyBtn.addEventListener('click', function () {
        var input = $('roomKeyInput');
        var key = input ? input.value.trim() : '';
        if (!key) { toast('방 키를 적어 주세요.', 'warn'); return; }
        if (!needsRoomKey()) { toast('Supabase 연결일 때만 방 키를 쓸 수 있어요.', 'warn'); return; }
        var cfg = activeSupabaseConfig();
        if (!cfg) { toast('Supabase 설정이 없어요.', 'warn'); return; }
        Store.checkRoomKey(state.room, cfg, key).then(function (ok) {
          if (!ok) { toast('방 키가 맞지 않아요. 다시 확인해 주세요.', 'warn'); return; }
          rememberRoomKey(state.room, key);
          state.roomKey = key;
          state.autoUnlockTried = false;
          state.key = null;
          state.plain = {};
          state.plainCache = {};
          if (input) input.value = '';
          closeModal('settingsModal');
          hideLockScreen();
          toast('방 키를 저장했어요 🔐', 'good');
          startOnline();
        }).catch(function (err) {
          toast(err && err.message ? err.message : '방 키를 확인하지 못했어요.', 'warn');
        });
      });
    }
    $('demoBtn').addEventListener('click', function () { switchToDemo(); });
    $('saveRoomNameBtn').addEventListener('click', saveRoomName);
    $('roomNameInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); saveRoomName(); }
    });
    $('settingsCopyBtn').addEventListener('click', function () { copyInvite(); });
    $('exportBtn').addEventListener('click', exportData);
    $('clearDemoBtn').addEventListener('click', clearDemoData);
    $('newRoomBtn').addEventListener('click', createNewRoom);

    $('onboardStart').addEventListener('click', startOnboarding);
    $('onboardName').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); startOnboarding(); }
    });
    $('charPicker').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-char]');
      if (!btn) return;
      var picker = $('charPicker');
      picker.dataset.chosen = btn.getAttribute('data-char');
      Array.prototype.forEach.call(picker.querySelectorAll('.char-option'), function (option) {
        option.classList.toggle('is-active', option === btn);
        option.setAttribute('aria-pressed', option === btn ? 'true' : 'false');
      });
    });

    // 모달 닫기
    Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (btn) {
      btn.addEventListener('click', function () { closeModal(btn.getAttribute('data-close')); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.modal'), function (modal) {
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal && modal.id !== 'onboardModal' && modal.id !== 'dialogModal') closeModal(modal.id);
      });
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (!openModals.length) return;
      var top = openModals[openModals.length - 1];
      if (top === 'onboardModal' || top === 'dialogModal') return;
      closeModal(top);
    });

    // 창을 다시 보면 내 상태를 새로 알려요
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') ensureMyPresence(true);
    });
    window.addEventListener('beforeunload', function () {
      if (state.store && state.store.stop) {
        // 탭을 닫을 때 리스너만 정리해요. (남긴 글은 그대로 남습니다)
      }
    });
  }

  function copyInvite() {
    copyText(inviteLink()).then(function (ok) {
      toast(ok ? '초대 링크를 복사했어요! 친구 피클에게 보내 주세요 🔗' : '링크를 복사하지 못했어요. 아래 링크를 직접 복사해 주세요.', ok ? 'good' : 'warn');
    });
  }

  /* ─────────────────────────── 탭 ─────────────────────────── */

  var TABS = ['office', 'ledger', 'assets'];

  function initialTab() {
    var h = String(window.location.hash || '').replace(/^#/, '');
    return TABS.indexOf(h) === -1 ? 'office' : h;
  }

  function applyTabVisibility() {
    TABS.forEach(function (t) {
      var view = $('view' + t.charAt(0).toUpperCase() + t.slice(1));
      if (view) view.hidden = t !== state.tab;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab-btn'), function (btn) {
      var on = btn.getAttribute('data-tab') === state.tab;
      btn.classList.toggle('is-active', on);
      if (on) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  }

  function setTab(name) {
    if (TABS.indexOf(name) === -1) name = 'office';
    var changed = state.tab !== name;
    state.tab = name;
    applyTabVisibility();
    try {
      var url = new URL(window.location.href);
      url.hash = name === 'office' ? '' : name;
      window.history.replaceState(null, '', url.toString());
    } catch (e) { /* noop */ }
    if (state.finance) state.finance.render();
    if (changed) {
      try { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); } catch (e2) { window.scrollTo(0, 0); }
    }
  }

  /* ─────────────────────────── 시작 ─────────────────────────── */

  function renderHeroArt() {
    var brand = $('brandMark');
    if (brand) brand.innerHTML = M.svg('mochi', { animated: false });
    Array.prototype.forEach.call(document.querySelectorAll('.hero-mascot'), function (host) {
      var char = host.getAttribute('data-char');
      host.innerHTML = M.svg(char, { animated: true });
    });
    var art = $('onboardArt');
    if (art && !art.innerHTML) art.innerHTML = M.svg('mochi', { animated: false }) + M.svg('bora', { animated: false });
    var lockArt = $('lockArt');
    if (lockArt && !lockArt.innerHTML) lockArt.innerHTML = M.svg('pudding', { animated: false });
  }

  function startSpeechRotation() {
    window.setInterval(function () {
      state.speechIndex = (state.speechIndex + 1) % SPEECHES.length;
      var speech = $('heroSpeech');
      if (!speech) return;
      speech.classList.remove('is-pop');
      // reflow 후 애니메이션 재시작
      void speech.offsetWidth;
      speech.textContent = SPEECHES[state.speechIndex];
      speech.classList.add('is-pop');
    }, 5200);
  }

  function startHeartbeat() {
    if (state.heartbeat) window.clearInterval(state.heartbeat);
    state.heartbeat = window.setInterval(function () {
      if (!state.me || !state.store) return;
      if (document.visibilityState !== 'visible') return;
      var current = state.items[myMemberId()];
      if (!current || Date.now() - (current.updatedAt || 0) > 20000) ensureMyPresence(true);
    }, 22000);
  }

  function startOnline() {
    return connect().then(function () {
      renderAll();
      if (!state.me) {
        if (!(state.roomLocked && !state.key)) openModal('onboardModal');
      } else {
        ensureRoomItem();
        if (!state.roomLocked) maybePromptLockSetup();
      }
    });
  }

  function boot() {
    state.room = resolveRoom();
    try { window.localStorage.setItem(LS.room, state.room); } catch (e) { /* noop */ }
    state.me = loadMe();
    state.roomName = window.localStorage.getItem(LS.roomName + state.room) || defaultRoomName(state.room);
    state.tab = initialTab();
    if (Finance && !state.finance) state.finance = Finance.create(financeApi);

    renderHeroArt();
    renderChatQuick();
    renderOnboarding();
    bindEvents();
    applyTabVisibility();
    renderSettingsValues();
    renderLockState();
    startSpeechRotation();
    startHeartbeat();

    var params = new URLSearchParams(window.location.search);
    if (params.get('room') !== state.room) {
      var url = new URL(window.location.href);
      url.searchParams.set('room', state.room);
      window.history.replaceState(null, '', url.toString());
    }

    if (needsRoomKey()) {
      var saved = savedRoomKey(state.room);
      if (saved) {
        state.roomKey = saved;
        var cfg = activeSupabaseConfig();
        Store.checkRoomKey(state.room, cfg, saved).then(function (ok) {
          if (ok) { startOnline(); return; }
          forgetRoomKey(state.room);
          state.roomKey = '';
          showLockScreen('key');
          setLockError('저장된 방 키가 맞지 않아요. 방 키를 다시 넣어 주세요.');
          renderAll();
        }).catch(function () {
          // 네트워크 문제 등으로 확인하지 못하면 일단 연결을 시도한다.
          startOnline();
        });
      } else {
        showLockScreen('key');
        renderAll();
      }
      return;
    }

    startOnline();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

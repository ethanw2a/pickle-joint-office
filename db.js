/*!
 * 치이카와 합동 피클 비서실 — 실시간 저장소 어댑터
 *
 *  · local    : 브라우저 안에서만 저장 (localStorage + BroadcastChannel)
 *  · firebase : Firebase Realtime Database /rooms/{roomId}/items
 *
 *  두 어댑터는 같은 API를 씁니다.
 *    store.start(onItems, onStatus) -> Promise
 *    store.put(item)   -> Promise   (같은 id면 덮어쓰기)
 *    store.remove(id)  -> Promise
 *    store.stop()
 */
(function (global) {
  'use strict';

  var FIREBASE_VERSION = '10.12.2';
  var SDK_BASE = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';
  var SUPABASE_SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
  var SUPABASE_TABLE = 'pickle_items';
  var POLL_MS = 4000;
  var scriptPromises = {};

  function loadScript(src) {
    if (scriptPromises[src]) return scriptPromises[src];
    scriptPromises[src] = new Promise(function (resolve, reject) {
      var tag = 'data-joint-office-sdk';
      var found = document.querySelector('script[' + tag + '="' + src + '"]');
      if (found && found.getAttribute('data-loaded') === '1') { resolve(); return; }
      var s = found || document.createElement('script');
      s.onload = function () {
        s.setAttribute('data-loaded', '1');
        resolve();
      };
      s.onerror = function () {
        delete scriptPromises[src];
        reject(new Error('스크립트를 불러오지 못했어요: ' + src));
      };
      if (!found) {
        s.src = src;
        s.async = true;
        s.setAttribute(tag, src);
        document.head.appendChild(s);
      }
    });
    return scriptPromises[src];
  }

  function sanitizeRoom(value) {
    var v = String(value == null ? '' : value).toLowerCase().trim();
    v = v.replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    return v.slice(0, 40);
  }

  function randomRoomId() {
    var words = ['mocha', 'pudding', 'mint', 'peach', 'cloud', 'cookie', 'bubble', 'honey'];
    var w = words[Math.floor(Math.random() * words.length)];
    var n = Math.random().toString(36).slice(2, 6);
    return w + '-' + n;
  }

  function cleanMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (id) {
      var v = raw[id];
      if (v && typeof v === 'object') {
        if (!v.id) v = Object.assign({}, v, { id: id });
        out[id] = v;
      }
    });
    return out;
  }

  /* ─────────────────────────── 로컬(데모) 어댑터 ─────────────────────────── */
  function createLocalStore(room) {
    var key = 'pickle-office:data:' + room;
    var tag = 'tab-' + Math.random().toString(36).slice(2);
    var onItems = null;
    var channel = null;
    var storageHandler = null;
    var stopped = false;

    function readAll() {
      try {
        return cleanMap(JSON.parse(global.localStorage.getItem(key) || '{}'));
      } catch (e) {
        return {};
      }
    }

    function writeAll(map) {
      try {
        global.localStorage.setItem(key, JSON.stringify(map));
        return true;
      } catch (e) {
        return false;
      }
    }

    function emit() {
      if (!stopped && onItems) onItems(readAll());
    }

    function announce() {
      if (channel) {
        try { channel.postMessage({ tag: tag, at: Date.now() }); } catch (e) { /* noop */ }
      }
    }

    return {
      provider: 'local',
      room: room,
      start: function (itemsCb, statusCb) {
        onItems = itemsCb;
        if (statusCb) {
          statusCb({
            state: 'demo',
            provider: 'local',
            message: '이 브라우저에만 저장되는 데모 모드예요.'
          });
        }
        if (typeof global.BroadcastChannel === 'function') {
          channel = new global.BroadcastChannel('pickle-office:' + room);
          channel.onmessage = function (ev) {
            if (!ev.data || ev.data.tag !== tag) emit();
          };
        }
        storageHandler = function (ev) {
          if (ev.key === key) emit();
        };
        global.addEventListener('storage', storageHandler);
        setTimeout(emit, 0);
        return Promise.resolve();
      },
      put: function (item) {
        var map = readAll();
        map[item.id] = item;
        writeAll(map);
        announce();
        emit();
        return Promise.resolve(item);
      },
      remove: function (id) {
        var map = readAll();
        delete map[id];
        writeAll(map);
        announce();
        emit();
        return Promise.resolve();
      },
      clear: function () {
        writeAll({});
        announce();
        emit();
        return Promise.resolve();
      },
      stop: function () {
        stopped = true;
        if (channel) { try { channel.close(); } catch (e) { /* noop */ } }
        if (storageHandler) global.removeEventListener('storage', storageHandler);
        onItems = null;
      }
    };
  }

  /* ─────────────────────────── Supabase 어댑터 ─────────────────────────── */
  function hostOf(url) {
    return String(url || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  }

  function loadSupabaseSdk() {
    if (global.supabase && typeof global.supabase.createClient === 'function') return Promise.resolve();
    return loadScript(SUPABASE_SDK);
  }

  function rowToItem(row) {
    var data = row && row.data && typeof row.data === 'object' ? row.data : {};
    return Object.assign({}, data, { id: row.id, kind: row.kind });
  }

  function createSupabaseStore(room, config) {
    var client = null;
    var channel = null;
    var items = {};
    var onItems = null;
    var onStatus = null;
    var stopped = false;
    var pending = {};
    var pollTimer = null;
    var visHandler = null;
    var lastSig = null;
    var roomKey = config && config.roomKey ? String(config.roomKey) : '';

    function setStatus(next) {
      if (!stopped && onStatus) onStatus(next);
    }

    function emit() {
      if (!stopped && onItems) onItems(Object.assign({}, items));
    }

    function fetchAll(forceEmit) {
      if (!client) return Promise.reject(new Error('아직 연결되지 않았어요.'));
      return client.from(SUPABASE_TABLE).select('*').eq('room', room).limit(2000).then(function (res) {
        if (res && res.error) throw res.error;
        var rows = res && res.data ? res.data : [];
        var sig = rows.map(function (r) { return (r && r.id) + '@' + ((r && r.updated_at) || ''); }).sort().join('|');
        if (!forceEmit && sig === lastSig && !Object.keys(pending).length) return;
        lastSig = sig;
        var next = {};
        rows.forEach(function (row) {
          if (row && row.id) next[row.id] = rowToItem(row);
        });
        Object.keys(pending).forEach(function (id) {
          if (items[id]) next[id] = items[id];
          else delete next[id];
        });
        items = next;
        emit();
      });
    }

    function startPolling() {
      if (pollTimer || stopped) return;
      pollTimer = global.setInterval(function () {
        if (stopped || !client) return;
        if (global.document && global.document.visibilityState === 'hidden') return;
        fetchAll(false).catch(function () { /* 조용히 */ });
      }, POLL_MS);
      if (!visHandler && global.document) {
        visHandler = function () {
          if (!stopped && global.document.visibilityState === 'visible') {
            fetchAll(false).catch(function () { /* noop */ });
          }
        };
        global.document.addEventListener('visibilitychange', visHandler);
      }
    }

    function stopPolling() {
      if (pollTimer) global.clearInterval(pollTimer);
      pollTimer = null;
      if (visHandler && global.document) {
        global.document.removeEventListener('visibilitychange', visHandler);
      }
      visHandler = null;
    }

    function start(itemsCb, statusCb) {
      onItems = itemsCb;
      onStatus = statusCb;
      pending = {};
      lastSig = null;
      setStatus({ state: 'connecting', provider: 'supabase', message: 'Supabase에 연결하는 중…' });

      return loadSupabaseSdk()
        .then(function () {
          if (!global.supabase || typeof global.supabase.createClient !== 'function') {
            throw new Error('Supabase SDK를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
          }
          var clientOpts = {
            auth: { persistSession: false, autoRefreshToken: false }
          };
          if (roomKey) clientOpts.global = { headers: { 'x-room-key': roomKey } };
          client = global.supabase.createClient(config.url, config.anonKey, clientOpts);
          return fetchAll(true);
        })
        .then(function () {
          // Realtime(postgres_changes) 은 커스텀 헤더 x-room-key 를 싣지 못해 RLS 를 통과하지 못한다.
          // 그래서 4초마다 REST 로 다시 읽어 실시간 동기화를 유지한다.
          startPolling();
          setStatus({
            state: 'connected',
            provider: 'supabase',
            message: 'Supabase에 연결됐어요. 4초마다 새로 확인해요.',
            detail: hostOf(config.url)
          });
        });
    }

    function put(item) {
      if (!client) return Promise.reject(new Error('아직 연결되지 않았어요.'));
      items[item.id] = item;
      pending[item.id] = true;
      emit();
      return client.from(SUPABASE_TABLE).upsert({
        id: item.id,
        room: room,
        kind: item.kind || 'item',
        data: item,
        updated_at: new Date().toISOString()
      }).then(function (res) {
        delete pending[item.id];
        if (res && res.error) {
          setStatus({ state: 'error', provider: 'supabase', message: supabaseHint(res.error) });
          throw res.error;
        }
        return item;
      }).catch(function (err) {
        delete pending[item.id];
        throw err;
      });
    }

    function remove(id) {
      if (!client) return Promise.reject(new Error('아직 연결되지 않았어요.'));
      delete items[id];
      pending[id] = true;
      emit();
      return client.from(SUPABASE_TABLE).delete().eq('id', id).eq('room', room).then(function (res) {
        delete pending[id];
        if (res && res.error) {
          setStatus({ state: 'error', provider: 'supabase', message: supabaseHint(res.error) });
          throw res.error;
        }
      }).catch(function (err) {
        delete pending[id];
        throw err;
      });
    }

    return {
      provider: 'supabase',
      room: room,
      start: start,
      put: put,
      remove: remove,
      refresh: function () { return fetchAll(false); },
      stop: function () {
        stopped = true;
        stopPolling();
        pending = {};
        lastSig = null;
        try {
          if (channel && client) client.removeChannel(channel);
        } catch (e) { /* noop */ }
        channel = null;
        client = null;
        onItems = null;
      }
    };
  }

  function supabaseHint(err) {
    var msg = err && err.message ? String(err.message) : '';
    var code = err && err.code ? String(err.code) : '';
    if (code === '42P01' || code === 'PGRST205' || msg.indexOf('does not exist') !== -1 || msg.indexOf('Could not find the table') !== -1) {
      return '테이블을 찾지 못했어요. supabase_setup.sql을 SQL Editor에서 실행해 주세요.';
    }
    if (code === '42501' || msg.toLowerCase().indexOf('row-level security') !== -1 || msg.toLowerCase().indexOf('permission denied') !== -1) {
      return '방 키(x-room-key)가 맞지 않아 막혔어요. 방 비밀번호를 확인해 주세요.';
    }
    return msg || 'Supabase 요청에 실패했어요.';
  }

  /* ─────────────────────────── 방 키 확인 / 새 방 키 등록 (RPC) ─────────────────────────── */
  function rpcUrl(cfg, name) {
    return String((cfg && cfg.url) || '').replace(/\/+$/, '') + '/rest/v1/rpc/' + name;
  }

  function rpcHeaders(cfg, extra) {
    return Object.assign({
      apikey: cfg.anonKey,
      Authorization: 'Bearer ' + cfg.anonKey,
      'Content-Type': 'application/json'
    }, extra || {});
  }

  /** 방 키가 그 방의 열쇠와 맞는지 서버에 확인합니다. (읽기 데이터 없음) */
  function checkRoomKey(room, cfg, key) {
    if (!isSupabaseConfigured(cfg)) return Promise.reject(new Error('Supabase 설정이 없어요.'));
    return fetch(rpcUrl(cfg, 'has_room_access'), {
      method: 'POST',
      headers: rpcHeaders(cfg, { 'x-room-key': String(key || '') }),
      body: JSON.stringify({ target_room: room })
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) { throw new Error('방 키 확인 실패 (' + res.status + ') ' + t.slice(0, 140)); });
      }
      return res.json().then(function (v) { return v === true; });
    });
  }

  /** 아직 키가 없는 새 방에만 방 키를 등록합니다. 성공하면 true. */
  function registerRoomKey(room, cfg, key) {
    if (!isSupabaseConfigured(cfg)) return Promise.reject(new Error('Supabase 설정이 없어요.'));
    return fetch(rpcUrl(cfg, 'register_room_key'), {
      method: 'POST',
      headers: rpcHeaders(cfg),
      body: JSON.stringify({ target_room: room, new_key: String(key || '') })
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) { throw new Error('방 키 등록 실패 (' + res.status + ') ' + t.slice(0, 140)); });
      }
      return res.json().then(function (v) { return v === true; });
    });
  }

  /* ─────────────────────────── Firebase 어댑터 (레거시, 선택) ─────────────────────────── */
  function createFirebaseStore(room, config) {
    var appName = 'joint-office-' + room + '-' + Math.random().toString(36).slice(2, 7);
    var app = null;
    var db = null;
    var itemsRef = null;
    var connectedRef = null;
    var onItems = null;
    var onStatus = null;
    var stopped = false;

    function setStatus(next) {
      if (!stopped && onStatus) onStatus(next);
    }

    function start(itemsCb, statusCb) {
      onItems = itemsCb;
      onStatus = statusCb;
      setStatus({ state: 'connecting', provider: 'firebase', message: 'Firebase에 연결하는 중…' });

      return loadScript(SDK_BASE + 'firebase-app-compat.js')
        .then(function () { return loadScript(SDK_BASE + 'firebase-database-compat.js'); })
        .then(function () {
          if (!global.firebase) throw new Error('Firebase SDK를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
          try {
            app = global.firebase.app(appName);
          } catch (e) {
            app = global.firebase.initializeApp(config, appName);
          }
          db = app.database();
          if (!db) throw new Error('databaseURL이 설정되지 않았어요.');
          itemsRef = db.ref('rooms/' + room + '/items');

          return new Promise(function (resolve, reject) {
            var settled = false;
            var firstSnapshot = true;

            itemsRef.on('value', function (snap) {
              var data = cleanMap(snap.val());
              if (!settled) {
                settled = true;
                setStatus({
                  state: 'connected',
                  provider: 'firebase',
                  message: 'Firebase Realtime Database에 연결됐어요.',
                  detail: (config.databaseURL || '').replace(/^https?:\/\//, '')
                });
                resolve();
              }
              if (!stopped && onItems) onItems(data);
              firstSnapshot = false;
            }, function (err) {
              if (!settled) {
                settled = true;
                reject(err);
              } else {
                setStatus({ state: 'error', provider: 'firebase', message: err && err.message ? err.message : '데이터를 읽지 못했어요.' });
              }
            });

            connectedRef = db.ref('.info/connected');
            connectedRef.on('value', function (snap) {
              if (stopped) return;
              if (snap.val() === true) {
                setStatus({
                  state: 'connected',
                  provider: 'firebase',
                  message: 'Firebase Realtime Database에 연결됐어요.',
                  detail: (config.databaseURL || '').replace(/^https?:\/\//, '')
                });
              } else if (!firstSnapshot) {
                setStatus({ state: 'offline', provider: 'firebase', message: '연결이 끊겨 다시 연결하는 중이에요.' });
              }
            });
          });
        });
    }

    function put(item) {
      if (!itemsRef) return Promise.reject(new Error('아직 연결되지 않았어요.'));
      return itemsRef.child(item.id).set(item).catch(function (err) {
        setStatus({ state: 'error', provider: 'firebase', message: permissionHint(err) });
        throw err;
      });
    }

    function remove(id) {
      if (!itemsRef) return Promise.reject(new Error('아직 연결되지 않았어요.'));
      return itemsRef.child(id).remove().catch(function (err) {
        setStatus({ state: 'error', provider: 'firebase', message: permissionHint(err) });
        throw err;
      });
    }

    return {
      provider: 'firebase',
      room: room,
      start: start,
      put: put,
      remove: remove,
      stop: function () {
        stopped = true;
        if (itemsRef) itemsRef.off();
        if (connectedRef) connectedRef.off();
        try { if (app) app.delete(); } catch (e) { /* noop */ }
        itemsRef = null;
        db = null;
        app = null;
      }
    };
  }

  function permissionHint(err) {
    var code = err && err.code ? String(err.code) : '';
    if (code.indexOf('permission') !== -1 || code === 'PERMISSION_DENIED') {
      return '규칙(Realtime Database Rules)이 쓰기를 막고 있어요. 설정 안내를 확인해 주세요.';
    }
    return err && err.message ? err.message : '알 수 없는 오류가 났어요.';
  }

  /* ─────────────────────────── 설정 파싱 도우미 ─────────────────────────── */
  var FIREBASE_KEYS = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'measurementId'];

  function pickFirebaseKeys(obj) {
    var out = {};
    FIREBASE_KEYS.forEach(function (k) {
      if (obj && typeof obj[k] === 'string' && obj[k].trim()) out[k] = obj[k].trim();
    });
    if (!out.databaseURL && out.projectId) {
      out.databaseURL = 'https://' + out.projectId + '-default-rtdb.firebaseio.com';
    }
    return out;
  }

  /**
   * Firebase 콘솔에서 복사한 설정을 그대로 붙여넣어도 되도록 파싱합니다.
   *   const firebaseConfig = { apiKey: "…", databaseURL: "…" };
   *   { "apiKey": "…" }
   * 둘 다 허용.
   */
  function parseFirebaseConfig(text) {
    if (!text) return null;
    var s = String(text).trim();
    var start = s.indexOf('{');
    var end = s.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    var body = s.slice(start, end + 1);

    var parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch (e) { /* JS 객체 리터럴일 수 있어요 */ }

    if (!parsed) {
      var fixed = body
        .replace(/^\s*\/\/[^\n\r]*$/gm, '')
        .replace(/([{,]\s*)([A-Za-z0-9_$]+)\s*:/g, '$1"$2":')
        .replace(/'/g, '"')
        .replace(/,\s*}/g, '}');
      try {
        parsed = JSON.parse(fixed);
      } catch (e2) {
        return null;
      }
    }

    var picked = pickFirebaseKeys(parsed);
    return isFirebaseConfigured(picked) || picked.projectId ? picked : null;
  }

  function isFirebaseConfigured(cfg) {
    return !!(cfg && typeof cfg.apiKey === 'string' && cfg.apiKey && typeof cfg.databaseURL === 'string' && cfg.databaseURL);
  }

  /* ─────────────────────────── Supabase 설정 도우미 ─────────────────────────── */
  function normalizeSupabaseConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') return null;
    var url = String(cfg.url || cfg.supabaseUrl || '').trim().replace(/\/+$/, '');
    var key = String(cfg.anonKey || cfg.anon_key || cfg.key || '').trim();
    if (!url && !key) return null;
    return { url: url, anonKey: key };
  }

  function isSupabaseConfigured(cfg) {
    if (!cfg) return false;
    var c = normalizeSupabaseConfig(cfg);
    if (!c) return false;
    return /^https:\/\/[^\s]+$/i.test(c.url) && c.anonKey.length >= 20;
  }

  /** 붙여넣은 값에서 Project URL과 anon key를 최대한 뽑아냅니다. */
  function parseSupabaseConfig(text) {
    var s = String(text || '').trim();
    if (!s) return null;
    var urlMatch = s.match(/https:\/\/[a-z0-9.-]+(?::\d+)?/i);
    var keyMatch = s.match(/eyJ[A-Za-z0-9_\-.=]{20,}/) || s.match(/sb_publishable_[A-Za-z0-9_\-]{10,}/);
    var out = normalizeSupabaseConfig({
      url: urlMatch ? urlMatch[0] : '',
      anonKey: keyMatch ? keyMatch[0] : ''
    });
    return out && (out.url || out.anonKey) ? out : null;
  }

  global.JointOfficeStore = {
    createLocalStore: createLocalStore,
    createSupabaseStore: createSupabaseStore,
    createFirebaseStore: createFirebaseStore,
    checkRoomKey: checkRoomKey,
    registerRoomKey: registerRoomKey,
    parseFirebaseConfig: parseFirebaseConfig,
    isFirebaseConfigured: isFirebaseConfigured,
    normalizeSupabaseConfig: normalizeSupabaseConfig,
    isSupabaseConfigured: isSupabaseConfigured,
    parseSupabaseConfig: parseSupabaseConfig,
    supabaseTable: SUPABASE_TABLE,
    sanitizeRoom: sanitizeRoom,
    randomRoomId: randomRoomId
  };
})(window);

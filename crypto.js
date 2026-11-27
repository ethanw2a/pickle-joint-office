/*!
 * 치이카와 합동 피클 비서실 — 방 잠금 · 종단간 암호화(E2E) 도우미
 *
 *  · 비밀번호 → PBKDF2(SHA-256) → AES-GCM 256 키
 *  · 방 정보(kind='room')에는 salt 와 verifier(암호문)만 저장해서 비밀번호를 검증
 *  · 가계부·자산·새 글은 AES-GCM 으로 암호화한 { enc:true, iv, ct } 만 서버로 보냄
 *  · 비밀번호와 키는 기기 밖으로 나가지 않습니다. (서버에는 열쇠가 없어요)
 */
(function (global) {
  'use strict';

  var DEFAULT_ITERATIONS = 210000;
  var VERIFIER_PLAINTEXT = 'pickle-joint-office:room-verifier:v1';
  var VERIFIER_AAD = 'verifier:v1';
  var SALT_BYTES = 16;
  var IV_BYTES = 12;

  function subtle() {
    var c = global.crypto;
    if (!c || !c.subtle) throw new Error('이 브라우저에서는 암호화(Web Crypto)를 사용할 수 없어요.');
    return c.subtle;
  }

  function supported() {
    return !!(global.crypto && global.crypto.subtle && typeof global.TextEncoder === 'function');
  }

  function randomBytes(n) {
    var buf = new Uint8Array(n);
    global.crypto.getRandomValues(buf);
    return buf;
  }

  function bytesToB64(bytes) {
    var arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var s = '';
    for (var i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
    return global.btoa(s);
  }

  function b64ToBytes(b64) {
    var s = global.atob(String(b64 || ''));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function encodeText(text) { return new global.TextEncoder().encode(text); }
  function decodeText(bytes) { return new global.TextDecoder().decode(bytes); }

  function deriveKey(password, saltB64, iterations) {
    var iter = parseInt(iterations, 10) || DEFAULT_ITERATIONS;
    if (iter < 10000) iter = DEFAULT_ITERATIONS;
    var pw = String(password == null ? '' : password);
    return subtle().importKey('raw', encodeText(pw), { name: 'PBKDF2' }, false, ['deriveKey'])
      .then(function (base) {
        return subtle().deriveKey(
          { name: 'PBKDF2', salt: b64ToBytes(saltB64), iterations: iter, hash: 'SHA-256' },
          base,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      });
  }

  function encryptText(key, text, aadText) {
    var iv = randomBytes(IV_BYTES);
    var params = { name: 'AES-GCM', iv: iv };
    if (aadText) params.additionalData = encodeText(aadText);
    return subtle().encrypt(params, key, encodeText(String(text))).then(function (buf) {
      return { iv: bytesToB64(iv), ct: bytesToB64(buf) };
    });
  }

  function decryptText(key, ivB64, ctB64, aadText) {
    var params = { name: 'AES-GCM', iv: b64ToBytes(ivB64) };
    if (aadText) params.additionalData = encodeText(aadText);
    return subtle().decrypt(params, key, b64ToBytes(ctB64)).then(function (buf) {
      return decodeText(buf);
    });
  }

  function makeVerifier(key) {
    return encryptText(key, VERIFIER_PLAINTEXT, VERIFIER_AAD);
  }

  function checkVerifier(key, verifier) {
    if (!verifier || !verifier.iv || !verifier.ct) return Promise.resolve(false);
    return decryptText(key, verifier.iv, verifier.ct, VERIFIER_AAD)
      .then(function (text) { return text === VERIFIER_PLAINTEXT; })
      .catch(function () { return false; });
  }

  /** 새 잠금을 만듭니다: { key, salt, iterations, verifier } */
  function createLock(password) {
    var salt = bytesToB64(randomBytes(SALT_BYTES));
    return deriveKey(password, salt, DEFAULT_ITERATIONS).then(function (key) {
      return makeVerifier(key).then(function (verifier) {
        return { key: key, salt: salt, iterations: DEFAULT_ITERATIONS, verifier: verifier };
      });
    });
  }

  /** 방 정보로 비밀번호를 검증해 키를 돌려줍니다. 틀리면 null. */
  function unlockWithPassword(password, room) {
    if (!room || !room.locked || !room.salt) return Promise.resolve(null);
    if (!password) return Promise.resolve(null);
    return deriveKey(password, room.salt, room.iterations)
      .then(function (key) {
        return checkVerifier(key, room.verifier).then(function (ok) { return ok ? key : null; });
      })
      .catch(function () { return null; });
  }

  function encryptJSON(key, value) {
    return encryptText(key, JSON.stringify(value)).then(function (out) {
      return { enc: true, v: 1, iv: out.iv, ct: out.ct };
    });
  }

  function decryptJSON(key, payload) {
    if (!payload) return Promise.reject(new Error('복호화할 내용이 없어요.'));
    if (!payload.enc) return Promise.resolve(payload);
    return decryptText(key, payload.iv, payload.ct).then(function (text) {
      var value = JSON.parse(text);
      if (!value || typeof value !== 'object') throw new Error('복호화 결과가 올바르지 않아요.');
      return value;
    });
  }

  function isEncrypted(value) {
    return !!(value && value.enc === true && value.iv && value.ct);
  }

  global.JointOfficeCrypto = {
    supported: supported,
    iterations: DEFAULT_ITERATIONS,
    deriveKey: deriveKey,
    createLock: createLock,
    unlockWithPassword: unlockWithPassword,
    makeVerifier: makeVerifier,
    checkVerifier: checkVerifier,
    encryptText: encryptText,
    decryptText: decryptText,
    encryptJSON: encryptJSON,
    decryptJSON: decryptJSON,
    isEncrypted: isEncrypted
  };
})(window);

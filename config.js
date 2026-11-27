/*!
 * 치이카와 합동 피클 비서실 — 설정 파일
 *
 * ── Supabase를 쓰려면 아래 세 줄만 채우면 돼요 ──────────────────────────
 *  1) https://supabase.com 에서 새 프로젝트를 만들고
 *  2) SQL Editor에서 supabase_setup.sql 을 한 번 실행하고
 *  3) 프로젝트 설정(Settings) → API 에서 Project URL 과 anon public 키를 복사
 *
 * 비워 두면 자동으로 '데모 모드'(이 브라우저에만 저장)로 동작해요.
 * 웹페이지의 ⚙️ 설정 창에서 URL/키를 붙여넣어도 똑같이 연결돼요. (그쪽 설정이 우선)
 */
window.JOINT_OFFICE_CONFIG = {
  supabase: {
    url: "https://uvynuojxjnsyzslitkwr.supabase.co",
    anonKey: "sb_publishable_Jca6WSivyo-AvoKC9o-qsg_uavp7KdW"
  },

  /* (선택) Firebase Realtime Database도 같은 화면에서 쓸 수 있어요.
   * Supabase 설정이 비어 있고 아래 값이 채워져 있으면 Firebase로 연결됩니다. */
  firebase: {
    apiKey: "",
    authDomain: "",
    databaseURL: "",
    projectId: "",
    storageBucket: "",
    messagingSenderId: "",
    appId: ""
  },

  /* 주소에 ?room=... 이 없을 때 처음 열릴 방 코드예요. */
  defaultRoom: "chii-house"
};

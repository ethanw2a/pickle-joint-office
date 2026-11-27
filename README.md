# 🎀 치이카와 합동 피클 비서실

피클들이 함께 쓰는 아기자기한 **실시간 합동 비서실** 웹페이지예요.
출근 현황판 · 포스트잇 보드 · 한마디(미니 채팅)를 한 화면에서 같이 쓸 수 있어요.

- 순수 정적 웹앱 (HTML/CSS/JS만) → **GitHub Pages에 폴더째 올리면 끝**
- 백엔드는 **Supabase** (무료 플랜 · Realtime `postgres_changes`)
- Supabase 설정이 없거나 연결이 안 되면 자동으로 **데모 모드**(브라우저 localStorage + 탭 간 실시간)로 동작
- 직접 그린 **오리지널 SVG 마스코트 5종** (모찌·보라·토리·푸딩·피클) — 저작권 걱정 없음

![미리보기](preview.png)

## 파일 구성

| 파일 | 설명 |
| --- | --- |
| `index.html` | 화면 전체 (출근 현황판 · 포스트잇 · 한마디 · 설정 모달) |
| `style.css` | 파스텔 톤 UI, 마스코트 애니메이션, 반응형 |
| `app.js` | 앱 로직 (상태 관리, 렌더링, 프로필·방·설정) |
| `db.js` | 저장소 어댑터 3종 — Supabase / Firebase(선택) / 로컬 데모 |
| `mascots.js` | 오리지널 SVG 마스코트 |
| `config.js` | **Supabase URL · anon key**, 기본 방 코드 |
| `supabase_setup.sql` | 테이블 · RLS · Realtime publication 생성 SQL |

## 1. Supabase 준비 (한 번만)

1. [supabase.com](https://supabase.com) 에서 프로젝트를 만듭니다. (무료 플랜 OK)
2. 대시보드 → **SQL Editor** → `supabase_setup.sql` 내용을 붙여넣고 **Run**.
   - `pickle_items` 테이블, RLS 정책, `supabase_realtime` publication 등록까지 한 번에 돼요.
3. **Settings → API** 에서 값 두 개를 확인합니다.
   - **Project URL** — `https://xxxxxxxx.supabase.co`
   - **anon public**(또는 publishable) 키 — `eyJ…` / `sb_publishable_…`

이 프로젝트에는 이미 아래 값이 `config.js`에 들어 있어서, SQL만 실행하면 바로 실시간으로 동작해요.

```js
supabase: {
  url: "https://uvynuojxjnsyzslitkwr.supabase.co",
  anonKey: "sb_publishable_Jca6WSivyo-AvoKC9o-qsg_uavp7KdW"
}
```

다른 프로젝트로 바꾸고 싶으면 `config.js`를 고치거나, 웹페이지 오른쪽 위 **⚙️ 설정 → 실시간 연결 → Supabase** 에 URL과 키를 붙여넣으면 돼요. (브라우저에 저장되고, 그 설정이 `config.js`보다 우선합니다.)

## 2. 데이터 구조

방(room)마다 모든 항목을 **행 하나씩** 저장해요. 항목 단위로 쓰기 때문에 여러 명이 동시에 써도 서로 덮어쓰지 않아요.

```
public.pickle_items
├─ id         text  (primary key)   예: "note-m3k9x-4f2a", "m-<내id>", "room"
├─ room       text                  예: "chii-house"
├─ kind       text                  'member' | 'note' | 'chat' | 'room'
├─ data       jsonb                 항목 내용 전체
└─ updated_at timestamptz
```

| kind | 내용 | 주요 필드 |
| --- | --- | --- |
| `member` | 출근 중인 피클 | `name`, `char`, `status`, `message`, `updatedAt` |
| `note` | 포스트잇 | `text`, `tag`, `done`, `author`, `char`, `createdAt` |
| `chat` | 한마디 | `text`, `author`, `char`, `createdAt` |
| `room` | 방 정보 | `name` |

- 실시간 구독: `postgres_changes` (`event: '*'`, `table: 'pickle_items'`, `filter: room=eq.<방코드>`)
- 상태 값: `working`(근무 중) · `coffee`(커피 타임) · `errand`(심부름 중) · `meeting`(회의 중) · `away`(자리 비움)
- 태그: `schedule`(#일정) · `errand`(#심부름) · `notice`(#공지) · `chat`(#수다)

## 3. 방(room)과 초대

- 주소의 `?room=` 값이 방 코드예요. 예: `index.html?room=chii-house`
- 방 코드가 다르면 완전히 다른 비서실이 열려요. (같은 Supabase 프로젝트 안에서 가족방·친구방을 나눌 수 있어요)
- **초대 링크 복사** 버튼을 누르면 `?room=`이 붙은 링크가 복사돼요. 링크를 받은 사람은 같은 방으로 들어와요.
- 방 코드는 영문 소문자·숫자·하이픈만 써요. (한글 방 이름은 표시용 이름으로 따로 저장돼요)

## 4. GitHub Pages 배포

1. 저장소에 이 폴더의 파일을 그대로 올립니다. (`index.html`이 루트에 오도록)
2. **Settings → Pages → Build and deployment**
   - Source: `Deploy from a branch`
   - Branch: `main` / 폴더: `/ (root)`
3. 잠시 뒤 `https://<사용자>.github.io/<저장소>/` 로 열려요.

## 5. 보안 주의

- `anon` 키는 원래 공개되는 키예요. 보안은 **RLS 정책**으로 정합니다.
- `supabase_setup.sql`의 정책은 "링크를 아는 사람은 읽고 쓰기 가능"이에요. 가족·친구용으로는 충분하지만, **민감한 개인정보(비밀번호, 주소, 금액 등)는 올리지 마세요.**
- 방을 완전히 비공개로 하고 싶다면 Supabase Auth(로그인)를 붙이고 RLS 정책을 `auth.uid()` 기준으로 바꾸면 돼요.

## 6. 문제 해결

| 증상 | 확인할 것 |
| --- | --- |
| 배지가 `데모 모드 (연결 실패)` | URL·키 오타, 인터넷 연결. 콘솔(F12)의 오류 메시지를 확인하세요. |
| `테이블을 찾지 못했어요` | SQL Editor에서 `supabase_setup.sql`을 실행했는지 |
| `RLS 정책이 막고 있어요` | SQL의 policy 4개(select/insert/update/delete)가 만들어졌는지 |
| 연결은 되는데 새로고침 전엔 안 보여요 | Realtime publication에 테이블이 들어갔는지 (`supabase_setup.sql` 마지막 블록, 또는 Dashboard → Database → Publications에서 `pickle_items` 켜기) |
| 글자가 네모로 보여요 | 인터넷이 막혀 Google Fonts를 못 불러온 경우. 시스템 한글 폰트로 대체돼요. |

## 7. (선택) Firebase도 쓸 수 있어요

`db.js`에는 같은 인터페이스의 Firebase Realtime Database 어댑터도 들어 있어요.
`config.js`의 `firebase` 값을 채우고 Supabase 값을 비우면 Firebase로 연결됩니다. (지금 기본값은 Supabase예요.)

## 크레딧

- 마스코트: 이 프로젝트를 위해 직접 그린 오리지널 SVG (치이카와·하치와레·우사기 느낌의 둥글둥글한 감성만 참고)
- 폰트: [Gowun Dodum, Jua, Gaegu](https://fonts.google.com) (SIL Open Font License)

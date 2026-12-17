# 🎀 치이카와 합동 피클 비서실

피클들이 함께 쓰는 아기자기한 **실시간 합동 비서실** 웹페이지예요.
출근 현황판 · 포스트잇 보드 · 한마디(미니 채팅)에 더해, **부부 합동 가계부 · 자산 관리 · 방 비밀번호 잠금(종단간 암호화)** 이 들어 있어요.

- 순수 정적 웹앱 (HTML/CSS/JS만) → **GitHub Pages에 폴더째 올리면 끝**
- 백엔드는 **Supabase** (무료 플랜 · Realtime `postgres_changes`)
- Supabase 설정이 없거나 연결이 안 되면 자동으로 **데모 모드**(브라우저 localStorage + 탭 간 실시간)로 동작
- 방 비밀번호를 정하면 가계부·자산·새 글은 **Web Crypto(PBKDF2 + AES-GCM)로 암호화**되어 서버에는 암호문만 남아요
- 직접 그린 **오리지널 SVG 마스코트 5종** (모찌·보라·토리·푸딩·피클) — 저작권 걱정 없음

![미리보기](preview.png)

## 파일 구성

| 파일 | 설명 |
| --- | --- |
| `index.html` | 화면 전체 (탭 · 비서실 · 가계부 · 자산관리 · 잠금 화면 · 설정 모달) |
| `style.css` | 파스텔 톤 UI, 마스코트 애니메이션, 반응형 |
| `app.js` | 앱 로직 (상태 관리, 렌더링, 프로필·방·설정·잠금·암복호화) |
| `finance.js` | 부부 합동 가계부 · 자산 관리 화면과 계산 |
| `crypto.js` | 방 잠금 열쇠 유도(PBKDF2) · AES-GCM 암복호화 |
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
├─ kind       text                  'member' | 'note' | 'chat' | 'ledger' | 'asset' | 'room'
├─ data       jsonb                 항목 내용 전체 (잠긴 방이면 암호문)
└─ updated_at timestamptz
```

| kind | 내용 | 주요 필드 |
| --- | --- | --- |
| `member` | 출근 중인 피클 | `name`, `char`, `status`, `message`, `updatedAt` |
| `note` | 포스트잇 | `text`, `tag`, `done`, `author`, `char`, `createdAt` |
| `chat` | 한마디 | `text`, `author`, `char`, `createdAt` |
| `ledger` | 가계부 내역 | `date`, `type`(expense/income), `category`, `amount`, `memo`, `author` |
| `asset` | 자산·부채 항목 | `type`(asset/debt), `subKind`, `name`, `amount`, `owner`, `memo`, `updatedAt` |
| `room` | 방 정보 + 잠금 | `name`, `locked`, `salt`, `iterations`, `verifier` |

방에 비밀번호가 설정되면 `ledger`·`asset`(그리고 새로 쓰는 `note`·`chat`)의 `data`는 아래처럼 **암호문만** 남아요.

```json
{ "id": "ledger-…", "kind": "ledger", "enc": true, "v": 1, "iv": "…", "ct": "…", "updatedAt": 1732… }
```

`room` 행은 잠금 화면을 그리기 위해 평문으로 두고, 비밀번호 확인용 `salt`·`verifier`(암호문)만 담아요. `member`(출근 현황)는 실시간 하트비트라 평문이에요.

- 실시간 동기화: `x-room-key` 헤더가 필요한 RLS 는 Realtime `postgres_changes` 가 통과하지 못해요. 그래서 앱은 4초마다 REST 로 다시 읽어 동기화하고, Realtime 채널도 함께 붙여 둬요.
- 상태 값: `working`(근무 중) · `coffee`(커피 타임) · `errand`(심부름 중) · `meeting`(회의 중) · `away`(자리 비움)
- 태그: `schedule`(#일정) · `errand`(#심부름) · `notice`(#공지) · `chat`(#수다)

## 3. 방(room)과 초대

- 주소의 `?room=` 값이 방 코드예요. 예: `index.html?room=chii-house`
- 방 코드가 다르면 완전히 다른 비서실이 열려요. (같은 Supabase 프로젝트 안에서 가족방·친구방을 나눌 수 있어요)
- **초대 링크 복사** 버튼을 누르면 `?room=`이 붙은 링크가 복사돼요. 링크를 받은 사람은 같은 방으로 들어와요.
- 초대 링크에는 **방 키가 들어가지 않아요.** 방 키는 함께 쓰는 사람에게 따로 알려 주세요. (처음 열 때 방 키 화면에서 넣어요)
- 방 코드는 영문 소문자·숫자·하이픈만 써요. (한글 방 이름은 표시용 이름으로 따로 저장돼요)

## 4. GitHub Pages 배포

1. 저장소에 이 폴더의 파일을 그대로 올립니다. (`index.html`이 루트에 오도록)
2. **Settings → Pages → Build and deployment**
   - Source: `Deploy from a branch`
   - Branch: `main` / 폴더: `/ (root)`
3. 잠시 뒤 `https://<사용자>.github.io/<저장소>/` 로 열려요.

## 5. 방 잠금(종단간 암호화)

1. 방에 처음 들어가면 **“🔒 부부 전용 방 비밀번호를 설정해 주세요”** 안내가 떠요. (`나중에`를 눌러도 되고, `⚙️ 설정 → 방 잠금`에서 언제든 설정할 수 있어요)
2. 비밀번호를 정하면
   - `PBKDF2(SHA-256, 210,000회)` 로 열쇠를 만들고, `salt`·`verifier` 만 방 정보에 저장해요.
   - 가계부·자산 항목(그리고 새로 쓰는 포스트잇·한마디)은 `AES-GCM` 으로 암호화해 `{ enc, iv, ct }` 만 서버로 보내요.
   - 이미 평문으로 저장돼 있던 가계부·자산 항목은 첫 잠금 때 자동으로 다시 암호화해요.
3. 새로고침·새 브라우저에서는 **비밀번호 잠금 화면**을 지나야 들어갈 수 있어요. 열쇠는 그 탭의 메모리에만 있고 어디에도 저장되지 않아요.
4. 상단 탭 오른쪽 **🔒 잠그기** 버튼으로 바로 잠글 수 있고, `⚙️ 설정 → 방 잠금`에서 **비밀번호 변경**도 할 수 있어요. (변경 시 내용을 새 열쇠로 다시 암호화해요)

> ⚠️ **비밀번호를 잊으면 가계부·자산 내용을 아무도 복구할 수 없어요.** 서버에도 열쇠가 없기 때문이에요. 우리 둘만 아는 문장으로 정하고 따로 메모해 두세요.

> 잠긴 방에서도 `member`(출근 현황)와 `room`(방 정보·잠금 정보)은 평문이에요. 이름·상태가 보이지 않게 하려면 방 자체를 따로 쓰거나 Supabase Auth를 붙여 주세요.

## 6. 가계부 · 자산 관리

- 상단 탭 **🏠 비서실 / 📒 가계부 / 💎 자산관리** 로 오가요. (주소 끝 `#ledger`, `#assets` 로도 열려요)
- **가계부**: 월 선택(◀ ▶) · 총 수입/총 지출/잔액 · 카테고리별 지출 비중 막대 · 내역 입력(날짜·구분·카테고리·금액·내용·작성자) · 전체/지출/수입 필터 · 수정/삭제(확인 후)
  - 지출 카테고리: 식비, 카페·간식, 생활·마트, 주거·공과금, 교통·차량, 쇼핑, 의료·건강, 경조사·선물, 기타
  - 수입 카테고리: 급여, 부수입, 금융수입, 기타
- **자산관리**: 총 자산·총 부채·**순자산(총 자산 − 총 부채)** 자동 계산 · 자산 구성 비중 바 · 항목 추가/수정/삭제(자산/부채, 세부 유형, 항목명, 금액, 명의, 메모, 최종 수정일)
- 두 화면 모두 Supabase Realtime으로 부부의 기기끼리 바로 동기화돼요.

## 7. 보안 (방 키 헤더 + RLS)

- `anon` 키는 원래 공개되는 키예요. 이제 데이터 접근은 **방 키(`x-room-key` 헤더)** 로 막아요.
- Supabase `room_keys` 테이블에는 방마다 방 키의 SHA-256 해시만 저장하고 RLS 정책을 0개로 둬서 외부 API 로 조회할 수 없어요.
- 모든 `pickle_items` 요청은 `x-room-key` 헤더를 보내고, RLS 정책이 `public.has_room_access(room)` 으로 검사해요. 키가 없거나 틀리면 조회는 빈 결과(`[]`), 쓰기·수정·삭제는 거부돼요.
- 방 키는 공개 저장소(`config.js`)에 적지 않아요. 처음 방에 들어갈 때 입력한 키는 그 브라우저의 `localStorage` (`pickle-office:room-key:<방코드>`) 에만 기억돼요. ⚙️ 설정 → 🔐 방 키에서 바꿀 수 있어요.
- 15분 안에 20번까지 틀리면 그 방은 10분 동안 잠겨요.
- 방 키와 별개로 **방 잠금(E2E 암호화)** 도 그대로 동작해요. 방 키와 방 비밀번호가 같으면 한 번 입력으로 둘 다 풀려요.
- `member`·`room` 행도 방 키가 있어야 읽을 수 있어요. 다만 잠금(E2E)된 방에서 그 행들은 평문이에요.

## 8. 문제 해결

| 증상 | 확인할 것 |
| --- | --- |
| 배지가 `데모 모드 (연결 실패)` | URL·키 오타, 인터넷 연결. 콘솔(F12)의 오류 메시지를 확인하세요. |
| `테이블을 찾지 못했어요` | SQL Editor에서 `supabase_setup.sql`을 실행했는지 |
| `방 키가 맞지 않아요` | 방 키(방 비밀번호) 확인. 15분에 20번 넘게 틀리면 10분 잠겨요 |
| `연결은 되는데 새로고침 전엔 안 보여요` | 4초 폴링이 도는지(탭이 보일 때만), 네트워크 확인 |
| 비밀번호가 맞는데도 안 열려요 | 한/영·대소문자·공백 확인. 정말 잊었다면 복구할 수 없어요(설계상 서버에 열쇠가 없음). |
| 잠금 화면이 안 뜨고 그냥 열려요 | 그 방에 아직 비밀번호를 설정하지 않았어요. `⚙️ 설정 → 방 잠금`에서 설정하세요. |
| 글자가 네모로 보여요 | 인터넷이 막혀 Google Fonts를 못 불러온 경우. 시스템 한글 폰트로 대체돼요. |

## 9. (선택) Firebase도 쓸 수 있어요

`db.js`에는 같은 인터페이스의 Firebase Realtime Database 어댑터도 들어 있어요.
`config.js`의 `firebase` 값을 채우고 Supabase 값을 비우면 Firebase로 연결됩니다. (지금 기본값은 Supabase예요.)

## 크레딧

- 마스코트: 이 프로젝트를 위해 직접 그린 오리지널 SVG (치이카와·하치와레·우사기 느낌의 둥글둥글한 감성만 참고)
- 폰트: [Gowun Dodum, Jua, Gaegu](https://fonts.google.com) (SIL Open Font License)

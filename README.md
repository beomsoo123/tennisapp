# 코트노트 (tennisapp) — 테니스 레슨 일정관리

테니스 아카데미가 회원의 수강권 잔여 횟수와 레슨 일정을 관리하는 웹 앱입니다.
명세: [`lund/tennisapp_v0.3.md`](lund/tennisapp_v0.3.md)

- **프런트**: Next.js 16 App Router (React 19, Tailwind 4). 모바일 우선, 홈 화면에 추가하면 앱처럼 쓸 수 있습니다 (웹 앱 매니페스트).
- **API**: Next.js Route Handlers (`src/app/api/**`)
- **DB**: MongoDB (Mongoose 9)

## 실행

```bash
cp .env.example .env.local     # 값 확인
npm install
npm run dev                    # http://localhost:3000
```

로컬 MongoDB가 필요합니다 (`brew services start mongodb-community`). standalone 서버에서도 동작합니다.

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build && npm start` | 운영 빌드·실행 |
| `npm test` | 서비스 계층 테스트 (로컬 mongod의 임시 DB 사용, 끝나면 삭제) |
| `npm run lint` / `npm run typecheck` | 정적 검사 |

처음 쓸 때: `/signup`에서 **업체 가입** → 선생님 추가 → 상품 등록 → 회원 등록 → 회원 상세에서 수강권 결제 등록 → 캘린더에서 레슨 등록.
회원은 `/signup`의 **개인 회원** 탭에서 가입한 뒤, 아카데미에서 받은 **6자리 연결 코드**(회원 목록 맨 위에 있음)를 입력하면 그 아카데미 회원으로 자동 등록됩니다. 업체가 미리 등록해 둔 회원과 연락처가 같으면 그 회원에 계정이 연결됩니다.

## 배포 (Vercel)

Vercel 프로젝트 **Settings → Environment Variables**에 아래 값을 넣어야 합니다. 없으면 빌드는 되지만 요청이 500 에러가 됩니다.

| 이름 | 값 |
|---|---|
| `MONGODB_URI` | MongoDB Atlas 접속 주소 (`mongodb+srv://...`). Vercel에서는 로컬 MongoDB에 접속할 수 없습니다. |
| `JWT_SECRET` | 32자 이상 임의 문자열. 예: `openssl rand -base64 48` |
| `APP_URL` | 배포 주소 (예: `https://tennisapp.vercel.app`). 비밀번호 재설정 링크에 쓰입니다. |

Atlas의 **Network Access**에서 Vercel이 접속할 수 있게 `0.0.0.0/0`을 허용해야 합니다 (Vercel은 고정 IP가 없음).

## 구조

```
src/
  app/
    (auth)/          로그인, 가입(업체/회원), 비밀번호 재설정
    (app)/           로그인 후 화면: 대시보드, 캘린더, 회원, 상품, 선생님, 알림 설정, 내 수강권
    api/             Route Handlers — 명세 §6 API (경로 앞에 /api)
  lib/
    services/        비즈니스 규칙. 라우트는 인증·파싱만 하고 여기로 넘긴다
      memberProducts.ts  예약 중 횟수·차감의 원자적 연산 (BR-4, BR-5, BR-8, BR-9)
      lessons.ts         레슨 생성·수정·참여자 상태, 코트 겹침 (BR-6, BR-7, BR-13)
      enrollments.ts     결제 등록, 정기 레슨 생성, 휴회·양도·환불, 수동 조정
      members.ts         회원, 신분확인 사진
      join.ts            개인회원 ↔ 아카데미 연결 코드
      auth.ts            가입, 로그인 잠금, 비밀번호 재설정
    models.ts        Mongoose 스키마
    time.ts          UTC 저장 / KST 표시 변환
tests/               vitest — 명세 §9 테스트 항목
```

## 설계 결정 (명세와 다른 점 포함)

**트랜잭션 없이 정합성 유지.** 로컬 MongoDB가 standalone이라 다중 문서 트랜잭션을 쓸 수 없습니다. 대신:
- 잔여 확인과 예약은 `member_products` 한 문서에 대한 **조건부 원자 업데이트** 하나로 처리합니다. 마지막 1회를 두 요청이 동시에 예약해도 하나만 성공합니다.
- 예약 중 횟수를 `reservedCount` 카운터로 유지합니다. 잔여 = `totalCount − usedCount − reservedCount`.
- 참여자 상태 변경은 "이전 상태가 RESERVED일 때만" 조건으로 바꾼 뒤 차감하므로, 같은 완료 요청이 두 번 와도 한 번만 차감합니다.
- 여러 단계에 걸친 작업(단체 레슨 생성, 정기 레슨 생성)은 실패하면 앞 단계를 되돌리는 보상 처리를 합니다.

**코트 겹침 (BR-6).** 레슨이 차지하는 10분 단위 슬롯마다 `court_slots` 문서를 넣고 `(academyId, slotStart)` 유니크 인덱스로 막습니다. 동시 요청에도 겹치는 레슨은 하나만 들어갑니다. 그래서 **레슨 시작 시각은 10분 단위**여야 합니다. *(명세에 없는 제약. 기본값으로 정함)*

**컬렉션 구성.** `product_pauses`, `fixed_schedules`는 `member_products` 문서 안에, `lesson_participants`는 `lessons` 문서 안에 넣었습니다. 휴회 확인을 예약 업데이트와 같은 원자 연산에 넣기 위해서입니다.

**휴회 = 기간.** `PAUSED`를 상태값으로 두지 않고 휴회 기간 목록으로 표현합니다. 기간이 지나면 따로 처리하지 않아도 다시 쓸 수 있고, "지금 정지 중"은 오늘 날짜로 계산합니다.

**그 밖의 기본값**
- 회원이 자기 예약을 모두 취소해 참여자가 없어지면 레슨도 취소되고 코트가 비워집니다.
- 차감된 참여자가 있는 레슨은 시간 이동과 레슨 전체 취소를 막습니다 (정정은 수동 조정).
- 양도·환불·회원 삭제는 **앞으로 시작할** 예약만 취소합니다. 이미 지난 미처리 예약은 남겨 두어 업체가 나중에 완료·노쇼로 정리할 수 있습니다.
- 양도하면 남은 횟수(`totalCount − usedCount − 지난 미처리 예약`)로 받는 회원에게 새 수강권을 만듭니다. 기간 끝(`endsOn`)은 그대로 이어받습니다. 기간이 끝난 수강권은 남은 횟수가 소멸하므로 양도할 수 없습니다.
- 회원 계정은 본인 **쿠폰형** 예약만, 레슨 **시작 전에만** 취소할 수 있습니다.
- 비밀번호를 재설정하면 그 전에 발급된 토큰은 모두 무효가 됩니다.
- 5회 실패로 잠긴 계정은 429 `TOO_MANY_REQUESTS`로 응답합니다.
- 명세 §12의 미결정 항목은 모두 명세의 "기본안"을 따랐습니다.

**인증.** 로그인 응답에 토큰을 주고(명세 FR-A2), 웹에서는 같은 토큰을 httpOnly 쿠키로도 설정합니다. API는 `Authorization: Bearer` 헤더와 쿠키 둘 다 받습니다.

## 아직 안 된 것

| 항목 | 상태 |
|---|---|
| 푸시 알림 발송 (§4.11) | 사용자별 설정 저장·화면은 완료. 실제 발송(Web Push/APNs)과 예약 작업은 미구현 |
| 비밀번호 재설정 메일 | 토큰 발급·재설정 완료. 메일은 `src/lib/mailer.ts`에서 **서버 콘솔에 출력**만 함. 메일 서비스 연결 필요 |
| 신분확인 사진 저장소 | `STORAGE_DIR`(기본 `./storage`) 로컬 디스크 + 업체 계정 전용 API. 운영 시 S3 등 비공개 저장소 + 서명 URL로 교체 권장 |
| IP 요청 제한 | 프로세스 메모리 기반. 서버를 여러 대 띄우면 Redis 등으로 옮겨야 함 |
| 정기 레슨 회차 예외 처리 (§12-Q5) | 명세대로 MVP 제외. 개별 회차는 캘린더에서 일반 레슨처럼 이동·취소 가능 |
| iOS 네이티브 앱 | 웹 앱(PWA)만. 같은 API로 네이티브 앱을 붙일 수 있음 |

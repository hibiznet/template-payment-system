# Template Payment System

Node + Express + MariaDB로 구성한 SaaS형 템플릿 결제 시스템 샘플입니다.

실제 PG사는 연결하지 않았고, `src/services/mockPaymentService.js`에서 승인 대기와 승인 응답을 모의 처리합니다. 관리자 취소/환불도 실제 PG 환불 API가 아니라 템플릿용 환불 산정 및 상태 기록 기능입니다.

## 포함 기능

- 회원 로그인
  - 게스트: `guest@example.com / guest123`
  - 관리자: `admin@example.com / admin123`
- SaaS형 상품 3개
  - Basic / Pro / Enterprise
- 상품별 이용기간
  - Basic: 15일
  - Pro: 6개월
  - Enterprise: 1년
- 관리자 상품 이용기간 설정
  - 기간 값 직접 입력
  - 단위: 일 / 개월 / 년
- 상품 선택 후 결제 요청 생성
- 결제 진행 화면
  - 진행률 표시
  - 모의 게이트웨이 승인 요청
  - 결제 완료 시 `service_started_at`, `service_expires_at` 자동 저장
  - 완료 팝업
- 활성 이용권 결제 제한
  - 이용기간이 남아 있으면 동일 상품 재결제 차단
  - 이용기간이 남아 있으면 하위 상품 결제 차단
  - 현재 상품보다 높은 상품은 업그레이드 결제로 허용
  - UI 버튼 차단 + 서버 라우트 재검증
- 관리자 결제 취소/환불 산정
  - 결제 완료 건 선택 취소
  - 취소일 기록
  - 전체 이용일수 / 사용일수 / 잔여일수 계산
  - 잔여일수 기준 환불액 계산
  - 환불 상태 기록
- 로그인 시 이용기간 만료 확인
  - 최근 완료 결제의 이용기간이 지난 경우 재결제 안내 팝업 표시
- 마이페이지
  - 현재 이용 상품 / 최근 만료 상품 확인
  - 상품 이용기간, 시작일, End Date, 남은 기간 확인
  - 결제 구분: 신규 / 재결제 / 업그레이드
  - 취소 건의 취소일, 사용일수, 잔여일수, 환불액 확인
- 관리자 대시보드
  - 회원 수, 활성 상품 수, 결제 건수, 승인 금액
  - 취소 건수, 환불 금액
  - 최근 전체 결제, 결제 구분, End Date, 남은 기간, 취소/환불 정보 확인

## 기술 스택

- Node.js 18+
- Express 4
- EJS
- MariaDB
- mysql2
- express-session

## 폴더 구조

```text
template-payment-system/
  database/
    schema.sql
    migration_add_usage_period.sql
    migration_add_upgrade_guard.sql
    migration_add_admin_cancel_refund.sql
  public/
    css/styles.css
  src/
    config/db.js
    middleware/auth.js
    routes/
      auth.js
      products.js
      payments.js
      mypage.js
      admin.js
    services/
      mockPaymentService.js
      passwordService.js
      subscriptionService.js
      refundService.js
    views/
      partials/
      login.ejs
      products.ejs
      payment-progress.ejs
      mypage.ejs
      admin.ejs
      admin-product-periods.ejs
      admin-payment-cancel.ejs
      error.ejs
    server.js
  .env.example
  package.json
```

## 신규 설치 실행 방법

### 1. MariaDB 준비

PowerShell에서는 `<` 리다이렉션이 바로 동작하지 않을 수 있으므로 Windows에서는 `cmd /c`를 사용합니다.

```powershell
cmd /c "mysql -u root -p < database\schema.sql"
```

또는 MariaDB 클라이언트에 접속한 뒤 직접 실행합니다.

```sql
source D:/DEV_NODE/template-payment-system/database/schema.sql;
```

### 2. 환경변수 설정

```bash
cp .env.example .env
```

`.env`에서 DB 접속 정보를 수정합니다.

```env
APP_PORT=3000
APP_SESSION_SECRET=change-this-session-secret

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=template_payment_system
```

### 3. 패키지 설치 및 실행

```bash
npm install
npm run dev
```

운영 실행은 다음 명령을 사용합니다.

```bash
npm start
```

브라우저에서 접속합니다.

```text
http://localhost:3000
```

## 기존 버전에서 업그레이드하는 방법

### v1.0에서 바로 업그레이드

기존 결제 템플릿에 이용기간 기능이 아직 없다면 아래 순서대로 실행하세요.

```powershell
cmd /c "mysql -u root -p < database\migration_add_usage_period.sql"
cmd /c "mysql -u root -p < database\migration_add_upgrade_guard.sql"
cmd /c "mysql -u root -p < database\migration_add_admin_cancel_refund.sql"
```

### 직전 버전에서 업그레이드

이미 이용기간과 업그레이드 차단 기능을 적용한 상태라면 아래 파일만 실행하면 됩니다.

```powershell
cmd /c "mysql -u root -p < database\migration_add_admin_cancel_refund.sql"
```

마이그레이션은 다음 컬럼을 추가합니다.

- `canceled_at`
- `cancel_reason`
- `canceled_by_user_id`
- `total_service_days`
- `used_days`
- `remaining_days`
- `refund_amount`
- `refund_status`
- `refunded_at`

## 주요 화면 흐름

```text
/login
  -> 샘플 계정 로그인
  -> 최근 완료 결제가 만료된 경우 재결제 팝업 표시
/products
  -> 현재 활성 이용권 확인
  -> 동일/하위 상품 결제 버튼 비활성화
  -> 상위 상품은 업그레이드 결제 허용
/payments/:id/progress
  -> 결제 진행 화면
  -> 서버에서 활성 이용권을 다시 검증
  -> 모의 승인 처리
  -> 이용기간 만료일 계산
  -> 완료 팝업
/mypage
  -> 현재 이용 상품, 상품 기간, 시작일, End Date, 남은 기간 확인
  -> 취소 건의 취소일, 사용일수, 잔여일수, 환불액 확인
/admin
  -> 관리자 계정만 접근 가능
  -> 결제 완료 건의 취소/환불 버튼 제공
/admin/payments/:id/cancel
  -> 취소 전 환불 산정 미리보기
  -> 취소 사유 입력
  -> 결제 상태 CANCELED 및 환불 정보 저장
/admin/product-periods
  -> 상품별 이용기간 설정
```

## 결제 제한 정책

현재 상품 순위는 `products.sort_order` 기준입니다.

| 상품 | sort_order | 의미 |
| --- | ---: | --- |
| Basic | 1 | 기본 상품 |
| Pro | 2 | Basic의 상위 상품 |
| Enterprise | 3 | Pro의 상위 상품 |

활성 이용권은 다음 조건으로 판단합니다.

```sql
status = 'COMPLETED'
AND service_expires_at IS NOT NULL
AND service_expires_at > NOW()
```

정책은 다음과 같습니다.

| 현재 활성 상품 | 선택 상품 | 처리 |
| --- | --- | --- |
| 없음 | Basic/Pro/Enterprise | 신규 결제 허용 |
| 만료됨 | Basic/Pro/Enterprise | 재결제 허용 |
| Basic | Basic | 차단 |
| Basic | Pro/Enterprise | 업그레이드 허용 |
| Pro | Basic/Pro | 차단 |
| Pro | Enterprise | 업그레이드 허용 |
| Enterprise | Basic/Pro/Enterprise | 차단 |

관리자가 결제 완료 건을 취소하면 해당 결제는 `CANCELED`가 되므로 활성 이용권 판단에서 제외됩니다.

## 취소/환불 산정 정책

이 프로젝트의 환불은 실제 PG 환불이 아닌 템플릿용 산정 로직입니다.

```text
전체 이용일수 = ceil((service_expires_at - service_started_at) / 1일)
사용일수 = ceil((canceled_at - service_started_at) / 1일)
잔여일수 = max(전체 이용일수 - 사용일수, 0)
환불액 = 결제금액 × 잔여일수 / 전체 이용일수
```

- 부분 사용일은 1일 사용으로 계산합니다.
- 이미 End Date가 지난 결제는 잔여일수 0일, 환불액 0원으로 계산됩니다.
- KRW 환불액은 원 단위로 반올림합니다.
- 취소 처리 시 `payments.status`는 `CANCELED`, `refund_status`는 `REFUNDED`로 저장됩니다.
- 운영 PG 연동 시 `refund_status`는 `PENDING` 또는 별도 상태로 확장하고, PG 환불 성공 웹훅 수신 후 `REFUNDED`로 확정하는 구조가 적합합니다.

## DB 설계 요약

### users

| 컬럼 | 설명 |
| --- | --- |
| id | 회원 PK |
| email | 로그인 이메일 |
| name | 회원명 |
| role | guest 또는 admin |
| password_hash | Node crypto scrypt 기반 비밀번호 해시 |

### products

| 컬럼 | 설명 |
| --- | --- |
| id | 상품 PK |
| code | basic/pro/enterprise 코드 |
| name | 상품명 |
| monthly_price | 월 과금액 |
| features | JSON 기능 목록 |
| sort_order | 상품 등급 순위. 업그레이드 판정 기준 |
| usage_period_value | 이용기간 값 |
| usage_period_unit | DAY/MONTH/YEAR |
| is_active | 판매 가능 여부 |

### payments

| 컬럼 | 설명 |
| --- | --- |
| id | 결제 PK |
| user_id | 결제 회원 |
| product_id | 결제 상품 |
| order_no | 주문번호 |
| payment_key | 승인번호/결제키 |
| provider | 결제 제공자 |
| method | 결제수단 |
| amount | 결제금액 |
| status | READY/PROCESSING/COMPLETED/FAILED/CANCELED |
| payment_kind | NEW/RENEWAL/UPGRADE |
| approved_at | 승인일시 |
| service_started_at | 이용 시작일시 |
| service_expires_at | 이용 종료일시, End Date |
| canceled_at | 관리자 취소일시 |
| cancel_reason | 취소 사유 |
| canceled_by_user_id | 취소 처리 관리자 |
| total_service_days | 전체 이용일수 |
| used_days | 취소 시점 기준 사용일수 |
| remaining_days | 취소 시점 기준 잔여일수 |
| refund_amount | 환불 산정 금액 |
| refund_status | NONE/CALCULATED/REFUNDED |
| refunded_at | 환불 처리일시 |
| raw_response | PG 응답 원문 JSON |

## 실제 PG 연동 시 교체 지점

1. `src/services/mockPaymentService.js`
   - `approvePayment()` 내부를 실제 PG 승인 API 호출로 변경합니다.
2. `src/services/refundService.js`
   - 내부 환불 산정 정책을 서비스 약관에 맞게 변경합니다.
3. `src/routes/payments.js`
   - `POST /payments/:id/process`에서 클라이언트 결제 인증값을 받아 승인 API에 전달하도록 수정합니다.
4. `src/routes/admin.js`
   - `POST /admin/payments/:id/cancel`에서 실제 PG 취소/환불 API를 호출하도록 확장합니다.
5. 웹훅 라우트 추가
   - 결제 취소, 환불, 실패, 정산 이벤트 수신용 `/webhooks/payment-provider` 같은 엔드포인트를 추가합니다.
6. 세션 저장소 교체
   - 현재는 샘플용 MemoryStore입니다. 운영에서는 Redis 또는 DB 기반 세션 저장소를 사용하세요.

## 보안/운영 메모

- 이 프로젝트는 템플릿/샘플 목적입니다.
- HTTPS, CSRF 방어, 요청 검증, 결제 금액 재검증, 웹훅 서명 검증은 운영 적용 전 반드시 추가해야 합니다.
- 결제 금액은 클라이언트 입력값을 신뢰하지 않고 DB의 상품 가격 기준으로 생성합니다.
- 결제 제한은 UI뿐 아니라 `POST /payments/create`, `POST /payments/:id/process`에서 서버 측으로 재검증합니다.
- 관리자 환불은 운영 적용 시 권한 분리, 이중 확인, 감사 로그, PG 환불 결과 검증을 추가하는 편이 안전합니다.

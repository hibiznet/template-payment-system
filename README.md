# Template Payment System

Node + Express + MariaDB로 구성한 SaaS형 템플릿 결제 시스템 샘플입니다.

실제 PG사는 연결하지 않았고, `src/services/mockPaymentService.js`에서 승인 대기와 승인 응답을 모의 처리합니다. 토스페이먼츠, 아임포트/포트원, KG이니시스 등 실제 PG 연동 시 이 파일과 결제 콜백/웹훅 라우트를 교체하면 됩니다.

## 포함 기능

- 회원 로그인
  - 게스트: `guest@example.com / guest123`
  - 관리자: `admin@example.com / admin123`
- SaaS형 상품 3개
  - Basic / Pro / Enterprise
- 상품 선택 후 결제 요청 생성
- 결제 진행 화면
  - 진행률 표시
  - 모의 게이트웨이 승인 요청
  - 완료 팝업
- 마이페이지
  - 결제 상품, 주문번호, 금액, 상태, 승인번호, 승인일시 확인
- 관리자 대시보드
  - 회원 수, 활성 상품 수, 결제 건수, 승인 금액
  - 최근 전체 결제 내역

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
    views/
      partials/
      login.ejs
      products.ejs
      payment-progress.ejs
      mypage.ejs
      admin.ejs
      error.ejs
    server.js
  .env.example
  package.json
```

## 실행 방법

### 1. MariaDB 준비

MariaDB에 접속한 뒤 스키마를 실행합니다.

```bash
mysql -u root -p < database/schema.sql
```

또는 MariaDB 클라이언트에서 직접 실행해도 됩니다.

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

## 주요 화면 흐름

```text
/login
  -> 샘플 계정 로그인
/products
  -> Basic / Pro / Enterprise 상품 선택
/payments/:id/progress
  -> 결제 진행 화면, 모의 승인 처리, 완료 팝업
/mypage
  -> 결제 정보 확인
/admin
  -> 관리자 계정만 접근 가능
```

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
| approved_at | 승인일시 |
| raw_response | PG 응답 원문 JSON |

## 실제 PG 연동 시 교체 지점

1. `src/services/mockPaymentService.js`
   - `approvePayment()` 내부를 실제 PG 승인 API 호출로 변경합니다.
2. `src/routes/payments.js`
   - `POST /payments/:id/process`에서 클라이언트 결제 인증값을 받아 승인 API에 전달하도록 수정합니다.
3. 웹훅 라우트 추가
   - 결제 취소, 환불, 실패, 정산 이벤트 수신용 `/webhooks/payment-provider` 같은 엔드포인트를 추가합니다.
4. 세션 저장소 교체
   - 현재는 샘플용 MemoryStore입니다. 운영에서는 Redis 또는 DB 기반 세션 저장소를 사용하세요.

## 보안/운영 메모

- 이 프로젝트는 템플릿/샘플 목적입니다.
- HTTPS, CSRF 방어, 요청 검증, 결제 금액 재검증, 웹훅 서명 검증은 운영 적용 전 반드시 추가해야 합니다.
- 결제 금액은 클라이언트 입력값을 신뢰하지 않고 DB의 상품 가격 기준으로 생성합니다.
- 결제 승인 후 `payments.raw_response`에 PG 응답 원문을 저장하도록 설계했습니다.

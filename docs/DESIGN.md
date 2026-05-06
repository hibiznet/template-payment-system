# 기획 및 설계 문서

## 1. 서비스 개요

템플릿 결제 시스템은 SaaS 플랜 판매 화면, 결제 플로우, 상품 이용기간 관리, 만료 후 재결제 안내, 활성 이용권의 중복 결제 차단, 상위 상품 업그레이드 결제, 관리자 결제 취소/환불 산정을 빠르게 검증하기 위한 샘플 애플리케이션입니다.

회원은 샘플 계정으로 로그인하고 Basic/Pro/Enterprise 중 하나를 선택합니다. 결제 완료 후 마이페이지에서 현재 상품, 상품 이용기간, 시작일, End Date, 남은 기간, 결제 구분, 취소/환불 내역을 확인합니다.

관리자는 결제 완료 건을 선택해 취소 처리할 수 있고, 시스템은 취소일 기준으로 사용일수, 잔여일수, 환불액을 계산하여 저장합니다.

## 2. 사용자 역할

| 역할 | 설명 | 접근 화면 |
| --- | --- | --- |
| guest | 일반 회원 샘플 계정 | 상품, 결제, 마이페이지 |
| admin | 관리자 샘플 계정 | 상품, 결제, 마이페이지, 관리자 대시보드, 이용기간 설정, 결제 취소/환불 |

## 3. 상품/이용기간 정책

| 상품 | 등급 순위 | 기본 이용기간 | 설정 가능 단위 |
| --- | ---: | ---: | --- |
| Basic | 1 | 15일 | 일, 개월, 년 |
| Pro | 2 | 6개월 | 일, 개월, 년 |
| Enterprise | 3 | 1년 | 일, 개월, 년 |

관리자는 `/admin/product-periods`에서 상품별 이용기간 값을 변경할 수 있습니다. 변경된 값은 신규 결제 승인 시점부터 적용됩니다. 이미 완료된 결제의 `service_expires_at`은 결제 당시 확정된 만료일로 유지합니다.

## 4. 결제 제한 및 업그레이드 정책

활성 이용권은 다음 조건으로 판단합니다.

```sql
status = 'COMPLETED'
AND service_expires_at IS NOT NULL
AND service_expires_at > NOW()
```

활성 이용권이 있으면 결제 정책은 다음과 같습니다.

| 현재 활성 상품 | 선택 상품 | 처리 |
| --- | --- | --- |
| 없음 | Basic/Pro/Enterprise | 신규 결제 허용 |
| 만료됨 | Basic/Pro/Enterprise | 재결제 허용 |
| Basic | Basic | 차단 |
| Basic | Pro/Enterprise | 업그레이드 허용 |
| Pro | Basic/Pro | 차단 |
| Pro | Enterprise | 업그레이드 허용 |
| Enterprise | Basic/Pro/Enterprise | 차단 |

이 정책은 두 계층에서 적용합니다.

1. `/products` 화면에서 버튼 비활성화 및 업그레이드 안내 표시
2. `POST /payments/create`, `POST /payments/:id/process` 서버 라우트에서 재검증

관리자 취소로 `CANCELED`가 된 결제는 활성 이용권 판단에서 제외됩니다.

## 5. 관리자 취소/환불 정책

관리자는 `/admin`의 최근 결제 목록에서 `COMPLETED` 상태의 결제 건을 선택해 취소/환불 산정 화면으로 이동합니다.

### 취소 가능 조건

| 조건 | 처리 |
| --- | --- |
| `status = COMPLETED` | 취소/환불 산정 가능 |
| `READY`, `PROCESSING`, `FAILED`, `CANCELED` | 관리자 취소/환불 처리 불가 |

### 환불 산정 공식

```text
전체 이용일수 = ceil((service_expires_at - service_started_at) / 1일)
사용일수 = ceil((canceled_at - service_started_at) / 1일)
잔여일수 = max(전체 이용일수 - 사용일수, 0)
환불액 = 결제금액 × 잔여일수 / 전체 이용일수
```

- 부분 사용일은 1일 사용으로 계산합니다.
- End Date가 이미 지난 결제는 잔여일수 0일, 환불액 0원으로 계산합니다.
- KRW 환불액은 원 단위로 반올림합니다.
- 템플릿에서는 취소 버튼 클릭 시 `refund_status = 'REFUNDED'`로 즉시 저장합니다.
- 실제 PG 연동 시에는 `PENDING` 또는 별도 상태를 두고 PG 환불 성공 웹훅 수신 후 환불 완료로 확정하는 구조가 적합합니다.

## 6. 핵심 사용자 시나리오

### 일반 회원 신규 결제

1. `/login`에서 `guest@example.com / guest123`으로 로그인
2. `/products`에서 SaaS 플랜 선택
3. 서버가 활성 이용권 유무를 확인
4. 활성 이용권이 없거나 만료된 경우 결제 요청 생성
5. `/payments/:id/progress`에서 결제 진행 화면 표시
6. 프론트엔드가 `/payments/:id/process` API 호출
7. 서버가 결제 직전 활성 이용권을 다시 확인
8. 모의 PG 승인 처리
9. 결제 승인 시점 기준으로 이용 시작일과 End Date 계산
10. 완료 팝업 표시 후 `/mypage`로 이동

### 일반 회원 업그레이드 결제

1. Basic 또는 Pro 활성 이용권이 있는 상태로 `/products` 진입
2. 동일/하위 상품은 비활성화
3. 상위 상품 카드에 업그레이드 결제 버튼 표시
4. 업그레이드 결제 완료 시 `payments.payment_kind = 'UPGRADE'` 저장
5. 마이페이지의 현재 이용 상품은 새로 결제된 상위 상품 기준으로 표시

### 일반 회원 재결제

1. 로그인 시 최근 완료 결제의 End Date가 지난 경우 재결제 안내 팝업 표시
2. `/products`에서 원하는 상품 결제 가능
3. 결제 완료 시 `payments.payment_kind = 'RENEWAL'` 저장

### 관리자 이용기간 설정

1. `/login`에서 `admin@example.com / admin123`으로 로그인
2. `/admin/product-periods` 접속
3. 상품별 이용기간 값과 단위 선택
4. 저장 후 신규 결제부터 변경된 기간 적용

### 관리자 결제 취소/환불

1. `/login`에서 `admin@example.com / admin123`으로 로그인
2. `/admin`에서 최근 결제 목록 확인
3. `COMPLETED` 결제 건의 `취소/환불` 버튼 클릭
4. `/admin/payments/:id/cancel`에서 취소일, 사용일수, 잔여일수, 환불액 미리보기 확인
5. 취소 사유 입력 후 확정
6. 결제 상태를 `CANCELED`로 변경
7. 취소일, 사용일수, 잔여일수, 환불액, 환불 상태를 저장
8. 관리자 대시보드와 마이페이지에서 취소/환불 정보 확인

## 7. 화면 설계

| 화면 | URL | 설명 |
| --- | --- | --- |
| 로그인 | `/login` | 샘플 계정 입력 및 로그인 |
| 상품 선택 | `/products` | Basic/Pro/Enterprise 가격 카드, 현재 이용권, 업그레이드 가능 여부 표시 |
| 결제 진행 | `/payments/:id/progress` | 진행률, 결제 구분, 이용기간 계산, 완료 팝업 |
| 마이페이지 | `/mypage` | 현재 상품, 상품 기간, 시작일, End Date, 남은 기간, 결제/취소/환불 내역 |
| 관리자 | `/admin` | 전체 결제 현황, 결제 구분, End Date, 남은 기간, 취소/환불 현황 |
| 이용기간 설정 | `/admin/product-periods` | 상품별 이용기간 값/단위 설정 |
| 결제 취소/환불 | `/admin/payments/:id/cancel` | 취소 전 환불 산정 미리보기 및 취소 확정 |

## 8. API/라우트 설계

| Method | Path | 인증 | 설명 |
| --- | --- | --- | --- |
| GET | `/login` | 없음 | 로그인 화면 |
| POST | `/login` | 없음 | 로그인 처리 및 만료 결제 확인 |
| POST | `/logout` | 로그인 | 로그아웃 |
| GET | `/products` | 로그인 | 상품 목록, 현재 활성 이용권, 결제 가능 상태 표시 |
| POST | `/payments/create` | 로그인 | 결제 요청 생성 전 활성 이용권/업그레이드 검증 |
| GET | `/payments/:id/progress` | 로그인 | 결제 진행 화면 |
| POST | `/payments/:id/process` | 로그인 | 모의 결제 승인 처리 전 활성 이용권 재검증 및 이용기간 저장 |
| GET | `/mypage` | 로그인 | 본인 결제/이용기간/End Date/취소/환불 내역 |
| GET | `/admin` | 관리자 | 전체 결제 및 취소/환불 현황 |
| GET | `/admin/product-periods` | 관리자 | 상품별 이용기간 설정 화면 |
| POST | `/admin/product-periods` | 관리자 | 상품별 이용기간 수정 |
| GET | `/admin/payments/:id/cancel` | 관리자 | 결제 취소/환불 산정 화면 |
| POST | `/admin/payments/:id/cancel` | 관리자 | 결제 취소 및 환불 정보 저장 |

## 9. 결제 상태 모델

```text
READY
  -> PROCESSING
    -> COMPLETED
    -> FAILED
    -> CANCELED

COMPLETED
  -> CANCELED  관리자 취소/환불 처리
```

중복 결제 또는 동일/하위 상품 결제가 서버 검증에서 걸리면 해당 결제 요청은 `CANCELED`로 변경될 수 있습니다. 관리자 취소도 같은 `CANCELED` 상태를 사용하지만, `canceled_at`, `refund_status`, `refund_amount` 유무로 환불 처리 건을 구분합니다.

## 10. 이용기간 상태 모델

```text
결제 COMPLETED
  -> service_started_at = approved_at
  -> service_expires_at = approved_at + 상품 이용기간

로그인
  -> 최근 COMPLETED 결제 조회
  -> service_expires_at <= 현재시각이면 재결제 팝업 표시

상품 선택
  -> 활성 COMPLETED 결제 조회
  -> 선택 상품 sort_order와 현재 상품 sort_order 비교

관리자 취소
  -> status = CANCELED
  -> 활성 COMPLETED 결제 조회 대상에서 제외
```

이 템플릿은 가장 높은 등급의 활성 완료 결제를 현재 이용권으로 간주합니다. 복수 상품 동시 이용, 자동 연장, 구독권 누적 연장 방식이 필요하면 별도의 `subscriptions` 테이블을 추가하는 구조가 적합합니다.

## 11. 데이터베이스 설계

```text
users 1 ── N payments N ── 1 products
users 1 ── N payments.canceled_by_user_id
```

- `users`: 샘플 회원/관리자 계정
- `products`: SaaS 가격제 상품, 등급 순위, 기본 이용기간 설정
- `payments`: 결제 요청, 진행상태, 승인번호, PG 응답 원문, 이용 시작/종료일, 결제 구분, 취소/환불 산정 정보

### products 주요 컬럼

| 컬럼 | 설명 |
| --- | --- |
| sort_order | 상품 등급 순위. 업그레이드 판정 기준 |
| usage_period_value | 이용기간 값 |
| usage_period_unit | DAY, MONTH, YEAR |

### payments 주요 컬럼

| 컬럼 | 설명 |
| --- | --- |
| payment_kind | NEW, RENEWAL, UPGRADE |
| service_started_at | 이용 시작일시 |
| service_expires_at | 이용 종료일시, End Date |
| canceled_at | 관리자 취소일시 |
| cancel_reason | 취소 사유 |
| canceled_by_user_id | 취소 처리 관리자 ID |
| total_service_days | 전체 이용일수 |
| used_days | 취소 시점 기준 사용일수 |
| remaining_days | 취소 시점 기준 잔여일수 |
| refund_amount | 환불 산정 금액 |
| refund_status | NONE, CALCULATED, REFUNDED |
| refunded_at | 환불 처리일시 |

## 12. 서비스 모듈 설계

| 파일 | 역할 |
| --- | --- |
| `subscriptionService.js` | 이용기간 계산, 만료 판단, 업그레이드/재결제 판정 |
| `refundService.js` | 취소일 기준 사용일수, 잔여일수, 환불액 산정 |
| `mockPaymentService.js` | 모의 PG 승인 처리 |
| `passwordService.js` | 샘플 계정 비밀번호 검증 |

## 13. 보안 설계 기준

- 비밀번호는 Node `crypto.scryptSync` 기반 해시로 저장
- 결제 금액은 클라이언트 값이 아니라 DB 상품 가격으로 생성
- 이용기간은 클라이언트 값이 아니라 DB 상품 설정 기준으로 계산
- 업그레이드 여부는 클라이언트 값이 아니라 DB의 `sort_order` 기준으로 계산
- 환불액은 클라이언트 값이 아니라 서버의 결제금액, 시작일, 종료일, 취소일 기준으로 계산
- 결제 제한은 UI와 서버 라우트에서 모두 검증
- 마이페이지 결제 조회는 본인 결제만 허용
- 관리자 취소/환불 화면은 `role = admin`만 접근 가능
- 운영 전 CSRF, HTTPS, PG 웹훅 서명 검증, 세션 저장소 교체 필요

## 14. 확장 포인트

- 실제 PG 승인 API 연동
- 실제 PG 취소/환불 API 연동
- 환불 대기/실패/부분환불 상태 추가
- 정기구독 billing key 저장
- 별도 `subscriptions` 테이블 기반 구독권 관리
- 업그레이드 시 남은 기간/금액 일할 계산
- 만료 전 이메일/알림톡 리마인더
- 관리자 상품 CRUD
- 사용자 회원가입/비밀번호 재설정
- Redis 기반 세션 저장소

# 기획 및 설계 문서

## 1. 서비스 개요

템플릿 결제 시스템은 SaaS 플랜 판매 화면과 결제 플로우를 빠르게 검증하기 위한 샘플 애플리케이션입니다. 회원은 샘플 계정으로 로그인하고, Basic/Pro/Enterprise 중 하나를 선택하여 모의 결제를 진행하며, 결제 완료 후 마이페이지에서 결제 정보를 확인합니다.

## 2. 사용자 역할

| 역할 | 설명 | 접근 화면 |
| --- | --- | --- |
| guest | 일반 회원 샘플 계정 | 상품, 결제, 마이페이지 |
| admin | 관리자 샘플 계정 | 상품, 결제, 마이페이지, 관리자 대시보드 |

## 3. 핵심 사용자 시나리오

### 일반 회원 결제

1. `/login`에서 `guest@example.com / guest123`으로 로그인
2. `/products`에서 SaaS 플랜 선택
3. 서버가 DB 상품 가격 기준으로 결제 요청 생성
4. `/payments/:id/progress`에서 결제 진행 화면 표시
5. 프론트엔드가 `/payments/:id/process` API 호출
6. 서버가 모의 PG 승인 처리
7. 완료 팝업 표시 후 `/mypage`로 이동
8. 마이페이지에서 결제 상태와 승인번호 확인

### 관리자 확인

1. `/login`에서 `admin@example.com / admin123`으로 로그인
2. `/admin`에서 전체 결제 요약 및 최근 결제 내역 확인

## 4. 화면 설계

| 화면 | URL | 설명 |
| --- | --- | --- |
| 로그인 | `/login` | 샘플 계정 입력 및 로그인 |
| 상품 선택 | `/products` | Basic/Pro/Enterprise 가격 카드 |
| 결제 진행 | `/payments/:id/progress` | 진행률, 단계 표시, 완료 팝업 |
| 마이페이지 | `/mypage` | 로그인 회원 정보 및 결제 내역 |
| 관리자 | `/admin` | 전체 회원/상품/결제 지표, 최근 결제 |

## 5. API/라우트 설계

| Method | Path | 인증 | 설명 |
| --- | --- | --- | --- |
| GET | `/login` | 없음 | 로그인 화면 |
| POST | `/login` | 없음 | 로그인 처리 |
| POST | `/logout` | 로그인 | 로그아웃 |
| GET | `/products` | 로그인 | 상품 목록 |
| POST | `/payments/create` | 로그인 | 결제 요청 생성 |
| GET | `/payments/:id/progress` | 로그인 | 결제 진행 화면 |
| POST | `/payments/:id/process` | 로그인 | 모의 결제 승인 처리 |
| GET | `/mypage` | 로그인 | 본인 결제 내역 |
| GET | `/admin` | 관리자 | 전체 결제 현황 |

## 6. 결제 상태 모델

```text
READY
  -> PROCESSING
    -> COMPLETED
    -> FAILED
    -> CANCELED
```

현재 템플릿에서는 정상 승인 플로우만 구현되어 있습니다. 실제 PG 연동 시 승인 실패, 사용자 취소, 환불, 부분취소, 웹훅 비동기 보정 플로우를 추가해야 합니다.

## 7. 데이터베이스 설계

```text
users 1 ── N payments N ── 1 products
```

- `users`: 샘플 회원/관리자 계정
- `products`: SaaS 가격제 상품
- `payments`: 결제 요청, 진행상태, 승인번호, PG 응답 원문

## 8. 보안 설계 기준

- 비밀번호는 Node `crypto.scryptSync` 기반 해시로 저장
- 결제 금액은 클라이언트 값이 아니라 DB 상품 가격으로 생성
- 마이페이지 결제 조회는 본인 결제만 허용
- 관리자 화면은 `role = admin`만 접근 가능
- 운영 전 CSRF, HTTPS, PG 웹훅 서명 검증, 세션 저장소 교체 필요

## 9. 확장 포인트

- 실제 PG 승인 API 연동
- 결제 취소/환불 API
- 정기구독 billing key 저장
- 세금계산서/영수증 발급
- 관리자 상품 CRUD
- 사용자 회원가입/비밀번호 재설정
- Redis 기반 세션 저장소

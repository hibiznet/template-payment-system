const crypto = require('crypto');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createPaymentKey() {
  return `pay_mock_${crypto.randomBytes(12).toString('hex')}`;
}

async function approvePayment({ orderNo, amount, currency, method }) {
  // 실제 PG 연동 위치입니다. 템플릿에서는 승인 대기 시간을 모의 처리합니다.
  await sleep(1200);

  return {
    success: true,
    paymentKey: createPaymentKey(),
    provider: 'MOCK_GATEWAY',
    orderNo,
    amount,
    currency,
    method,
    approvedAt: new Date().toISOString(),
    message: '모의 결제가 정상 승인되었습니다.'
  };
}

module.exports = {
  approvePayment
};

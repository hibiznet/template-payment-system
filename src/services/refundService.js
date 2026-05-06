const MS_PER_DAY = 1000 * 60 * 60 * 24;

const REFUND_STATUSES = {
  NONE: 'NONE',
  CALCULATED: 'CALCULATED',
  REFUNDED: 'REFUNDED'
};

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function positiveCeilDays(startDate, endDate) {
  const start = parseDate(startDate);
  const end = parseDate(endDate);

  if (!start || !end) return 0;
  const diff = end.getTime() - start.getTime();
  if (diff <= 0) return 0;
  return Math.ceil(diff / MS_PER_DAY);
}

function roundCurrency(amount, currency = 'KRW') {
  const value = Number(amount || 0);
  if (!Number.isFinite(value)) return 0;
  if (currency === 'KRW') return Math.round(value);
  return Math.round(value * 100) / 100;
}

function calculateRefundSnapshot(payment, cancelDate = new Date()) {
  const startedAt = parseDate(payment.service_started_at || payment.approved_at || payment.requested_at);
  const expiresAt = parseDate(payment.service_expires_at);
  const canceledAt = parseDate(cancelDate) || new Date();
  const amount = Number(payment.amount || 0);
  const currency = payment.currency || 'KRW';

  const totalServiceDays = Math.max(positiveCeilDays(startedAt, expiresAt), 0);
  let usedDays = positiveCeilDays(startedAt, canceledAt);

  if (totalServiceDays > 0) {
    usedDays = Math.min(usedDays, totalServiceDays);
  }

  const remainingDays = Math.max(totalServiceDays - usedDays, 0);
  const refundAmount = totalServiceDays > 0
    ? roundCurrency(amount * (remainingDays / totalServiceDays), currency)
    : 0;

  return {
    canceledAt,
    totalServiceDays,
    usedDays,
    remainingDays,
    refundAmount,
    currency,
    refundRate: totalServiceDays > 0 ? remainingDays / totalServiceDays : 0
  };
}

function getRefundStatusLabel(status) {
  if (status === REFUND_STATUSES.REFUNDED) return '환불 완료';
  if (status === REFUND_STATUSES.CALCULATED) return '환불 산정';
  return '해당 없음';
}

function isAdminCancelablePayment(payment) {
  return Boolean(payment && payment.status === 'COMPLETED');
}

module.exports = {
  REFUND_STATUSES,
  calculateRefundSnapshot,
  getRefundStatusLabel,
  isAdminCancelablePayment
};

const VALID_PERIOD_UNITS = ['DAY', 'MONTH', 'YEAR'];
const PAYMENT_KINDS = {
  NEW: 'NEW',
  RENEWAL: 'RENEWAL',
  UPGRADE: 'UPGRADE'
};

function normalizePeriod(value, unit) {
  const normalizedValue = Number(value);
  const normalizedUnit = String(unit || '').toUpperCase();

  if (!Number.isInteger(normalizedValue) || normalizedValue < 1 || normalizedValue > 3650) {
    throw new Error('이용기간 값은 1 이상 3650 이하의 정수여야 합니다.');
  }

  if (!VALID_PERIOD_UNITS.includes(normalizedUnit)) {
    throw new Error('이용기간 단위는 DAY, MONTH, YEAR 중 하나여야 합니다.');
  }

  return {
    value: normalizedValue,
    unit: normalizedUnit
  };
}

function getLastDayOfMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function addMonthsClamped(date, monthsToAdd) {
  const result = new Date(date.getTime());
  const originalDay = result.getDate();
  const targetMonthIndex = result.getMonth() + monthsToAdd;

  result.setDate(1);
  result.setMonth(targetMonthIndex);

  const lastDay = getLastDayOfMonth(result.getFullYear(), result.getMonth());
  result.setDate(Math.min(originalDay, lastDay));

  return result;
}

function calculateExpiryDate(startDate, periodValue, periodUnit) {
  const { value, unit } = normalizePeriod(periodValue, periodUnit);
  const start = startDate ? new Date(startDate) : new Date();

  if (Number.isNaN(start.getTime())) {
    throw new Error('이용 시작일이 올바르지 않습니다.');
  }

  if (unit === 'DAY') {
    const result = new Date(start.getTime());
    result.setDate(result.getDate() + value);
    return result;
  }

  if (unit === 'MONTH') {
    return addMonthsClamped(start, value);
  }

  if (unit === 'YEAR') {
    return addMonthsClamped(start, value * 12);
  }

  throw new Error('지원하지 않는 이용기간 단위입니다.');
}

function toMysqlDateTime(date) {
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return null;

  const pad = (number) => String(number).padStart(2, '0');
  return [
    value.getFullYear(),
    pad(value.getMonth() + 1),
    pad(value.getDate())
  ].join('-') + ' ' + [
    pad(value.getHours()),
    pad(value.getMinutes()),
    pad(value.getSeconds())
  ].join(':');
}

function getPeriodUnitLabel(unit) {
  const normalizedUnit = String(unit || '').toUpperCase();
  if (normalizedUnit === 'DAY') return '일';
  if (normalizedUnit === 'MONTH') return '개월';
  if (normalizedUnit === 'YEAR') return '년';
  return normalizedUnit;
}

function formatPeriod(value, unit) {
  if (!value || !unit) return '-';
  return `${Number(value).toLocaleString('ko-KR')}${getPeriodUnitLabel(unit)}`;
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function getRemainingMs(expiresAt) {
  const expires = parseDate(expiresAt);
  if (!expires) return null;
  return expires.getTime() - Date.now();
}

function getRemainingDays(expiresAt) {
  const remainingMs = getRemainingMs(expiresAt);
  if (remainingMs === null) return null;
  return Math.ceil(remainingMs / (1000 * 60 * 60 * 24));
}

function getRemainingLabel(expiresAt) {
  const remainingMs = getRemainingMs(expiresAt);
  if (remainingMs === null) return '-';

  if (remainingMs <= 0) {
    const elapsedDays = Math.ceil(Math.abs(remainingMs) / (1000 * 60 * 60 * 24));
    return elapsedDays <= 0 ? '오늘 만료' : `${elapsedDays.toLocaleString('ko-KR')}일 지남`;
  }

  const remainingMinutes = Math.ceil(remainingMs / (1000 * 60));
  if (remainingMinutes < 60) return `${remainingMinutes.toLocaleString('ko-KR')}분 남음`;

  const remainingHours = Math.ceil(remainingMs / (1000 * 60 * 60));
  if (remainingHours < 24) return `${remainingHours.toLocaleString('ko-KR')}시간 남음`;

  const remainingDays = Math.ceil(remainingMs / (1000 * 60 * 60 * 24));
  return `${remainingDays.toLocaleString('ko-KR')}일 남음`;
}

function isExpired(expiresAt) {
  const expires = parseDate(expiresAt);
  if (!expires) return false;
  return expires.getTime() <= Date.now();
}

function isActiveSubscription(payment) {
  return Boolean(
    payment &&
    payment.status === 'COMPLETED' &&
    payment.service_expires_at &&
    !isExpired(payment.service_expires_at)
  );
}

function getPaymentKindLabel(kind) {
  if (kind === PAYMENT_KINDS.UPGRADE) return '업그레이드';
  if (kind === PAYMENT_KINDS.RENEWAL) return '재결제';
  return '신규';
}

function resolvePaymentKind(selectedProduct, activeSubscription, latestCompletedPayment) {
  if (activeSubscription) {
    return PAYMENT_KINDS.UPGRADE;
  }

  if (latestCompletedPayment && isExpired(latestCompletedPayment.service_expires_at)) {
    return PAYMENT_KINDS.RENEWAL;
  }

  return PAYMENT_KINDS.NEW;
}

function evaluateProductPurchase(product, activeSubscription, latestCompletedPayment = null) {
  if (!activeSubscription) {
    return {
      canPurchase: true,
      kind: resolvePaymentKind(product, activeSubscription, latestCompletedPayment),
      buttonLabel: latestCompletedPayment && isExpired(latestCompletedPayment.service_expires_at) ? '재결제' : `${product.name} 선택 후 결제`,
      reason: null
    };
  }

  const selectedRank = Number(product.sort_order || 0);
  const currentRank = Number(activeSubscription.product_sort_order || activeSubscription.sort_order || 0);

  if (selectedRank > currentRank) {
    return {
      canPurchase: true,
      kind: PAYMENT_KINDS.UPGRADE,
      buttonLabel: `${product.name}로 업그레이드 결제`,
      reason: `${activeSubscription.product_name} 이용 중입니다. 상위 상품으로만 업그레이드 결제할 수 있습니다.`
    };
  }

  if (selectedRank === currentRank) {
    return {
      canPurchase: false,
      kind: null,
      buttonLabel: '현재 이용 중',
      reason: `${activeSubscription.product_name} 상품이 ${getRemainingLabel(activeSubscription.service_expires_at)}입니다. 만료 후 재결제할 수 있습니다.`
    };
  }

  return {
    canPurchase: false,
    kind: null,
    buttonLabel: '하위 상품 결제 불가',
    reason: `${activeSubscription.product_name} 이용 중에는 하위 상품을 결제할 수 없습니다.`
  };
}

module.exports = {
  VALID_PERIOD_UNITS,
  PAYMENT_KINDS,
  normalizePeriod,
  calculateExpiryDate,
  toMysqlDateTime,
  getPeriodUnitLabel,
  formatPeriod,
  parseDate,
  getRemainingDays,
  getRemainingLabel,
  isExpired,
  isActiveSubscription,
  getPaymentKindLabel,
  resolvePaymentKind,
  evaluateProductPurchase
};

import Big from 'big.js';

// Configure global decimal precision for financial calculations
Big.DP = 2;
Big.RM = Big.roundHalfUp;

function toBig(value) {
  if (value === null || value === undefined || value === '') {
    return new Big(0);
  }
  if (value instanceof Big) {
    return value;
  }
  const cleaned = String(value).replace(/,/g, '').trim();
  if (!cleaned || Number.isNaN(Number(cleaned))) {
    return new Big(0);
  }
  return new Big(cleaned);
}

const currencyFormatter = new Intl.NumberFormat('en-KE', {
  style: 'currency',
  currency: 'KES',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const MoneyMath = {
  add(a, b) {
    return toBig(a).plus(toBig(b)).toFixed(2);
  },

  subtract(a, b) {
    return toBig(a).minus(toBig(b)).toFixed(2);
  },

  multiply(a, b) {
    return toBig(a).times(toBig(b)).toFixed(2);
  },

  compare(a, b) {
    return toBig(a).cmp(toBig(b));
  },

  format(value) {
    const num = Number(toBig(value).toFixed(2));
    if (!Number.isFinite(num)) {
      return 'KES 0.00';
    }
    return currencyFormatter.format(num);
  },
};
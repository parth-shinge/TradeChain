const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format a numeric amount in Indian Rupees (INR).
 * @param {number|string|null|undefined} amount
 * @returns {string}
 */
export function formatCurrency(amount) {
  const num = Number(amount);
  if (amount == null || amount === '' || Number.isNaN(num)) {
    return inrFormatter.format(0);
  }
  return inrFormatter.format(num);
}

export default formatCurrency;

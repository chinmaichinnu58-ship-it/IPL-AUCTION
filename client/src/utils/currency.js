export const RUPEES_PER_CRORE = 10_000_000;
export const RUPEES_PER_LAKH = 100_000;

/**
 * Formats a rupee amount in Indian Crore notation (e.g., ₹102.00 Cr, ₹0.30 Cr).
 * Returns fallback (default "—") when the input is null, undefined, or non-finite.
 */
export function formatCrores(rupees, fallback = "—") {
  if (rupees === null || rupees === undefined || rupees === "") return fallback;
  const num = Number(rupees);
  if (!Number.isFinite(num)) return fallback;
  return `₹${(num / RUPEES_PER_CRORE).toFixed(2)} Cr`;
}

/**
 * Converts a player's basePrice (stored in Lakhs in MongoDB, or Rupees if >= 100000)
 * into Rupees safely.
 */
export function basePriceToRupees(value) {
  if (value === null || value === undefined || value === "") return 0;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  // Values >= 100000 are already denominated in rupees.
  return num >= RUPEES_PER_LAKH ? Math.round(num) : Math.round(num * RUPEES_PER_LAKH);
}

/**
 * Formats a player's base price (stored in Lakhs in MongoDB, or Rupees if >= 100000)
 * in consistent Indian Crore notation (e.g., ₹2.00 Cr, ₹0.30 Cr).
 */
export function formatBasePriceCr(value, fallback = "—") {
  if (value === null || value === undefined || value === "") return fallback;
  const rupees = basePriceToRupees(value);
  if (rupees <= 0) return fallback;
  return formatCrores(rupees, fallback);
}

export function basePriceToCroresNumber(value) {
  return basePriceToRupees(value) / RUPEES_PER_CRORE;
}

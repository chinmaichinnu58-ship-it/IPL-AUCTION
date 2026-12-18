const DMY_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/;

/**
 * Deterministically parses a player dateOfBirth into a UTC Date.
 * Ambiguous slash strings (where both day and month are <= 12) are only
 * parsed when the caller explicitly declares `sourceFormat: "DMY"`.
 */
function parseDateOfBirth(value, { sourceFormat = "auto" } = {}) {
  if (value === undefined || value === null || value === "") return null;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const isoMatch = ISO_DATE_PATTERN.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (trimmed.length === 10) {
      const dt = new Date(Date.UTC(year, month - 1, day));
      if (
        dt.getUTCFullYear() === year &&
        dt.getUTCMonth() === month - 1 &&
        dt.getUTCDate() === day
      ) {
        return dt;
      }
      return null;
    }
    const dt = new Date(trimmed);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const dmyMatch = DMY_PATTERN.exec(trimmed);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);

    const isUnambiguouslyDmy = first > 12 && second >= 1 && second <= 12;
    if (sourceFormat !== "DMY" && !isUnambiguouslyDmy) {
      return null;
    }

    if (second < 1 || second > 12 || first < 1 || first > 31 || year < 1900 || year > 2100) {
      return null;
    }
    const dt = new Date(Date.UTC(year, second - 1, first));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== second - 1 ||
      dt.getUTCDate() !== first
    ) {
      return null;
    }
    return dt;
  }

  return null;
}

module.exports = { parseDateOfBirth };

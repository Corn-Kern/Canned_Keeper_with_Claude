// Dates are plain "YYYY-MM-DD" strings in the phone's own time zone, so a can
// never shifts by a day because of UTC conversion.

const pad = (n, w = 2) => String(n).padStart(w, '0');
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function todayIso(d = new Date()) {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Build a date from what is printed on the can. With no day, the can is good through the end of that month. */
export function fromParts(year, month, day) {
  if (!year || !month) return null;
  const last = daysInMonth(year, month);
  if (day && day > last) return null;
  return `${pad(year, 4)}-${pad(month)}-${pad(day || last)}`;
}

const utc = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Whole calendar days from `today` to `iso`; negative once the date has passed. */
export function daysUntil(iso, today = todayIso()) {
  return Math.round((utc(iso) - utc(today)) / 86400000);
}

export function formatDate(iso, dayKnown = true) {
  const [y, m, d] = iso.split('-').map(Number);
  return dayKnown ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${y}`;
}

export function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

// Barcode clean-up. The same can must always give the same code, whichever
// phone read it, so everything is stored as EAN-13 (or EAN-8).

export function checkDigit(body) {
  let sum = 0;
  for (let i = body.length - 1, w = 3; i >= 0; i--, w = 4 - w) sum += Number(body[i]) * w;
  return (10 - (sum % 10)) % 10;
}

export function isValid(code) {
  return /^(\d{8}|\d{12}|\d{13})$/.test(code) && checkDigit(code.slice(0, -1)) === Number(code.at(-1));
}

/** Expand an 8-digit UPC-E code (small cans) to its full 12-digit UPC-A form. */
export function expandUpcE(e) {
  if (!/^[01]\d{7}$/.test(e)) return null;
  const [n, a, b, c, d, f, k, chk] = e;
  let body;
  if ('012'.includes(k)) body = n + a + b + k + '0000' + c + d + f;
  else if (k === '3') body = n + a + b + c + '00000' + d + f;
  else if (k === '4') body = n + a + b + c + d + '00000' + f;
  else body = n + a + b + c + d + f + '0000' + k;
  return checkDigit(body) === Number(chk) ? body + chk : null;
}

/** Returns the stored form of a barcode, or null if it isn't a valid product code. */
export function normalize(raw, format = '') {
  const code = String(raw).replace(/\D/g, '');
  if (/UPC-?E/i.test(format) && code.length === 8) {
    const full = expandUpcE(code);
    return full && '0' + full;
  }
  if (code.length === 8 && !isValid(code)) {
    const full = expandUpcE(code); // typed in from a small can
    return full && '0' + full;
  }
  if (!isValid(code)) return null;
  return code.length === 12 ? '0' + code : code;
}

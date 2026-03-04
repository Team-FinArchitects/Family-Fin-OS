export function fmtLakh(n) {
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(2)} Cr`
  if (n >= 100_000)    return `₹${(n / 100_000).toFixed(1)} L`
  if (n >= 1_000)      return `₹${(n / 1_000).toFixed(0)} K`
  return `₹${n}`
}

export function fmtCr(n) {
  return n >= 10_000_000
    ? `₹${(n / 10_000_000).toFixed(2)} Cr`
    : `₹${(n / 100_000).toFixed(1)} L`
}

export function fmtFull(n) {
  return `₹${Math.round(n).toLocaleString('en-IN')}`
}

export function fmtNum(n) {
  return `₹${n.toLocaleString('en-IN')}`
}

export function fmtPct(n) {
  return `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`
}

export function initials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

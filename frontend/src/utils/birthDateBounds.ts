export function birthDateBounds(now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(now);
  const [year, month, day] = today.split('-').map(Number);
  function cutoff(age: number) {
    const lastDay = new Date(Date.UTC(year - age, month, 0)).getUTCDate();
    return new Date(Date.UTC(year - age, month - 1, Math.min(day, lastDay)));
  }
  // A 100-year-old remains eligible until their 101st birthday.
  const earliest = cutoff(101);
  earliest.setUTCDate(earliest.getUTCDate() + 1);
  return { min: earliest.toISOString().slice(0, 10), max: cutoff(18).toISOString().slice(0, 10) };
}

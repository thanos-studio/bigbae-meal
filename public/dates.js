const seoulDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getSchoolDate(now = new Date()) {
  const parts = seoulDateFormatter.formatToParts(now);
  const { year, month, day } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

export function getUpcomingWeekdays(today) {
  const days = [];
  const date = new Date(today);

  while (days.length < 5) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) days.push(new Date(date));
  }

  return days;
}

export function addDays(date, days) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export function getWeekStart(date) {
  return addDays(date, -((date.getUTCDay() + 6) % 7));
}

export function getWeekdays(monday) {
  return Array.from({ length: 5 }, (_, index) => addDays(monday, index));
}

export function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

export function dateKey(date) {
  return isoDate(date).replaceAll('-', '');
}

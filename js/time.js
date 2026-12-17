// All booking times are UK wall-clock time, whatever the device is set to.
// A "day" is 'YYYY-MM-DD'; a "minute" is minutes after midnight in London.
const Time = (() => {
  const TZ = 'Europe/London';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });

  function split(date) {
    const p = Object.fromEntries(parts.formatToParts(date).map(x => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
  }

  function toDate(day, minute) {
    const [y, m, d] = day.split('-').map(Number);
    const wanted = Date.UTC(y, m - 1, d, 0, minute);
    const seen = split(new Date(wanted));
    const [sy, sm, sd] = seen.day.split('-').map(Number);
    return new Date(wanted - (Date.UTC(sy, sm - 1, sd, 0, seen.minute) - wanted));
  }

  const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const label = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const fromSql = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const format = (day, options) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(day + 'T12:00:00Z'));
  const duration = m => [m >= 60 ? `${Math.floor(m / 60)} hr` : '', m % 60 ? `${m % 60} min` : ''].join(' ').trim();

  return { split, toDate, addDays, label, fromSql, format, duration };
})();

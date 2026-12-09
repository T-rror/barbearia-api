export function pilotAllowed(slug: string): boolean {
  const allowed = (process.env.SAAS_BOOKING_PILOT_SLUGS || '')
    .split(',')
    .map((s) => s.trim());
  return (
    allowed.includes(slug) ||
    (allowed.includes('*') && process.env.NODE_ENV === 'test') ||
    (allowed.includes('*') && process.env.SAAS_BOOKING_CI === 'true')
  );
}
export function bookingAvailable(w: {
  slug: string;
  status: string;
  timezone: string;
  bookingEnabled: boolean;
  services: unknown[];
  professionals: unknown[];
}) {
  return (
    pilotAllowed(w.slug) &&
    w.status === 'PUBLISHED' &&
    w.timezone === 'America/Sao_Paulo' &&
    w.bookingEnabled &&
    w.services.length > 0 &&
    w.professionals.length > 0
  );
}
export function dateTime(date: string, minute: number): Date {
  return new Date(
    new Date(date + 'T00:00:00-03:00').getTime() + minute * 60000,
  );
}
export function validDate(date: string, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(date + 'T12:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== date)
    return false;
  const today = new Date(now.getTime() - 3 * 3600000)
    .toISOString()
    .slice(0, 10);
  const end = new Date(new Date(today + 'T12:00:00Z').getTime() + 30 * 86400000)
    .toISOString()
    .slice(0, 10);
  return date >= today && date <= end;
}
export function slotsFor(
  w: { bookingOpen: number; bookingClose: number; bookingDays: number[] },
  date: string,
  duration: number,
  bookings: { startAt: Date; endAt: Date }[],
  now = new Date(),
) {
  if (
    !validDate(date, now) ||
    !w.bookingDays.includes(new Date(date + 'T12:00:00Z').getUTCDay())
  )
    return [];
  const out: string[] = [];
  for (let m = w.bookingOpen; m + duration <= w.bookingClose; m += 15) {
    const start = dateTime(date, m),
      end = dateTime(date, m + duration);
    if (
      start.getTime() < now.getTime() + 30 * 60000 ||
      bookings.some((b) => b.startAt < end && b.endAt > start)
    )
      continue;
    out.push(
      String(Math.floor(m / 60)).padStart(2, '0') +
        ':' +
        String(m % 60).padStart(2, '0'),
    );
  }
  return out;
}

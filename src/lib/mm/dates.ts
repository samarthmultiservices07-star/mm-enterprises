export type DatePreset =
  | "today"
  | "yesterday"
  | "this_week"
  | "last_week"
  | "this_month"
  | "last_month"
  | "this_fy"
  | "last_fy"
  | "custom";

export function kolkataToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function assertIsoDate(input: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) throw new Error("Enter a valid date");
  const [year, month, day] = input.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    throw new Error("Enter a valid date");
  }
  return input;
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = assertIsoDate(iso).split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function weekdaySun0(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function startOfWeekMonday(iso: string): string {
  const wd = weekdaySun0(iso);
  const delta = wd === 0 ? 6 : wd - 1;
  return addDays(iso, -delta);
}

export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function monthEnd(iso: string): string {
  const [year, month] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month, 0));
  return dt.toISOString().slice(0, 10);
}

export function financialYear(iso: string): { startYear: number; from: string; to: string } {
  const [year, month] = iso.split("-").map(Number);
  const startYear = month >= 4 ? year : year - 1;
  return {
    startYear,
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-31`,
  };
}

export function resolveRange(
  preset: DatePreset,
  customFrom?: string,
  customTo?: string,
  now = new Date(),
): { from: string; to: string; label: string } {
  const today = kolkataToday(now);
  switch (preset) {
    case "today":
      return { from: today, to: today, label: "Today" };
    case "yesterday": {
      const day = addDays(today, -1);
      return { from: day, to: day, label: "Yesterday" };
    }
    case "this_week":
      return { from: startOfWeekMonday(today), to: today, label: "This week" };
    case "last_week": {
      const start = addDays(startOfWeekMonday(today), -7);
      return { from: start, to: addDays(start, 6), label: "Last week" };
    }
    case "this_month":
      return { from: monthStart(today), to: today, label: "This month" };
    case "last_month": {
      const prev = addDays(monthStart(today), -1);
      return { from: monthStart(prev), to: monthEnd(prev), label: "Last month" };
    }
    case "this_fy": {
      const fy = financialYear(today);
      return { from: fy.from, to: fy.to, label: `FY ${fy.startYear}-${String(fy.startYear + 1).slice(2)}` };
    }
    case "last_fy": {
      const fy = financialYear(today);
      const prev = financialYear(`${fy.startYear - 1}-04-01`);
      return { from: prev.from, to: prev.to, label: `FY ${prev.startYear}-${String(prev.startYear + 1).slice(2)}` };
    }
    case "custom": {
      const from = assertIsoDate(customFrom || today);
      const to = assertIsoDate(customTo || from);
      if (from > to) throw new Error("From date must be on or before to date");
      return { from, to, label: from === to ? from : `${from} – ${to}` };
    }
    default:
      return { from: today, to: today, label: "Today" };
  }
}

export function eachDate(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to && days.length < 400) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

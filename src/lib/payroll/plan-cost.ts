// Labour cost of a date range, planned and actual, folded per day and per person.
// Pure: the service feeds it priced shifts (plan) and priced pay lines (actual).
// "Cost" is the employer's full cost — gross + orlof + pension + funds +
// tryggingagjald — as computed by payroll/cost.ts; gross is kept alongside.

export interface CostItem {
  date: string;
  uid: string;
  name: string;
  hours: number;
  /** null when the item could not be priced (no terms, no rate table…). */
  grossCents: number | null;
  costCents: number | null;
}

export interface CostBucket {
  /** Planned shifts, or worked/sick spans, that landed in the bucket. */
  items: number;
  hours: number;
  /** null as soon as one item in the bucket is unpriced. */
  grossCents: number | null;
  costCents: number | null;
  /** Items that could not be priced. */
  unpriced: number;
}

export interface CostSummary {
  total: CostBucket;
  /** One entry per date in the range, zeros where nothing happened. */
  byDay: (CostBucket & { date: string })[];
  byPerson: (CostBucket & { uid: string; name: string })[];
}

const empty = (): CostBucket => ({ items: 0, hours: 0, grossCents: 0, costCents: 0, unpriced: 0 });

function add(b: CostBucket, it: CostItem): void {
  b.items++;
  b.hours += it.hours;
  if (it.grossCents === null || it.costCents === null) {
    b.unpriced++;
    b.grossCents = null;
    b.costCents = null;
  } else {
    if (b.grossCents !== null) b.grossCents += it.grossCents;
    if (b.costCents !== null) b.costCents += it.costCents;
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const finish = <T extends CostBucket>(b: T): T => ({ ...b, hours: round2(b.hours) });

export function summarizeCost(items: CostItem[], dates: string[]): CostSummary {
  const total = empty();
  const byDay = new Map<string, CostBucket>(dates.map((d) => [d, empty()]));
  const byPerson = new Map<string, CostBucket & { uid: string; name: string }>();
  for (const it of items) {
    add(total, it);
    const day = byDay.get(it.date);
    if (day) add(day, it);
    const p = byPerson.get(it.uid) ?? { uid: it.uid, name: it.name, ...empty() };
    add(p, it);
    if (!p.name && it.name) p.name = it.name;
    byPerson.set(it.uid, p);
  }
  return {
    total: finish(total),
    byDay: dates.map((date) => ({ date, ...finish(byDay.get(date)!) })),
    byPerson: [...byPerson.values()].map(finish).sort((a, b) => a.name.localeCompare(b.name, "is")),
  };
}

/** Labour cost as a share of sales, in basis points (3125 = 31,25 %); null without both figures. */
export function labourShareBp(costCents: number | null, salesCents: number | null): number | null {
  if (costCents === null || salesCents === null || salesCents <= 0) return null;
  return Math.round((costCents / salesCents) * 10_000);
}

/** The dates from `from` to `to` inclusive (YYYY-MM-DD, UTC). */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  while (d.getTime() <= end) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

import { useMemo, useState } from "react";
import { dailyExpenseTotals, zeroExpenseTotal } from "../lib/dailyExpenseTotals";
import { currencyLabel } from "../lib/currencyLabel";

type Entry = { date: string; amount: string; currency: string; voidedAt: string | null };
function amountsByDay(expenses: Entry[], currency: string, month: string) {
  const [year, number] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
    const byDate = new Map<string, Entry[]>();
    for (const entry of expenses) {
      if (entry.currency !== currency || entry.voidedAt) continue;
      const bucket = byDate.get(entry.date);
      if (bucket) bucket.push(entry);
      else byDate.set(entry.date, [entry]);
    }
    const zero = zeroExpenseTotal(currency).amount;
    return Array.from({ length: days }, (_, index) => {
      const date = month + "-" + String(index + 1).padStart(2, "0");
      return dailyExpenseTotals(byDate.get(date) ?? [], date)[0]?.amount ?? zero;
    });
}

export default function DailySpending({ expenses, month, day, currency: preferred }: { expenses: Entry[]; month: string; day: string; currency: string }) {
  const [selection, select] = useState(preferred);
  const [picked, pick] = useState<number | null>(null);
  const currencies = [...new Set(expenses.filter(e => !e.voidedAt).map(e => e.currency))];
  const currency = currencies.includes(selection) ? selection : currencies[0] ?? preferred;
  const [year, number] = month.split("-").map(Number);
  const amounts = useMemo(
    () => amountsByDay(expenses, currency, month),
    [expenses, currency, month]
  );
  const days = amounts.length;
  const peak = Math.max(1, ...amounts.map(Number));
  const barWidth = 600 / days;
  const y = (i: number) => 108 - Number(amounts[i]) / peak * 99;
  const active = Math.min(picked ?? Number(day.slice(-2)) - 1, days - 1);
  const date = new Date(Date.UTC(year, number - 1, active + 1));
  const label = date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  return <section className="daily-spend"><header><h2>Daily spending</h2>{currencies.length > 1 && <select aria-label="Daily spending currency" value={currency} onChange={e => select(e.target.value)}>{currencies.map(c => <option key={c}>{c}</option>)}</select>}</header>
    <strong>{currencyLabel(currency)} {amounts[active]}</strong> <span>{label}</span>
    <div className="daily-plot" onPointerMove={e => {const bounds = e.currentTarget.getBoundingClientRect(); pick(Math.max(0, Math.min(days-1, Math.round((e.clientX-bounds.left)/bounds.width*(days-1)))));}}>
      <svg viewBox="0 0 600 115" preserveAspectRatio="none" aria-hidden="true">
        {amounts.map((amount, index) => <rect key={index}
          x={index * barWidth + 2} width={barWidth - 4} rx="3"
          y={Number(amount) ? y(index) : 106} height={Number(amount) ? 108 - y(index) : 2}
          fill={index === active ? "var(--plot)" : "var(--chart-muted)"} />)}
      </svg>
      <input type="range" min={0} max={days-1} value={active} onChange={e=>pick(Number(e.target.value))} aria-label="Explore daily spending" aria-valuetext={label + ", " + currency + " " + amounts[active]}/>
    </div><footer><span>1</span><span>10</span><span>20</span><span>{days}</span></footer>
  </section>;
}

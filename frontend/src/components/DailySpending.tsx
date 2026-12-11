import { useState } from "react";
import { dailyExpenseTotals, zeroExpenseTotal } from "../lib/dailyExpenseTotals";
import { currencyLabel } from "../lib/currencyLabel";

type Entry = { date: string; amount: string; currency: string; voidedAt: string | null };
type Props = { expenses: Entry[]; month: string; day: string; currency: string };
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export default function DailySpending({ expenses, month, day, currency: preferred }: Props) {
  const [selection, select] = useState(preferred);
  const currencies = [...new Set(expenses.filter(entry => !entry.voidedAt).map(entry => entry.currency))];
  const currency = currencies.includes(selection) ? selection : currencies[0] ?? preferred;
  const end = Number(day.slice(-2));
  const bars = Array.from({ length: Math.min(7, end) }, (_, index) => {
    const iso = month + "-" + String(Math.max(1, end - 6) + index).padStart(2, "0");
    const total = dailyExpenseTotals(expenses, iso).find(item => item.currency === currency);
    const amount = total?.amount ?? zeroExpenseTotal(currency).amount;
    return { iso, date: shortDate.format(new Date(iso)), amount, value: Number(amount) };
  });
  const peak = Math.max(1, ...bars.map(bar => bar.value));
  return <section className="daily-spend">
    <header><h2>Spending activity</h2>
      {currencies.length > 1 && <select aria-label="Spending activity currency" value={currency} onChange={event => select(event.target.value)}>{currencies.map(code => <option key={code}>{code}</option>)}</select>}
      <small className="week-range">{bars[0].iso === day ? bars[0].date : bars[0].date.split(" ")[0] + "–" + bars[bars.length - 1].date}</small>
    </header>
    <ul className="week-bars" aria-label={"Daily spending in " + currency}>
      {bars.map(bar => <li key={bar.iso}>
        <span className="week-value" title={currency + " " + bar.amount}>{currencyLabel(currency)}{bar.amount.replace(/\.0+$/, "")}</span>
        <span className="week-bar" aria-hidden="true" style={{height: Math.max(2, 90 * bar.value / peak)}}/>
        <time dateTime={bar.iso}>{bar.date}</time>
      </li>)}
    </ul>
  </section>;
}

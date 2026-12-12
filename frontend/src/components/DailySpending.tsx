import { useState } from "react";
import { dailyExpenseTotals, zeroExpenseTotal } from "../lib/dailyExpenseTotals";
import { displayMoney } from "../lib/currencyLabel";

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
  const period = dailyExpenseTotals(expenses.filter(e=>e.date>=bars[0].iso && e.date<=day).map(e=>({...e,date:day})),day);
  const sum = period.find(t=>t.currency===currency) ?? zeroExpenseTotal(currency);
  const [selected, setSelected] = useState("");
  const active = bars.find(b=>b.iso===selected);
  return <section className="daily-spend">
    <h3>Spending activity</h3>
    <div className="figurehead">
      <small>{active?.date ?? (bars[0].iso === day ? bars[0].date : bars[0].date.split(" ")[0] + "–" + bars[bars.length-1].date)}</small>
      {currencies.length>1 && <select aria-label="Spending activity currency" value={currency} onChange={event=>select(event.target.value)}>{currencies.map(code=><option key={code}>{code}</option>)}</select>}
    </div>
    <div className="chartamt" aria-live="polite">{displayMoney(currency,active?.amount ?? sum.amount)}</div>
    <div className="bars week-bars" aria-label={"Daily spending in "+currency}>
      {bars.map(bar=><button key={bar.iso} className="bar" title={bar.date+" · "+currency+" "+bar.amount}
        aria-label={bar.date+" · "+currency+" "+bar.amount} aria-pressed={selected===bar.iso} onClick={()=>setSelected(selected===bar.iso?"":bar.iso)}>
        <span className="track"><i style={{height:bar.value/peak*100+"%"}}/></span>
        <small>{new Date(bar.iso).toLocaleDateString("en",{weekday:"short",timeZone:"UTC"})}</small>
      </button>)}
    </div>
  </section>;
}

import PageNavigation from "./PageNavigation";
import MonthPicker from "./MonthPicker";
import { useContext } from "react";
import { Workspace } from "../lib/workspace";
import { useEffect, useState } from "react";
import { displayMoney, currencyLabel } from "../lib/currencyLabel";
import { api } from "../lib/api";
import { Download, Printer, RefreshCw, Check, Wallet, ReceiptText, CircleDollarSign } from "lucide-react";

type Report = {
  month: string;
  name: string;
  count: number;

  currencies: {
    currency: string;
    minorUnit: number;
    total: string;
    count: number;
    categories: {
      category: string;
      count: number;
      total: string;
    }[];
  }[];

  expenses: {
    id: string;
    date: string;
    purpose: string;
    category: string;
    currency: string;
    amount: string;
  }[];
};

type Props = {
  timezone: string;
  onBack: () => void;
};

function currentMonth(timezone: string): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;

  return `${year}-${month}`;
}

function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}

function dateLabel(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

// Quote CSV cells and neutralize spreadsheet formula-like text.
function csvCell(value: string | number): string {
  let text = String(value);

  if (/^\s*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replaceAll('"', '""')}"`;
}

export default function Reports({ timezone, onBack }: Props) {
  const [month, setMonth] = useState(() => currentMonth(timezone));
  const [refresh, setRefresh] = useState(0);

  const [result, setResult] = useState<{
    key: string;
    report: Report | null;
    error: string;
  } | null>(null);

  const {revision} = useContext(Workspace);
  const [feedback, setFeedback] = useState("");
  const requestKey = `${month}:${refresh}:${revision}`;
  const manual = refresh > 0;

  useEffect(() => {
    const controller = new AbortController();

    let timer: number;
    const started = performance.now();
    api<Report>(
      `/reports/monthly?month=${encodeURIComponent(month)}`,
      { signal: controller.signal }
    )
      .then(async (report) => {
        if (manual && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          await new Promise(resolve=>setTimeout(resolve,Math.max(0,650-(performance.now()-started))));
        }
        if (controller.signal.aborted) return;
        if (manual) {
          setFeedback(requestKey);
          timer = window.setTimeout(()=>setFeedback(""),1200);
        }
        setResult({
          key: requestKey,
          report,
          error: "",
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;

        setResult({
          key: requestKey,
          report: null,
          error: err instanceof Error
            ? err.message
            : "Unable to load report.",
        });
      });

    return () => {controller.abort();clearTimeout(timer)};
  }, [month, requestKey, manual]);

  const current = result?.key === requestKey ? result : null;
  const report = current?.report;
  const loading = !current;

  function downloadCsv() {
    if (!report) return;

    const rows: (string | number)[][] = [
      ["Date", "Purpose", "Category", "Currency", "Amount"],
      ...report.expenses.map((expense) => [
        expense.date,
        expense.purpose,
        expense.category,
        expense.currency,
        expense.amount,
      ]),
    ];

    const csv = rows
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `Paylet-expenses-${report.month}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <main className="workarea signed-in-page report-page">
      <PageNavigation onBack={onBack}/>
      <section className="dashboard-page">
        <div className="pageheading"><div><small>Reports</small><h1>Monthly report</h1></div>
          <div className="actions report-controls">
            <button className="btn" disabled={!report?.count} onClick={downloadCsv}><Download size={18}/>Export CSV</button>
            <button className="btn" disabled={!report} onClick={()=>window.print()}><Printer size={18}/>Print / PDF</button>
          </div>
        </div>
        <div className="actions report-controls">
          <MonthPicker month={month} id="report-month" label="Report month" onChange={m=>{setMonth(m);setRefresh(v=>v+1)}}/>
          <button className="btn refresh-report" disabled={loading} aria-busy={loading?true:feedback===requestKey?false:undefined}
            aria-live="polite" onClick={()=>setRefresh(v=>v+1)}>
            {loading?<><RefreshCw size={17}/>Refreshing</>:feedback===requestKey?<><Check size={17}/>Updated</>:<><RefreshCw size={17}/>{current?.error?"Retry":"Refresh"}</>}
          </button>
        </div>
        {!current && <p role="status">Preparing report…</p>}

        {current?.error && (
          <p className="error-message" role="alert">
            {current.error}
          </p>
        )}

        {report && (
          <>
            {report.count === 0 && (
              <section className="profile-panel">
                <h2>No expenses for this month</h2>
                <p>Add an expense or choose another month.</p>
              </section>
            )}

            <div className="trio block">
              {report.currencies.map(g=><article className="metric" key={g.currency}><div className="between"><small>Total spent · {g.currency}</small><Wallet size={18}/></div><strong>{displayMoney(g.currency,g.total)}</strong></article>)}
              <article className="metric"><div className="between"><small>Entries</small><ReceiptText size={18}/></div><strong>{report.count}</strong></article>
              <article className="metric"><div className="between"><small>Currencies</small><CircleDollarSign size={18}/></div><strong>{report.currencies.length}</strong></article>
            </div>
            <div className="pair block">
            <div className="stack">
            {report.currencies.map((group) => (
              <section
                className="profile-panel report-section"
                key={`${group.currency}:${group.minorUnit}`}
              >
                <h2>Category breakdown · {currencyLabel(group.currency)}</h2>

                <div className="report-table-wrap">
                  <table className="report-table">
                    <thead>
                      <tr>
                        <th scope="col">Category</th>
                        <th scope="col">Entries</th>
                        <th scope="col">Amount</th>
                      </tr>
                    </thead>

                    <tbody>
                      {group.categories.map((category) => (
                        <tr key={category.category}>
                          <td><span>{category.category}</span><progress className="category-share" aria-label={category.category + " share of spending"} value={Number(category.total)} max={Number(group.total) || 1}/></td>
                          <td>{category.count}</td>
                          <td>{category.total}</td>
                        </tr>
                      ))}
                    </tbody>

                    <tfoot>
                      <tr>
                        <th scope="row">Total</th>
                        <td>{group.count}</td>
                        <td>{group.total}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            ))}

            </div>
            {report.count > 0 && (
              <section className="profile-panel report-section report-detail">
                <h2>Expense details</h2>

                <div className="report-table-wrap">
                  <table className="report-table">
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Purpose</th>
                        <th scope="col">Category</th>
                        <th scope="col">Amount</th>
                      </tr>
                    </thead>

                    <tbody>
                      {report.expenses.map((expense) => (
                        <tr key={expense.id}>
                          <td>{dateLabel(expense.date)}</td>
                          <td>{expense.purpose}</td>
                          <td>{expense.category}</td>
                          <td>{displayMoney(expense.currency,expense.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            </div>
            <div className="report-description">
              <h2>{monthLabel(report.month)}</h2>
              <p>{report.name} · {report.count} active expenses</p>
              <p>
                Personal expenses only. Deleted/voided expenses,
                lending, borrowing, and repayments are excluded.
              </p>
            </div>

          </>
        )}
      </section>
    </main>
  );
}

import { openScreen } from "../lib/navigation";
import { createPortal } from "react-dom";
import { zeroExpenseTotal } from "../lib/dailyExpenseTotals";
import { useEffect, useState } from "react";
import { currencyLabel, displayMoney } from "../lib/currencyLabel";
import { api } from "../lib/api";
import { ArrowDownLeft, ArrowUpRight, RefreshCw } from "lucide-react";

type CurrencyTotal = {
  currency: string;
  minorUnit: number;
  totalLent: string;
  repaymentsReceived: string;
  owedToYou: string;
  totalBorrowed: string;
  repaymentsMade: string;
  youOwe: string;
};

type Props = {
  pendingPayments?: number;
  metricsHost?: HTMLElement | null;
  defaultCurrency?: string;
  contactId?: string;
  refreshKey?: number;
  onOpenPeople?: () => void;
};

type RecentEntry = {
  id: string; name: string; contactId: string; amount: string;
  currency: string; date: string; direction: string; kind: string;
};

type Result = {
  recent?: RecentEntry[];
  key: string;
  totals: CurrencyTotal[];
  error: string;
};

export default function LoanSummary({
  metricsHost, defaultCurrency, contactId, pendingPayments = 0,
  refreshKey = 0,
  onOpenPeople,
}: Props) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  const path = contactId
    ? `/loans/summary?contactId=${encodeURIComponent(contactId)}`
    : "/loans/summary";

  const requestKey = `${path}:${refreshKey}:${retry}`;

  useEffect(() => {
    const controller = new AbortController();

    api<{ totals: CurrencyTotal[]; recent?: RecentEntry[] }>(path, {
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;

        setResult({
          key: requestKey,
          totals: data.totals,
          recent: data.recent,
          error: "",
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;

        setResult({
          key: requestKey,
          totals: [],
          error:
            err instanceof Error
              ? err.message
              : "Unable to load loan totals.",
        });
      });

    return () => controller.abort();
  }, [path, requestKey]);

  const current = result?.key === requestKey ? result : null;

  return (
    <section className="loan-summary-section">
      {metricsHost && defaultCurrency && createPortal((["owedToYou", "youOwe"] as const).map((field) => {
        const incoming = field === "owedToYou";
        return <button className={"metric balance-metric " + (incoming ? "incoming" : "outgoing")} key={field} title="Across all dates" onClick={onOpenPeople}>
          <div className="between"><small>{incoming ? "You are owed" : "You owe"}</small>{incoming?<ArrowDownLeft size={18}/>:<ArrowUpRight size={18}/>}</div>
          {!current || current.error ? <small>{current?.error ? "Unavailable" : "Loading…"}</small> :
            current.totals.length ? current.totals.map(t => <strong key={t.currency}>{displayMoney(t.currency,t[field])}</strong>) : <strong>{currencyLabel(defaultCurrency)} {zeroExpenseTotal(defaultCurrency).amount}</strong>}

        </button>;
      }), metricsHost)}
      <div className="loan-summary-heading between">
        <div>
          <h2>
            {contactId
              ? "Your totals with this person"
              : "People"}
          </h2>

          {contactId && <p>All recorded dates · Voided records excluded</p>}
        </div>

        {!contactId && <button className="round" onClick={onOpenPeople} aria-label="All people"><ArrowUpRight size={18}/></button>}
        {(contactId || current?.error) && <button
          type="button"
          className="button button-outline"
          disabled={!current}
          onClick={() => setRetry((value) => value + 1)}
        >
          <RefreshCw size={17} /> {current?.error ? "Retry" : "Refresh totals"}
        </button>}
      </div>

      {metricsHost && pendingPayments > 0 && <button className="review-payments" onClick={onOpenPeople}>
        {pendingPayments} {pendingPayments === 1 ? "repayment" : "repayments"} to review <ArrowUpRight size={16}/>
      </button>}
      {metricsHost && current?.recent?.map(entry => {
        const lent = entry.direction === "LENT";
        const label = entry.kind === "ADVANCE"
          ? (lent ? "You lent" : "You borrowed")
          : (lent ? "Repayment received" : "You repaid");
        return <button className="listrow money-activity" key={entry.id}
          onClick={() => openScreen("people", { person: entry.contactId })}>
          <span aria-hidden="true" className="avatar loan-initials">{entry.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</span>
          <span className="loan-person">{entry.name}<small>{label} · {new Date(entry.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</small></span>
          <strong className="end">{displayMoney(entry.currency,entry.amount)}</strong>
        </button>;
      })}
      {!current && (
        <p role="status">Loading loan totals…</p>
      )}

      {current?.error && (
        <p className="error-message" role="alert">
          {current.error}
        </p>
      )}

      {current && !current.error && current.totals.length === 0 && !current.recent?.length && (
        contactId ? <div className="profile-panel">
          <h3>No active loan records</h3>
          <p className="profile-member">
            Total lent: 0 · Total borrowed: 0.
            Currency totals appear after you record a loan.
          </p>
        </div> : <p className="profile-member">No lending or borrowing activity yet.</p>
      )}

      {!contactId && current && current.totals.length > 0 && !current.recent?.length &&
        <button className="button button-outline" onClick={onOpenPeople}>View balances in People</button>}
      {current && current.totals.length > 0 && contactId && <details className="loan-breakdown" open={!metricsHost || !current.recent?.length}>
        <summary>Balance breakdown</summary>
        {current.totals.map((total) => (
        <article
          className="currency-loan-summary"
          key={`${total.currency}:${total.minorUnit}`}
        >
          <span className="loan-currency-label">
            {currencyLabel(total.currency)}
          </span>

          <div className="loan-summary-grid">
                        <section className="loan-summary-card lent-summary">
              {onOpenPeople && <button type="button" className="loan-card-link" onClick={onOpenPeople} aria-label={`Owed to you ${currencyLabel(total.currency)} ${total.owedToYou}. Open People`} />}
              <p className="loan-summary-label"><ArrowDownLeft size={18} /> Owed to you</p>

              <strong className="loan-summary-value">
                {currencyLabel(total.currency)} {total.owedToYou}
              </strong>

              <p className="profile-member">
                Remaining amount after repayments.
              </p>

              <dl>
                <div>
                  <dt>Repayments received</dt>
                  <dd>
                    {currencyLabel(total.currency)} {total.repaymentsReceived}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="loan-summary-card borrowed-summary">
              {onOpenPeople && <button type="button" className="loan-card-link" onClick={onOpenPeople} aria-label={`Total borrowed ${currencyLabel(total.currency)} ${total.totalBorrowed}. Open People`} />}
              <p className="loan-summary-label"><ArrowUpRight size={18} /> Total borrowed</p>
              <strong className="loan-summary-value">
                {currencyLabel(total.currency)} {total.totalBorrowed}
              </strong>

              <dl>
                <div>
                  <dt>You repaid</dt>
                  <dd>
                    {currencyLabel(total.currency)} {total.repaymentsMade}
                  </dd>
                </div>

                <div className="outstanding-line">
                  <dt>You still owe</dt>
                  <dd>
                    {currencyLabel(total.currency)} {total.youOwe}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </article>
        ))}
      </details>}
    </section>
  );
}

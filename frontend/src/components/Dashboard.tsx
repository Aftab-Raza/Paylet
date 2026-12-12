import QuickReceipt from "./QuickReceipt";
import type {Receipt} from "./AiQuickAdd";
import { Workspace } from "../lib/workspace";
import { useRef } from "react";
import { Wallet, ArrowUpRight, ArrowRight, SlidersHorizontal, ChartNoAxesColumnIncreasing } from "lucide-react";
import MonthPicker from "./MonthPicker";
import SpendingChart from "./SpendingChart";
import { dailyExpenseTotals } from "../lib/dailyExpenseTotals";
import { expandFrom, useHistoryParam } from "../lib/navigation";
import OverviewTools from "./OverviewTools";
import DailySpending from "./DailySpending";
import WorkspaceRail from "./WorkspaceRail";
import PageNavigation from "./PageNavigation";
import BrandMark from "./BrandMark";
import { useSuccessToast } from "../lib/successToast";
import { expenseDateInMonth, zeroExpenseTotal } from "../lib/dailyExpenseTotals";
import { useEffect, useState } from "react";
import { displayMoney as amount, currencyLabel } from "../lib/currencyLabel";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import type { User } from "../lib/api";
import AiQuickAdd from "./AiQuickAdd";
import Profile from "./Profile";
import People from "./People";
import LoanSummary from "./LoanSummary";
import Reports from "./Reports";
import Groups from "./Groups";

import ExpenseCategorySelect from "./ExpenseCategorySelect";
import { WorkspaceInvitations, useGroupInvitations } from "../hooks/useGroupInvitations";
import { CopyPlus, CheckCircle2, ChevronLeft, ChevronRight, CircleSlash, History, Pencil, Plus, ReceiptText, RefreshCw, Users, Utensils, ShoppingBasket, Bus, ShoppingBag, House, HeartPulse, GraduationCap, Film, Zap } from "lucide-react";
import Modal from "./Modal";
import InvitePaylet from "./InvitePaylet";
import { openScreen, useScreen } from "../lib/navigation";

function ExpenseCategoryIcon({ category }: { category: string }) {
    const Icon = ({ food: Utensils, groceries: ShoppingBasket, travel: Bus, transport: Bus, shopping: ShoppingBag, rent: House, housing: House, health: HeartPulse, healthcare: HeartPulse, education: GraduationCap, entertainment: Film, utilities: Zap } as Record<string, typeof ReceiptText>)[category.toLowerCase()] ?? ReceiptText;
    return <Icon size={20} strokeWidth={2} />;
}

type Expense = {
    source?: "PERSONAL" | "SHARED";
    groupId?: string;
    billId?: string;
    id: string;
    amount: string;
    currency: string;
    purpose: string;
    category: string;
    date: string;
    version: number;
    voidedAt: string | null;
};

type Summary = {
    expenses: Expense[];
    totals: {
        currency: string;
        amount: string;
    }[];
    count: number;
};

type Choices = {
    currencies: string[];
    categories: string[];
};

type Revision = {
    id: string;
    action: string;
    createdAt: string;
    snapshot: Expense;
};

type Props = {
    user: User;
    onUserChange: (user: User) => void;
    onLogout: () => Promise<void>;
    logoutBusy: boolean;
    logoutError: string;
};

function todayIn(timezone: string): string {
    const parts = new Intl.DateTimeFormat("en", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date());

    const get = (type: string) =>
        parts.find((part) => part.type === type)?.value ?? "";

    return `${get("year")}-${get("month")}-${get("day")}`;
}

function emptyExpense(user: User): Expense {
    return {
        id: crypto.randomUUID(),
        amount: "",
        currency: user.defaultCurrency,
        purpose: "",
        category: "Other",
        date: todayIn(user.timezone),
        version: 1,
        voidedAt: null,
    };
}

export default function Dashboard(props: Props) {
    const invitations = useGroupInvitations();
    return <WorkspaceInvitations.Provider value={invitations}><DashboardContent {...props} groupInvites={invitations}/></WorkspaceInvitations.Provider>;
}

function DashboardContent({ groupInvites,
    user,
    onUserChange,
    onLogout,
    logoutBusy,
    logoutError,
}: Props & {groupInvites: ReturnType<typeof useGroupInvitations>}) {
    const notifySuccess = useSuccessToast();
    const today = todayIn(user.timezone);
    const [showProfile, setShowProfile] = useScreen("profile");
    const [showLogs, setShowLogs] = useScreen("logs");
    const [showPeople, setShowPeople] = useScreen("people");
    const [showReports, setShowReports] = useScreen("reports");
    const [showGroups, setShowGroups] = useScreen("groups");
    const [saved, setSaved] = useState<{receipt:Receipt; date:string} | null>(null);
    const [quickText, setQuickText] = useState("");
    const [quickEntry, setQuickEntry] = useState<{ text: string; photo: boolean } | null>(null);
    const [action, setAction] = useState("");
    // Consume the shortcut only on its destination's first render.
    if (action && !((showGroups && action === "group") || (showPeople && action === "person"))) {
        setAction("");
    }
    const [showInvite, setShowInvite] = useState(false);
    const [query, setQuery] = useState("");
    const [category, setCategory] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [pendingPayments, setPendingPayments] = useState(0);
    const [showVoided, setShowVoided] = useState(false);
    const [voidTarget, setVoidTarget] = useState<Expense | null>(null);
    const [metricsHost, setMetricsHost] = useState<HTMLDivElement | null>(null);


    const [month, setMonth] = useState(
        () => {
            const params = new URLSearchParams(location.search);
            const requested = params.get("logMonth") ?? "";
            return params.get("screen") === "logs" && /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(requested) ? requested : todayIn(user.timezone).slice(0, 7);
        }
    );
    useEffect(() => {
        if (!showLogs) return;
        const url = new URL(location.href);
        url.searchParams.set("logMonth", month);
        window.history.replaceState(window.history.state, "", url);
    }, [showLogs, month]);
    const expenseDate = expenseDateInMonth(today, month);

    const [refresh, setRefresh] = useState(0);
    useEffect(() => {
        let previousScreen = new URLSearchParams(location.search).get("screen");
        function refreshAfterBack() {
            const currentScreen = new URLSearchParams(location.search).get("screen");
            if (previousScreen && !currentScreen) setRefresh((value) => value + 1);
            previousScreen = currentScreen;
        }
        window.addEventListener("popstate", refreshAfterBack);
        window.addEventListener("paylet:navigate", refreshAfterBack);
        return () => { window.removeEventListener("popstate", refreshAfterBack); window.removeEventListener("paylet:navigate", refreshAfterBack); };
    }, []);

    const [loaded, setLoaded] = useState<{
        month: string;
        refresh: number;
        summary: Summary;
        choices: Choices;
        today: string;
    } | null>(null);

    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [refreshing, setRefreshing] = useState(false);
    const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
    const [busy, setBusy] = useState(false);

    const [draft, setDraft] = useState<Expense | null>(null);
    const [editing, setEditing] = useState(false);
    const [addingCategory, setAddingCategory] = useState(false);
    const [expenseType, setExpenseType] = useState("personal");

    const [history, setHistory] = useState<Revision[] | null>(null);

    useEffect(() => {
        const controller = new AbortController();

        Promise.all([
            api<Summary>(
                `/expenses?month=${encodeURIComponent(month)}`,
                { signal: controller.signal }
            ),
            api<Choices>("/expenses/options", {
                signal: controller.signal,
            }),
        ])
            .then(([summary, choices]) => {
                if (controller.signal.aborted) return;

                setLoaded({
                    month,
                    refresh,
                    summary,
                    choices,
                    today,
                });

                setError("");
                setRefreshing(false);
            })
            .catch((err: unknown) => {
                if (controller.signal.aborted) return;

                setRefreshing(false);
                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to load expenses."
                );
            });

        return () => controller.abort();
    }, [month, refresh, today]);

    useEffect(() => {
        const checkDay = () => { if (todayIn(user.timezone) !== today) setRefresh((value) => value + 1); };
        const timer = window.setInterval(checkDay, 60_000);
        window.addEventListener("focus", checkDay);
        return () => { window.clearInterval(timer); window.removeEventListener("focus", checkDay); };
    }, [today, user.timezone]);

    const ready =
        loaded?.month === month &&
        loaded.refresh === refresh && loaded.today === today;

    const disabled = busy || logoutBusy;
    const visibleExpenses = (loaded?.summary.expenses ?? []).filter((expense) =>
        (showVoided || !expense.voidedAt) && (!category || expense.category === category) &&
        `${expense.purpose} ${expense.category} ${expense.amount} ${expense.currency} ${currencyLabel(expense.currency)}`.toLowerCase().includes(query.trim().toLowerCase())
    ).sort((a, b) => b.date.localeCompare(a.date));
    const displayedExpenses = showLogs ? visibleExpenses : visibleExpenses.slice(0, 4);
    const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

    function changeMonth(value: string) {
        setMonth(value);
        setHistory(null);
        setError("");
    }

    function shiftMonth(offset: number) {
        const [year, monthNumber] = month.split("-").map(Number);
        const next = new Date(Date.UTC(year, monthNumber - 1 + offset, 1)).toISOString().slice(0, 7);
        if (next >= "1900-01" && next <= "2199-12") changeMonth(next);
    }

    function updateDraft(field: keyof Expense, value: string) {
        setDraft((current) =>
            current
                ? { ...current, [field]: value }
                : current
        );
    }

    function beginAdd() {
        setAddingCategory(false);
        setDraft(emptyExpense(user));
        setEditing(false);
        setExpenseType("personal");
        setError("");
        setNotice("");
    }

    function repeatExpense(expense: Expense) {
        setAddingCategory(false);
        setDraft({ ...emptyExpense(user), amount: expense.amount, currency: expense.currency, purpose: expense.purpose, category: expense.category });
        setEditing(false); setExpenseType("personal"); setError(""); setNotice("");
    }

    async function saveExpense(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!draft || busy || addingCategory || expenseType !== "personal") {
            return;
        }

        setBusy(true);
        setSaveState("saving");
        setError("");
        setNotice("");

        const body = {
            amount: draft.amount,
            currency: draft.currency,
            purpose: draft.purpose,
            category: draft.category,
            date: draft.date,
            ...(editing
                ? { version: draft.version }
                : { id: draft.id }),
        };

        try {
            await api(
                editing
                    ? `/expenses/${draft.id}`
                    : "/expenses",
                {
                    method: editing ? "PATCH" : "POST",
                    body: JSON.stringify(body),
                }
            );

            setSaveState("saved");
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                await new Promise(resolve => window.setTimeout(resolve, 450));
            }
            setMonth(draft.date.slice(0, 7));
            setDraft(null);
            setHistory(null);
            setRefresh((value) => value + 1);

            notifySuccess(editing ? "Expense updated." : "Expense saved.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to save."
            );
        } finally {
            setSaveState("idle");
            setBusy(false);
        }
    }

    async function voidExpense(expense: Expense) {
        setBusy(true);
        setError("");
        setNotice("");

        try {
            await api(`/expenses/${expense.id}/void`, {
                method: "POST",
                body: JSON.stringify({
                    version: expense.version,
                }),
            });

            setHistory(null);
            setRefresh((value) => value + 1);
            setNotice("Expense voided.");
            setVoidTarget(null);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to void expense."
            );
        } finally {
            setBusy(false);
        }
    }

    async function openHistory(expense: Expense) {
        setBusy(true);
        setError("");

        try {
            const result = await api<{
                history: Revision[];
            }>(`/expenses/${expense.id}/history`);

            setDetail(null);
            setHistory(result.history);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to load history."
            );
        } finally {
            setBusy(false);
        }
    }

    function secondaryPage() {
    if (showGroups) {
        return (
            <Groups timezone={user.timezone} startAdding={action === "group"} invites={groupInvites}
                onBack={() => {
                    setShowGroups(false);
                    setRefresh((value) => value + 1);
                }}
            />
        );
    }
    if (showReports) {
        return (
            <Reports
                timezone={user.timezone}
                onBack={() => setShowReports(false)}
            />
        );
    }
    if (showPeople) {
        return (
            <People startAdding={action === "person"}
                onBack={() => {
                    setShowPeople(false);
                    setRefresh((value) => value + 1);
                }}
            />
        );
    }
    if (showProfile) {
        return (
                <Profile
                    onBack={() => { setShowProfile(false); setRefresh((value) => value + 1); }}
                    onUserChange={onUserChange}
                    onLogout={onLogout}
                    logoutBusy={logoutBusy}
                    logoutError={logoutError}
                />
        );
    }

    }
    const [screen] = useHistoryParam("screen");
    const [group] = useHistoryParam("group");
    const [person] = useHistoryParam("person");
    const bill = useRef<(() => void) | null>(null);
    const [detail, setDetail] = useState<Expense | null>(null);
    const [chartOpen, setChartOpen] = useState(false);
    const initials = user.displayName.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase();
    function quick() {
        if (disabled || document.querySelector("dialog[open]")) return;
        if (showGroups && group) {
            if (bill.current) bill.current();
            else notifySuccess("Open a loaded group to add a bill.", { tone: "error" });
            return;
        }
        setSaved(null);setQuickEntry({text: "", photo: false});
    }
    useEffect(() => {
        function shortcut(e: KeyboardEvent) {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                quick();
            }
        }
        window.addEventListener("keydown", shortcut);
        return () => window.removeEventListener("keydown", shortcut);
    });
    const other = secondaryPage();
    const totals = ready && loaded.summary.totals.length ? loaded.summary.totals : [zeroExpenseTotal(user.defaultCurrency)];
    const daily = ready ? dailyExpenseTotals(loaded.summary.expenses, expenseDate) : [];
    const total = ready ? totals.map(t=><div className="amount expense-total" key={t.currency}>{amount(t.currency,t.amount)}</div>) : <div className="skeleton" role="status">{error ? "Unavailable" : "Loading…"}</div>;
    const monthName = new Date(month+"-01").toLocaleDateString("en",{month:"long", timeZone:"UTC"});
    const picker = <MonthPicker label="Month" id="expense-month" month={month} disabled={disabled} onChange={changeMonth}/>;
    const transactions = <div className="expense-list">
        <div className="between subhead"><span className="leftlabel">Recent transactions</span>
        <button className="round" aria-label="View all transactions" onClick={()=>openScreen("logs",{logMonth:month})}><ArrowUpRight size={18}/></button></div>
        <div className="tiles">{displayedExpenses.map(e=><button className="tile expense-row" key={e.id} aria-label={"Actions for "+e.purpose} onClick={event=>expandFrom(event.currentTarget,"expense-detail",()=>setDetail(e))}>
            <ExpenseCategoryIcon category={e.category}/><small>{e.purpose}{e.voidedAt?" · Voided":""}</small><strong>{amount(e.currency,e.amount)}</strong>
        </button>)}</div>
        {ready && !displayedExpenses.length && <p>{loaded.summary.expenses.length?"No matching expenses":"No expenses recorded"}</p>}
    </div>;
    const activeFilters = Boolean(query.trim() || category || showVoided);
    const filters = <button className="btn filter-toggle" onClick={()=>setFiltersOpen(true)}><SlidersHorizontal size={17}/> Filters{activeFilters?" •":""}</button>;
    const spending = ready && <DailySpending key={month} expenses={loaded.summary.expenses} month={month} day={expenseDate} currency={user.defaultCurrency}/>;
    const add = <button className={showLogs?"btn primary":"btn"} disabled={!ready || disabled} onClick={beginAdd}><Plus size={18}/>Add expense</button>;
    const dashboard = !other && !showLogs;
    const brand = <span className="brand"><BrandMark/>Paylet</span>;
    const pullStart = useRef<number | null>(null);
    const [pull,setPull] = useState(0);
    const status = <>
      {(error || logoutError) && !draft && !voidTarget && <p className="error-message" role="alert">{error || logoutError} <button className="btn" onClick={()=>{setError("");setRefresh(v=>v+1)}}>Retry</button></p>}
      {notice && <p className="google-success" role="status">{notice}</p>}
    </>;
    return <Workspace.Provider value={{initials,quick,bill,revision:refresh}}>
      <div className={dashboard?"app dashboard":"app"}
        onTouchStart={e=>{
          if(!other && !disabled && !refreshing && !window.scrollY && e.touches.length===1 && !document.querySelector("dialog[open],details[open]"))
            pullStart.current=e.touches[0].clientY;
        }}
        onTouchMove={e=>{
          if (pullStart.current===null) return;
          if (window.scrollY>0 || e.touches.length!==1) { pullStart.current=null;setPull(0);return }
          setPull(Math.min(100,Math.max(0,e.touches[0].clientY-pullStart.current)));
        }}
        onTouchCancel={()=>{pullStart.current=null;setPull(0)}}
        onTouchEnd={()=>{
          if(pullStart.current!==null && pull>=80){setError("");setRefreshing(true);setRefresh(v=>v+1)}
          pullStart.current=null;setPull(0);
        }}>
        {!other && (pull>10 || refreshing) && <div className="pull-indicator" role="status"><RefreshCw className={refreshing?"spin":""} size={16}/>{refreshing?"Refreshing…":pull>=80?"Release to refresh":"Pull to refresh"}</div>}
        <WorkspaceRail disabled={disabled}/>
        {dashboard && <aside className="side metal">
          {brand}<h1>Overview</h1>
          <article className="wallet month-expense-card" aria-label={"Expenses in "+month}>
            <div className="between">{brand}<Wallet size={18}/></div>
            <div><small>Recorded spending</small>{total}</div>
            <small>{monthLabel} · {totals.map(t=>t.currency).join(" / ")}</small>
          </article>
          <div className="sideaux">
            <div className="tabs"><button className="tab active" onClick={()=>openScreen("logs",{logMonth:month})}>Activity</button><button className="tab" onClick={()=>setShowReports(true)}>Report</button></div>
            {transactions}
          </div>
          <div className="mobileonly"><div className="mobilehero">
            <div className="topline">{brand}</div>
            <button className="avatar" aria-label="My profile" onClick={()=>setShowProfile(true)}>{initials}</button>
            <small>Recorded spending · {monthName}</small>{total}
            <button className="round orbbtn" aria-label="Quick Add" onClick={event=>expandFrom(event.currentTarget,"quick-panel",quick)}><Plus size={20}/></button>
            <div className="actions">{picker}<button className="btn" onClick={()=>setShowReports(true)}><ChartNoAxesColumnIncreasing size={18}/>Report</button></div>
          </div></div>
        </aside>}
        {other ?? <main className="workarea signed-in-page" key={screen}>
          <PageNavigation onBack={()=>setShowLogs(false)} disabled={disabled} onPendingPayments={setPendingPayments}/>
          {status}
          {showLogs ? <>
            <div className="pageheading"><div><small>Activity</small><h1>Monthly activity</h1></div>{filters}</div>
            <div className="actions month-toolbar">
              {picker}
              <button className="btn" disabled={disabled || month==="1900-01"} onClick={()=>shiftMonth(-1)}><ChevronLeft size={16}/>Previous month</button>
              <button className="btn" disabled={disabled || month==="2199-12"} onClick={()=>shiftMonth(1)}>Next month<ChevronRight size={16}/></button>
              {add}
            </div>
            <div className="bgband metal block"><div className="between"><small>Recorded spending · {monthLabel}</small>
              <button className="round" aria-label="Refresh expenses" aria-busy={refreshing} disabled={disabled || refreshing} onClick={()=>{setError("");setRefreshing(true);setRefresh(v=>v+1)}}><RefreshCw className={refreshing?"spin":""} size={18}/></button></div>{total}</div>
            {ready && <div className="pair block">
              <section className="panel expense-list"><h2>{monthName} entries</h2>
                {!visibleExpenses.length && <div className="stack"><p>{activeFilters?"No matching expenses":"No expenses recorded"}</p>{activeFilters?filters:add}</div>}
                {visibleExpenses.map(e=><button className="listrow expense-row" key={e.id} onClick={event=>expandFrom(event.currentTarget,"expense-detail",()=>setDetail(e))} aria-label={"Actions for "+e.purpose}>
                  <span className="sym"><ExpenseCategoryIcon category={e.category}/></span><span>{e.purpose}<small>{e.category} · {e.date}{e.source==="SHARED"?" · Shared":""}{e.voidedAt?" · Voided":""}</small></span><span className="end">{amount(e.currency,e.amount)}</span>
                </button>)}
              </section>
              <section className="panel">{spending}<button className="btn" onClick={()=>setChartOpen(true)}>Category breakdown <ArrowRight size={17}/></button></section>
            </div>}
          </> : <>
            <div className="dashintro"><div><small>{new Date(today).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"})}</small>
              <h1><MonthPicker id="overview-month" month={month} label="Month" onChange={changeMonth}/> spending</h1></div>{add}</div>
            <section className="mobileonly mob-recent">{transactions}</section>
            <OverviewTools text={quickText} onTextChange={setQuickText} onAdd={beginAdd} ready={ready} onInvite={()=>setShowInvite(true)} disabled={disabled} onStart={(task,text)=>{
              if(task==="text" || task==="photo"){setSaved(null);setQuickEntry({text,photo:task==="photo"});return}
              setAction(task);openScreen(task==="person"?"people":"groups");
            }} spending={spending} tools={<>{filters}<button className="btn" onClick={()=>setChartOpen(true)}>Spending by category</button></>}
              metrics={<div className="trio block"><div className="loan-metrics" ref={setMetricsHost}/>
                <article className="metric daily-expense-card"><div className="between"><small>{expenseDate===today?"Spent today":"Spent · "+expenseDate}</small><ReceiptText size={17}/></div>
                  {ready ? (daily.length ? daily : [zeroExpenseTotal(user.defaultCurrency)]).map(t=><strong key={t.currency}>{amount(t.currency,t.amount)}</strong>) : "—"}
                </article></div>}
              lending={<LoanSummary pendingPayments={pendingPayments} metricsHost={metricsHost} defaultCurrency={user.defaultCurrency} refreshKey={refresh} onOpenPeople={()=>setShowPeople(true)}/>}/>
          </>}
        </main>}
        {filtersOpen && <Modal title="Activity filters" onClose={()=>setFiltersOpen(false)}>
          <div className="stack activity-filters">
            <label>Search expenses<input type="search" placeholder="Search expenses…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
            <label>Category<select aria-label="Filter by category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{Array.from(new Set([...(loaded?.summary.expenses.map(e=>e.category)??[]),category])).filter(Boolean).sort().map(item=><option key={item}>{item}</option>)}</select></label>
            <label className="people-checkbox"><input type="checkbox" checked={showVoided} onChange={e=>setShowVoided(e.target.checked)}/>Show voided</label>
            <div className="actions"><button className="btn" onClick={()=>{setQuery("");setShowVoided(false);setCategory("")}}>Reset</button><button className="btn primary" onClick={()=>setFiltersOpen(false)}>Show {visibleExpenses.length} entries</button></div>
          </div>
        </Modal>}
        {chartOpen && <Modal title="Category breakdown" onClose={()=>setChartOpen(false)}>
          <SpendingChart expenses={loaded?.summary.expenses??[]} month={month} today={today} defaultCurrency={user.defaultCurrency} selectedCategory={category} onSelect={v=>{setCategory(v);setChartOpen(false)}}/>
        </Modal>}
        {detail && <Modal className="expense-detail" title="Expense details" busy={busy} onClose={()=>{setDetail(null);setError("")}}>
          <div className="ticket"><small>{detail.date} · {detail.category}</small><div className="amount">{amount(detail.currency,detail.amount)}</div><h3>{detail.purpose}</h3></div>
          <div className="actions block">
            {detail.voidedAt && <p>Voided · excluded from totals</p>}
            {detail.source==="SHARED" ? <button className="btn" onClick={()=>{setDetail(null);openScreen("groups",detail.groupId?{group:detail.groupId}:{})}}><Users size={18}/>View in Groups</button> : <>
              {!detail.voidedAt && <>
                <button className="btn" onClick={()=>{repeatExpense(detail);setDetail(null)}}><CopyPlus size={17}/>Add again</button>
                <button className="btn primary" onClick={()=>{setDraft({...detail});setDetail(null);setEditing(true);setAddingCategory(false);setExpenseType("personal");setError("");setNotice("")}}><Pencil size={17}/>Edit</button>
                <button className="btn" onClick={()=>{setVoidTarget(detail);setDetail(null)}}><CircleSlash size={17}/>Void</button>
              </>}
              <button className="btn" disabled={busy} onClick={()=>void openHistory(detail)}><History size={17}/>History</button>
            </>}
          </div>{error && <p role="alert">{error}</p>}
        </Modal>}
        {saved && !quickEntry && <QuickReceipt key={saved.receipt.id} {...saved} dismiss={()=>setSaved(null)}
          onUndo={()=>{setSaved(null);setRefresh(v=>v+1);notifySuccess("Entry removed from totals.")}}/>}
        {quickEntry && <AiQuickAdd initialText={quickEntry.text} photoMode={quickEntry.photo} personId={showPeople?person:null} user={user} fallbackOptions={loaded?.choices}
            onBack={()=>setQuickEntry(null)} onSaved={(receipt,date)=>{
              setQuickEntry(null);setQuickText("");setRefresh(v=>v+1);
              if(receipt.alreadySaved) notifySuccess("Entry already saved. No duplicate was added.");
              else setSaved({receipt,date});
            }}/>}
                {draft && (
                    <Modal className="expense-drawer" title={editing ? "Edit expense" : "Add expense"} busy={disabled} onClose={() => { setDraft(null); setError(""); }}>
                        {error && <p className="error-message" role="alert">{error}</p>}

                        <form onSubmit={saveExpense}>
                            <fieldset className="expense-form" disabled={disabled}>
                                {!editing && (
                                    <div className="expense-field-group">
                                        <label htmlFor="expense-type">
                                            Expense type
                                        </label>

                                        <select
                                            id="expense-type"
                                            value={expenseType}
                                            onChange={(event) => {
                                                setExpenseType(event.target.value);
                                                setAddingCategory(false);
                                            }}
                                        >
                                            <option value="personal">
                                                Personal expense
                                            </option>

                                            <option value="shared">
                                                Split with others
                                            </option>
                                        </select>
                                    </div>
                                )}

                                {expenseType === "shared" ? (
                                    <div className="pending-message">
                                        <p>Choose a group and add the shared bill there. Only your share counts toward your monthly spending.</p>
                                        <button type="button" className="button button-blue" onClick={() => { setDraft(null); setShowGroups(true); }}>Open groups</button>
                                    </div>
                                ) : (
                                    <>
                                        <div className="profile-fields-row expense-money-group">
                                            <div>
                                                <label htmlFor="expense-amount">
                                                    Amount
                                                </label>

                                                <input
                                                    id="expense-amount"
                                                    data-autofocus
                                                    inputMode="decimal"
                                                    placeholder="100.00"
                                                    value={draft.amount}
                                                    onChange={(event) =>
                                                        updateDraft(
                                                            "amount",
                                                            event.target.value
                                                        )
                                                    }
                                                    pattern="[0-9]{1,12}(\.[0-9]{1,4})?"
                                                    required
                                                />
                                            </div>

                                            <div>
                                                <label htmlFor="expense-currency">
                                                    Currency
                                                </label>

                                                <select
                                                    id="expense-currency"
                                                    value={draft.currency}
                                                    onChange={(event) =>
                                                        updateDraft(
                                                            "currency",
                                                            event.target.value
                                                        )
                                                    }
                                                >
                                                    {Array.from(
                                                        new Set([
                                                            draft.currency,
                                                            ...(loaded?.choices.currencies ?? []),
                                                        ])
                                                    )
                                                        .sort()
                                                        .map((currency) => (
                                                            <option
                                                                key={currency}
                                                                value={currency}
                                                            >
                                                                {currencyLabel(currency)}
                                                            </option>
                                                        ))}
                                                </select>
                                            </div>
                                        </div>

                                        <div className="expense-field-group">
                                        <label htmlFor="expense-purpose">
                                            Description
                                        </label>

                                        <input
                                            id="expense-purpose"
                                            placeholder="Lunch, groceries, bus ticket…"
                                            value={draft.purpose}
                                            maxLength={200}
                                            onChange={(event) =>
                                                updateDraft(
                                                    "purpose",
                                                    event.target.value
                                                )
                                            }
                                            required
                                        />

                                                <ExpenseCategorySelect key={draft.id} value={draft.category} categories={loaded?.choices.categories ?? []} onChange={name => updateDraft("category", name)} onEditingChange={setAddingCategory} onSavingChange={setBusy} onAdded={name => setLoaded(current => current ? { ...current, choices: { ...current.choices, categories: [...new Set([...current.choices.categories, name])] } } : current)}/>

                                        </div>

                                        <div className="expense-field-group">
                                                <label htmlFor="expense-date">
                                                    Date
                                                </label>

                                                <input
                                                    id="expense-date"
                                                    type="date"
                                                    min="1900-01-01"
                                                    max="2199-12-31"
                                                    value={draft.date}
                                                    onChange={(event) =>
                                                        updateDraft(
                                                            "date",
                                                            event.target.value
                                                        )
                                                    }
                                                    required
                                                />
                                        </div>
                                    </>
                                )}

                                <div className="profile-actions">
                                    {expenseType === "personal" && (
                                        <button
                                            className="button button-primary expense-save"
                                            data-save-state={saveState}
                                            type="submit"
                                            disabled={addingCategory}
                                        >
                                            <span>{saveState === "saved" && <CheckCircle2 size={18} aria-hidden="true" />} {saveState === "saved" ? "Saved" : saveState === "saving" ? "Saving…" : "Save expense"}</span>
                                        </button>
                                    )}

                                    <button
                                        className="button button-outline"
                                        type="button"
                                        onClick={() => { setDraft(null); setError(""); }}
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </fieldset>
                        </form>
                    </Modal>
                )}





                {history && (
                    <Modal title="Expense history" onClose={() => setHistory(null)}>
                    <div className="expense-history">

                        {history.map((revision) => (
                            <article key={revision.id}>
                                <strong>{revision.action}</strong>

                                <p>
                                    {new Date(
                                        revision.createdAt
                                    ).toLocaleString(undefined, {
                                        timeZone: user.timezone,
                                    })}
                                </p>

                                <p>
                                    {revision.snapshot.purpose} ·{" "}
                                    {currencyLabel(revision.snapshot.currency)}{" "}
                                    {revision.snapshot.amount}
                                </p>

                                <p>
                                    {revision.snapshot.category} ·{" "}
                                    {revision.snapshot.date}
                                </p>
                            </article>
                        ))}

                        <button
                            type="button"
                            className="button button-outline"
                            onClick={() => setHistory(null)}
                        >
                            Close history
                        </button>
                    </div>
                    </Modal>
                )}

                {showInvite && <InvitePaylet onClose={() => setShowInvite(false)} />}
                {voidTarget && <Modal title="Void this expense?" busy={busy} onClose={() => { setVoidTarget(null); setError(""); }}>
                    <p><strong>{voidTarget.purpose}</strong> · {currencyLabel(voidTarget.currency)} {voidTarget.amount}</p>
                    <p className="form-description">This expense will be excluded from your totals. Its history will remain available.</p>
                    {error && <p className="error-message" role="alert">{error}</p>}
                    <div className="profile-actions"><button className="button button-danger" disabled={busy} onClick={() => void voidExpense(voidTarget)}><CircleSlash size={18} /> {busy ? "Voiding..." : "Void expense"}</button><button className="button button-outline" disabled={busy} onClick={() => { setVoidTarget(null); setError(""); }}>Keep expense</button></div>
                </Modal>}
      </div>
    </Workspace.Provider>;
}

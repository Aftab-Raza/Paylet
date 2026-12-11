import OverviewTools from "./OverviewTools";
import DailySpending from "./DailySpending";
import WorkspaceRail from "./WorkspaceRail";
import MobileActions from "./MobileActions";
import PageNavigation from "./PageNavigation";
import BrandMark from "./BrandMark";
import { useSuccessToast } from "../lib/successToast";
import { expenseDateInMonth, zeroExpenseTotal } from "../lib/dailyExpenseTotals";
import { Fragment, useEffect, useState } from "react";
import { currencyLabel } from "../lib/currencyLabel";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import type { User } from "../lib/api";
import AiQuickAdd from "./AiQuickAdd";
import ThemeToggle from "./ThemeToggle";
import Profile from "./Profile";
import People from "./People";
import LoanSummary from "./LoanSummary";
import Reports from "./Reports";
import Groups from "./Groups";
import NotificationCenter from "./NotificationCenter";

import ExpenseCategorySelect from "./ExpenseCategorySelect";
import { WorkspaceInvitations, useGroupInvitations } from "../hooks/useGroupInvitations";
import "./groups.css";
import { MoreHorizontal, CopyPlus, ArrowUpLeft, BarChart3, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleSlash, History, Pencil, Plus, ReceiptText, RefreshCw, Search, Sparkles, UserRound, Users, ChevronDown, Utensils, ShoppingBasket, Bus, ShoppingBag, House, HeartPulse, GraduationCap, Film, Zap } from "lucide-react";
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
    const [showAi, setShowAi] = useScreen("ai");
    const [showProfile, setShowProfile] = useScreen("profile");
    const [showLogs, setShowLogs] = useScreen("logs");
    const [showPeople, setShowPeople] = useScreen("people");
    const [showReports, setShowReports] = useScreen("reports");
    const [showGroups, setShowGroups] = useScreen("groups");
    const [quickText, setQuickText] = useState("");
    const [action, setAction] = useState("");
    // Consume the shortcut only on its destination's first render.
    if (action && !((showAi && (action === "text" || action === "photo")) ||
        (showGroups && action === "group") || (showPeople && action === "person"))) {
        setAction("");
        setQuickText("");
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
    if (showAi) return <AiQuickAdd initialText={quickText} photoMode={action === "photo"} onBack={() => { setShowAi(false); setRefresh((value) => value + 1); }} />;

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

    const dashboardLinks = <>
                    <button type="button" className="button button-purple dashboard-ai-nav" disabled={disabled || Boolean(draft)} onClick={() => setShowAi(true)}><Sparkles size={18} /> AI Quick Add</button>
                    <button
                        type="button"
                        className="button button-blue pg-nav"
                        disabled={busy || Boolean(draft)}
                        onClick={() => setShowGroups(true)}
                    >
                        <Users size={18} /> Groups
                        {groupInvites.invitations.length > 0 && (
                            <span className="pg-badge" aria-label={`${groupInvites.invitations.length} pending invitations`}>
                                {groupInvites.invitations.length}
                            </span>
                        )}
                    </button>
                    <button
                        type="button"
                        className="button button-outline"
                        disabled={disabled || Boolean(draft)}
                        onClick={() => setShowReports(true)}
                    >
                        <BarChart3 size={18} /> Reports
                    </button>
                    <button
                        type="button"
                        className="button button-blue"
                        disabled={disabled || Boolean(draft)}
                        onClick={() => setShowPeople(true)}
                    >
                        <UserRound size={18} /> People
                    </button>

                    <button
                        type="button"
                        className="button button-outline"
                        disabled={disabled || Boolean(draft)}
                        onClick={() => setShowProfile(true)}
                    >
                        <span aria-hidden="true" className="nav-avatar">{user.displayName.slice(0, 1).toUpperCase()}</span> My profile
                    </button>
    </>;

    const transactions = ready && loaded && (
                    <section className="expense-list">
                        <div className="activity-heading">
                            <h2>{showLogs ? "All expenses" : "Recent transactions"}</h2>
                            {showLogs ? <span className="activity-count">{visibleExpenses.length} {visibleExpenses.length === 1 ? "transaction" : "transactions"}</span> :
                                <button className="filter-toggle" type="button" aria-expanded={filtersOpen} aria-controls="transaction-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
                                    <Search size={16} /> Filters{(query.trim() || category || showVoided) && <span aria-label="active"> •</span>}
                                </button>}
                        </div>
                        <div id="transaction-filters" hidden={!showLogs && !filtersOpen} className="activity-filters">
                            <div className="search-field"><Search size={18} /><input aria-label="Search expenses" placeholder="Search expenses..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
                            <select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{Array.from(new Set(loaded.summary.expenses.map((expense) => expense.category))).sort().map((item) => <option key={item}>{item}</option>)}</select>
                            <label className="people-checkbox"><input type="checkbox" checked={showVoided} onChange={(event) => setShowVoided(event.target.checked)} /> Show voided</label>
                            {!showLogs && <button className="filter-toggle" type="button" onClick={() => { setQuery(""); setCategory(""); setShowVoided(false); }}>Reset</button>}
                        </div>

                        {loaded.summary.expenses.length === 0 && (
                            <div className="empty-activity">
                                <ReceiptText size={36} />
                                <h3>No expenses recorded</h3>
                                <p>
                                    Add your first personal expense to get started.
                                </p>
                                <button className="button button-primary" disabled={disabled} onClick={beginAdd}><Plus size={18} /> Add expense</button>
                            </div>
                        )}

                        {loaded.summary.expenses.length > 0 && visibleExpenses.length === 0 && <div className="empty-activity"><Search size={28} /><h3>No matching expenses</h3><button className="button button-outline" onClick={() => { setQuery(""); setCategory(""); setShowVoided(false); }}>Clear filters</button></div>}

                        {displayedExpenses.map((expense, index) => (
                            <Fragment key={expense.id}>
                            {(index === 0 || displayedExpenses[index - 1].date !== expense.date) && <h3 className={showLogs ? "expense-date-heading" : "expense-date-heading overview-date"}><CalendarDays size={17} aria-hidden="true" /><time dateTime={expense.date}>{new Intl.DateTimeFormat("en-IN", { ...(showLogs ? {weekday: "short", year: "numeric"} as const : {}), day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${expense.date}T00:00:00Z`))}</time></h3>}
                            <article
                                className={`expense-row expense-tone-${expense.category === "Food" || expense.category === "Groceries" ? "food" : expense.category === "Travel" ? "travel" : "other"} ${expense.voidedAt ? "is-void" : ""
                                    }`}
                                key={expense.id}
                            >
                                <div className="transaction-detail">
                                    <span className="transaction-icon expense-direction" aria-hidden="true"><ExpenseCategoryIcon category={expense.category} /><span className="expense-direction-badge"><ArrowUpLeft size={11} strokeWidth={2.5} /></span></span>
                                    <div>
                                    <h3>{expense.purpose}</h3>
                                    {expense.source === "SHARED" && <span className="pg-tag">Shared · your portion</span>}

                                    <p>
                                        {expense.category}
                                    </p>

                                    {expense.voidedAt && (
                                        <span className="void-label">
                                            Voided · excluded from totals
                                        </span>
                                    )}
                                    </div>
                                </div>

                                <div className="expense-row-right">
                                    <strong>
                                        {currencyLabel(expense.currency)} {expense.amount}
                                    </strong>

                                    <details className="ledger-actions"><summary aria-label={`Actions for ${expense.purpose}`} title="Expense actions"><MoreHorizontal size={18}/></summary><div className="expense-row-actions">
                                        {!expense.voidedAt && expense.source !== "SHARED" && <button type="button" className="button button-outline" title="Add again" aria-label={`Add again: ${expense.purpose}`} disabled={disabled || Boolean(draft)} onClick={() => repeatExpense(expense)}><CopyPlus size={18} aria-hidden="true"/><span className="expense-action-label">Add again</span></button>}
                                        {!expense.voidedAt && expense.source !== "SHARED" && (
                                            <>
                                                <button
                                                    type="button"
                                                    className="button button-blue"
                                                    title="Edit"
                                                    disabled={disabled}
                                                    onClick={() => {
                                                        setAddingCategory(false);
                                                        setDraft({ ...expense });
                                                        setEditing(true);
                                                        setExpenseType("personal");
                                                        setError("");
                                                        setNotice("");

                                                        window.scrollTo({
                                                            top: 0,
                                                            behavior: "auto",
                                                        });
                                                    }}
                                                >
                                                    <Pencil size={18} aria-hidden="true" /><span className="expense-action-label">Edit</span>
                                                </button>

                                                <button
                                                    type="button"
                                                    className="button button-danger"
                                                    title="Void"
                                                    disabled={disabled || Boolean(draft)}
                                                    onClick={() =>
                                                        setVoidTarget(expense)
                                                    }
                                                >
                                                    <CircleSlash size={18} aria-hidden="true" /><span className="expense-action-label">Void</span>
                                                </button>
                                            </>
                                        )}

                                        {expense.source === "SHARED" ? (
                                            <button type="button" className="button button-outline" title="View in Groups" disabled={disabled || Boolean(draft)} onClick={() => openScreen("groups", expense.groupId ? { group: expense.groupId } : {})}><Users size={18} aria-hidden="true" /><span className="expense-action-label">View in Groups</span></button>
                                        ) : (
                                            <button type="button" className="button button-outline" title="History" disabled={disabled} onClick={() => void openHistory(expense)}><History size={18} aria-hidden="true" /><span className="expense-action-label">History</span></button>
                                        )}
                                    </div></details>
                                </div>
                            </article>
                            </Fragment>
                        ))}
                        {!showLogs && loaded.summary.expenses.length > 0 && <div className="expense-log-footer"><p className="profile-member">Showing {displayedExpenses.length} recent {displayedExpenses.length === 1 ? "entry" : "entries"}</p><button type="button" className="button button-purple" disabled={disabled || Boolean(draft)} onClick={() => openScreen("logs", { logMonth: month })}>View all transactions <ChevronRight size={18} aria-hidden="true" /></button></div>}
                    </section>
                );

    return (
        <main className={`signed-in-page home-page${showLogs ? " monthly-logs-page" : ""}`}>
            
            <header className="app-header">
                {!showLogs && <WorkspaceRail disabled={disabled || Boolean(draft)}/>}
                <a className="brand" href="/">
                    <BrandMark />
                    <span>Paylet.</span>
                </a>

                <span className="workspace-top-title">{showLogs ? "Monthly logs" : "Overview"}</span>
                {showLogs ? <PageNavigation onBack={() => setShowLogs(false)} disabled={disabled || Boolean(draft)}/> : <div className="dashboard-navigation"><NotificationCenter onPendingPayments={setPendingPayments} invites={groupInvites} disabled={disabled || Boolean(draft)} onOpen={(screen, groupId) => openScreen(screen, groupId ? { group: groupId } : {})}/>
                <MobileActions menu={<div className="header-actions">{dashboardLinks}</div>}><div className="header-actions">
                    <ThemeToggle />
                    <button type="button" className="workspace-account" aria-label="My profile" onClick={() => setShowProfile(true)} disabled={disabled || Boolean(draft)}>{user.displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</button>
                    {dashboardLinks}
                </div></MobileActions></div>}
            </header>

            <section className={showLogs ? "dashboard-page" : "dashboard-page overview-layout"}>
                <section className="workspace-overview">
                <div className="dashboard-heading">
                    <div>
                        {showLogs ? <h1>Transactions</h1> : <><h1>Overview</h1></>}

                        {showLogs && <p className="form-description">{monthLabel} · All your expenses, organized by date.</p>}
                    </div>

                    <button
                        type="button"
                        className="button button-primary dashboard-add-expense"
                        disabled={
                            disabled ||
                            !ready
                        }
                        onClick={beginAdd}
                    >
                        <Plus size={20} /> Add expense
                    </button>
                </div>

                <label className="workspace-month-label" htmlFor="expense-month">Month</label>
                {!showLogs ? <div className="month-toolbar overview-month">
                    <label htmlFor="expense-month" className="month-picker">
                        {new Intl.DateTimeFormat("en-GB", {month:"short", year:"numeric", timeZone:"UTC"}).format(new Date(month+"-01T00:00:00Z"))}
                        <ChevronDown size={15}/>
                        <input id="expense-month" aria-label="Month" type="month" min="1900-01" max="2199-12" value={month} disabled={disabled}
                            onClick={event => { try { event.currentTarget.showPicker(); } catch { /* Native keyboard editing remains available. */ } }}
                            onChange={event => { if (event.target.validity.valid && event.target.value) changeMonth(event.target.value); }}/>
                    </label>
                </div> : <div className="month-toolbar">
                    <button type="button" className="button button-outline icon-button" title="Previous month" aria-label="Previous month" disabled={disabled || month === "1900-01"} onClick={() => shiftMonth(-1)}><ChevronLeft size={20} /></button>
                    <div className="ledger-month-field">
                        <span aria-hidden="true" className="ledger-month-short">{new Intl.DateTimeFormat("en-IN", {month: "short", year: "numeric", timeZone: "UTC"}).format(new Date(month + "-01T00:00:00Z"))}</span>
                        <input
                            id="expense-month"
                            type="month"
                            min="1900-01"
                            max="2199-12"
                            value={month}
                            disabled={disabled}
                            onChange={(event) => {
                                if (event.target.value) {
                                    changeMonth(event.target.value);
                                }
                            }}
                        />
                    </div>
                    <button type="button" className="button button-outline icon-button" title="Next month" aria-label="Next month" disabled={disabled || month === "2199-12"} onClick={() => shiftMonth(1)}><ChevronRight size={20} /></button>

                    <button
                        type="button"
                        className="button button-outline refresh-button"
                        aria-label="Refresh expenses"
                        title={refreshing ? "Refreshing expenses" : "Refresh expenses"}
                        aria-busy={refreshing}
                        disabled={disabled || refreshing || !ready && !error}
                        onClick={() => {
                            setError("");
                            setRefreshing(true);
                            setRefresh((value) => value + 1);
                        }}
                    >
                        <RefreshCw size={18} className={refreshing ? "refresh-spinner" : ""}/> <span className="refresh-label">{refreshing ? "Refreshing…" : "Refresh"}</span>
                    </button>
                </div>}

                {(error || logoutError) && !draft && !voidTarget && (
                    <p className="error-message" role="alert">
                        {error || logoutError} {!showLogs && error && <button className="button button-outline" onClick={() => setRefresh(value => value + 1)}>Retry</button>}
                    </p>
                )}

                {notice && (
                    <p className="google-success" role="status">
                        <CheckCircle2 size={18} /> {notice}
                    </p>
                )}
                {!ready && !error && (
                    <div className="ledger-loading" role="status">Loading expenses…<span aria-hidden="true"/></div>
                )}

                {!showLogs && ready && loaded && (
                    <div className="summary-grid">
                        <article className="summary-card month-expense-card" aria-label={`Expenses in ${month}`}>
                            <p>Total expenses</p>
                            {(loaded.summary.totals.length ? loaded.summary.totals : [zeroExpenseTotal(user.defaultCurrency)]).map((total, index) => <strong className="expense-total" key={`${total.currency}:${index}`}>{currencyLabel(total.currency)} {total.amount}</strong>)}
                            <small>{monthLabel}</small>
                        </article>
                        <div className="loan-metrics" ref={setMetricsHost}/>
                    </div>
                )}

                </section>
                {showLogs ? transactions : <OverviewTools onAdd={beginAdd} ready={ready} onInvite={() => setShowInvite(true)} disabled={disabled} onStart={(task, text) => {
                        setAction(task);
                        setQuickText(text);
                        openScreen(task === "person" ? "people" : task === "group" ? "groups" : "ai");
                    }}
                        transactions={transactions}
                        spending={ready && loaded && <DailySpending key={month} expenses={loaded.summary.expenses} month={month} day={expenseDate} currency={user.defaultCurrency}/>}
                        lending={<LoanSummary pendingPayments={pendingPayments} metricsHost={metricsHost} defaultCurrency={user.defaultCurrency} refreshKey={refresh} onOpenPeople={() => setShowPeople(true)} />}
                    />}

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
            </section>
            {!showLogs && <button type="button" className="dashboard-fab" title="Add expense" aria-label="Add expense" disabled={disabled || !ready} onClick={beginAdd}><Plus size={28} strokeWidth={2.5} aria-hidden="true" /><span aria-hidden="true">Add expense</span></button>}
        </main>
    );
}

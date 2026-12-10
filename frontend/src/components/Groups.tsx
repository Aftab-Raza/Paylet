import PageNavigation from "./PageNavigation";
import { useSuccessToast } from "../lib/successToast";
import BrandMark from "./BrandMark";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import type { useGroupInvitations } from "../hooks/useGroupInvitations";
import "./groups.css";
import "./groups-refresh.css";
import GroupSettlements from "./GroupSettlements";
import GroupBills from "./GroupBills";
import type { GroupBalance } from "./GroupBills";
import { currencyLabel } from "../lib/currencyLabel";
import SettlementNotifications from "./SettlementNotifications";
import { ChevronLeft, ChevronRight, LayoutGrid, List, ChevronDown, Users, UserPlus, Mail, Plus, RefreshCw, Send } from "lucide-react";
import Modal from "./Modal";
import SectionPicker from "./SectionPicker";
import { useHistoryParam } from "../lib/navigation";

type Person = { id: string; username: string; displayName: string; avatarUrl?: string | null };
type Group = { balances?: { currency: string; net: string }[]; id: string; name: string; ownerId: string; members: { id: string; userId: string | null; contactId: string | null; offline: boolean; user: Person }[] };
type Listing = { viewerId: string; groups: Group[] };
type Sent = { id: string; status: string; recipient: Person };
const message = (error: unknown) => error instanceof Error ? error.message : "Request failed. Please try again.";
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

function MemberAvatar({ person }: { person: Person }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return <span className="pg-avatar" aria-hidden="true">{person.avatarUrl && person.avatarUrl !== failedUrl ? <img src={person.avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedUrl(person.avatarUrl ?? null)}/> : initials(person.displayName)}</span>;
}

function GroupDetails({ timezone, group, owner, viewerId, onChange, onBack }: {
  timezone: string; group: Group; owner: boolean; viewerId: string; onChange: () => void; onBack: () => void;
}) {
  const notify = useSuccessToast();
  const [requestedSection, setSection] = useHistoryParam("groupSection");
  const sections = ["Overview", "Expenses", "Repayments", "Members", ...(owner ? ["Settings"] : [])];
  const [ledgerVersion, refreshLedger] = useState(0);
  const section = sections.includes(requestedSection ?? "") ? requestedSection! : "Overview";
  const visible = (name: string) => section === "Overview" || section === name;
  const [memberMode, setMemberMode] = useState<"username" | "people">("username");
  const [peopleSearch, setPeopleSearch] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [balances, setBalances] = useState<GroupBalance[] | null>(null);
  const [name, setName] = useState(group.name);
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState<Sent[]>([]);
  const [sentError, setSentError] = useState("");
  const [sentLoading, setSentLoading] = useState(owner);
  const manualInvitations = useRef(false);
  const [revision, setRevision] = useState(0);
  const [contacts, setContacts] = useState<{ id: string; name: string; linkedUser: Person | null; isArchived: boolean }[]>([]);
  const [offlineContactId, setOfflineContactId] = useState("");
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    api<{ invitations: Sent[] }>(`/groups/${group.id}/invitations`, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) { setSent(result.invitations); setSentLoading(false); setSentError(""); if (manualInvitations.current) { manualInvitations.current = false; notify("Invitations refreshed.", { position: "top-left" }); } } })
      .catch((err: unknown) => { if (!controller.signal.aborted) { setSentError(message(err)); setSentLoading(false); if (manualInvitations.current) { manualInvitations.current = false; notify(message(err), { position: "top-left", tone: "error" }); } } });
    return () => controller.abort();
  }, [group.id, owner, revision, notify]);
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    api<{ contacts: typeof contacts }>("/contacts", { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setContacts(result.contacts); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(message(err)); });
    return () => controller.abort();
  }, [owner]);

  async function addOffline(event: FormEvent) {
    event.preventDefault();
    if (!offlineContactId || busy) return;
    setBusy(true); setError("");
    try {
      await api(`/groups/${group.id}/offline-members`, { method: "POST", body: JSON.stringify({ contactId: offlineContactId }) });
      setOfflineContactId(""); notify("Member added.", { position: "top-left" }); onChange();
    } catch (err) { notify(message(err), { position: "top-left", tone: "error" }); } finally { setBusy(false); }
  }

  async function save(event: FormEvent, kind: "rename" | "invite") {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      await api(`/groups/${group.id}${kind === "invite" ? "/invitations" : ""}`, {
        method: kind === "invite" ? "POST" : "PATCH",
        body: JSON.stringify(kind === "invite" ? { username: username.trim() } : { name: name.trim() }),
      });
      if (kind === "invite") {
        setUsername(""); setSentLoading(true); setRevision((n) => n + 1); notify("Invitation sent.", { position: "top-left" });
      } else { notify("Group name saved.", { position: "top-left" }); onChange(); }
    } catch (err) { notify(message(err), { position: "top-left", tone: "error" }); } finally { setBusy(false); }
  }
  async function resend(recipientUsername: string) {
    if (busy) return;
    setBusy(true);
    try {
      await api(`/groups/${group.id}/invitations`, { method: "POST", body: JSON.stringify({ username: recipientUsername }) });
      setSentLoading(true); setRevision((n) => n + 1); notify("Invitation resent.", { position: "top-left" });
    } catch (err) { notify(message(err), { position: "top-left", tone: "error" }); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await api(`/groups/${group.id}`, { method: "DELETE" });
      notify("Group deleted.", { position: "top-left" }); onBack(); onChange();
    } catch (err) { notify(message(err), { position: "top-left", tone: "error" }); } finally { setBusy(false); }
  }
  const viewerBalances = balances?.filter(balance => balance.user.id === viewerId || balance.memberId === group.members.find(member => member.userId === viewerId)?.id);
  return <>
    <button className="button button-outline" disabled={busy} onClick={onBack}><ChevronLeft size={16} aria-hidden="true"/>All groups</button>
    <section className="pg-panel pg-hero">
      <span className="pg-avatar pg-avatar-large" aria-hidden="true">{initials(group.name)}</span>
      <div><h1>{group.name}</h1><p>{group.members.length} members · {owner ? "Created by you" : "You are a member"}</p></div>
    </section>
    {error && <p className="pg-error" role="alert">{error}</p>}
    {viewerBalances?.map(balance => balance.groupTotal && <div className="group-summary" key={balance.currency}>
      <div>Group expenses<strong>{currencyLabel(balance.currency)} {balance.groupTotal}</strong></div>
      <div>Your share<strong>{currencyLabel(balance.currency)} {balance.share}</strong></div>
    </div>)}
    <section className="pg-your-balance" aria-label="Your group balance"><div><h2>Your balance</h2><p className="pg-muted">After confirmed repayments</p></div><div className="pg-your-balance-values">
      {balances === null ? <p className="pg-muted">Your balance appears when group bills load.</p> : viewerBalances?.length === 0 ? <p className="pg-muted">No recorded balance for you in this group.</p> : viewerBalances?.map(balance => <div className={`pg-your-balance-value ${balance.net.startsWith("-") ? "pg-balance-owe" : "pg-balance-receive"}`} key={balance.currency}><span>{/^0(?:\.0+)?$/.test(balance.net) ? "Settled" : balance.net.startsWith("-") ? "You owe" : "To receive"}</span><strong>{currencyLabel(balance.currency)} {balance.net.replace(/^-/, "")}</strong></div>)}
    </div></section>
    <SectionPicker label="Group sections" choices={sections} current={section} select={setSection} disabled={busy}/>
    <div hidden={!visible("Members")}><section className="pg-panel pg-member-panel">
      <div className="pg-members-heading"><h2>Members</h2><button className="pg-member-toggle" aria-label="People in this group" aria-expanded={membersOpen} aria-controls="pg-member-list" onClick={() => setMembersOpen(!membersOpen)}><span>{membersOpen ? "Hide members" : `View all (${group.members.length})`}</span><ChevronDown size={18} className={membersOpen ? "pg-chevron-open" : ""}/></button></div>
      <div className="pg-member-preview" role="list" aria-label="Member preview" hidden={membersOpen}>{group.members.slice(0,5).map(member => <div role="listitem" key={member.id} title={member.user.displayName}><MemberAvatar person={member.user}/><span>{member.user.displayName}{member.userId === viewerId ? " (You)" : ""}</span><small>{member.userId === group.ownerId ? "Owner" : (member.offline || !member.userId) ? "Not on Paylet" : "Member"}</small></div>)}{group.members.length > 5 && <span className="pg-member-more">+{group.members.length - 5} more</span>}</div>
      <div id="pg-member-list" role="region" aria-label="All group members" tabIndex={membersOpen ? 0 : -1} hidden={!membersOpen}>
        {group.members.map((member) => <div className="pg-row" key={member.id}>
          <MemberAvatar person={member.user}/>
          <div className="pg-grow"><strong>{member.user.displayName}{member.userId === viewerId ? " (You)" : ""}</strong><p>{(member.offline || !member.userId) ? "Not on Paylet yet" : `@${member.user.username}`}</p></div>
          <span className="pg-tag">{member.userId === group.ownerId ? "Owner" : (member.offline || !member.userId) ? "Offline" : "Member"}</span>
        </div>)}
        <p className="pg-muted">Your personal expenses and private lending records stay private.</p>
      </div>
    </section>
    </div><div hidden={!visible("Expenses")}><GroupBills key={group.id} refreshKey={ledgerVersion} groupId={group.id} members={group.members} viewerId={viewerId} ownerId={group.ownerId} onBalances={setBalances}/></div>
    {section === "Repayments" && <GroupSettlements groupId={group.id} viewerId={viewerId} timezone={timezone} refreshKey={ledgerVersion} onChanged={() => refreshLedger(version => version + 1)} />}
    {owner && visible("Members") && <details className="pg-panel pg-stack pg-add-member"><summary><h2><UserPlus size={18} aria-hidden="true"/>Add member</h2><span>{sent.filter(item => item.status === "PENDING").length > 0 ? `${sent.filter(item => item.status === "PENDING").length} pending` : "Invite or add someone"}</span><ChevronDown size={18} aria-hidden="true"/></summary><div className="pg-management-body">
      <div className="pg-between"><div className="pg-member-tabs" role="group" aria-label="Add member method"><button className="button button-outline" aria-pressed={memberMode === "username"} onClick={() => setMemberMode("username")}>Via username</button><button className="button button-outline" aria-pressed={memberMode === "people"} onClick={() => setMemberMode("people")}>From private People</button></div></div>
      {memberMode === "people" && <>
        <label className="pg-stack">Search private People<input type="search" placeholder="Search by name" value={peopleSearch} onChange={(event) => { setPeopleSearch(event.target.value); setOfflineContactId(""); }}/></label>
        <form className="pg-stack" onSubmit={(event) => void addOffline(event)}>
          <label htmlFor="pg-offline-contact">Person</label>
          <select id="pg-offline-contact" value={offlineContactId} onChange={(event) => setOfflineContactId(event.target.value)} disabled={busy} required>
            <option value="">Choose a person</option>
            {contacts.filter((contact) => contact.name.toLocaleLowerCase().includes(peopleSearch.trim().toLocaleLowerCase()) && !contact.isArchived && !contact.linkedUser && !group.members.some((member) => member.contactId === contact.id)).map((contact) => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
          </select>
          <button className="button button-green" disabled={busy || !offlineContactId}><Plus size={18} /> Add to group</button>
        </form>
      </>}
      {memberMode === "username" && <>
        <form className="pg-stack" onSubmit={(event) => void save(event, "invite")}>
          <label htmlFor="pg-username">Exact Paylet username</label>
          <input id="pg-username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Your friend’s username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={30} required disabled={busy}/>
          <button className="button button-green" disabled={busy || !username.trim()}><Send size={18} /> Send invitation</button>
        </form>
      </>}
        <div className="pg-between"><h3>Invitation status</h3><button className="button button-outline" disabled={busy || sentLoading} aria-label="Refresh invitations" aria-busy={sentLoading} onClick={() => { manualInvitations.current = true; setSentLoading(true); setRevision((n) => n + 1); }}><RefreshCw size={16} className={sentLoading ? "spin" : ""} aria-hidden="true"/>{sentLoading ? "Refreshing…" : "Refresh invitations"}</button></div>
        <div className="pg-invitation-scroll" role="region" aria-label="Sent invitations" tabIndex={0}>
        {sentError ? <p className="pg-error" role="alert">{sentError}</p> : sentLoading ? <p role="status">Loading invitations…</p> : sent.length === 0 ? <p className="pg-muted">No invitations sent yet.</p> : sent.map((item) => <div className="pg-row" key={item.id}><div className="pg-grow"><strong>{item.recipient.displayName}</strong><p>@{item.recipient.username}</p></div><span className={`pg-tag pg-${item.status.toLowerCase()}`}>{item.status.toLowerCase()}</span>{item.status !== "ACCEPTED" && !group.members.some((member) => member.userId === item.recipient.id) && <button className="button button-outline" disabled={busy} onClick={() => void resend(item.recipient.username)}>Resend</button>}</div>)}
        </div>
      </div></details>}
    {owner && visible("Settings") && <section className="pg-panel pg-stack pg-settings-card"><button className="pg-member-toggle" aria-expanded={settingsOpen} aria-controls="pg-settings-content" onClick={() => setSettingsOpen(!settingsOpen)}><span>Group settings</span><ChevronDown size={20} className={settingsOpen ? "pg-chevron-open" : ""}/></button>
      <div id="pg-settings-content" className="pg-stack" hidden={!settingsOpen}>
      <form className="pg-inline" onSubmit={(event) => void save(event, "rename")}>
        <div className="pg-grow"><label htmlFor="pg-name">Group name</label><input id="pg-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required disabled={busy}/></div>
        <button className="button button-green" disabled={busy || !name.trim()}>Save name</button>
      </form>
      <div className="pg-danger-zone"><button className="button pg-danger" disabled={busy} onClick={() => setConfirming(true)}>Delete group</button></div>
      </div>
    </section>}
    {confirming && <Modal title="Delete group?" busy={busy} onClose={() => setConfirming(false)}><p>Are you sure you want to delete “{group.name}”? History is retained. Resolve active bills and repayments first.</p><div className="pg-actions"><button className="button button-outline" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button><button className="button pg-danger" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Yes, delete group"}</button></div></Modal>}
  </>;
}

export default function Groups({ onBack, invites, startAdding, timezone }: { startAdding?: boolean; timezone: string; invites: ReturnType<typeof useGroupInvitations>; onBack: () => void; initialGroupId?: string | null }) {
  const notify = useSuccessToast();
  const manualRefresh = useRef(false);
  const [refreshing, setRefreshing] = useState(true);
  const [data, setData] = useState<Listing | null>(null);
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useHistoryParam("group");
  const [draft, setDraft] = useState<{ id: string; name: string } | null>(() => startAdding ? { id: crypto.randomUUID(), name: "" } : null);
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<Listing>("/groups", { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) { setData(result); setLoading(false); setLoadError(""); setRefreshing(false); if (manualRefresh.current) { manualRefresh.current = false; notify("Groups refreshed.", { position: "top-left" }); } } })
      .catch((err: unknown) => { if (!controller.signal.aborted) { setLoadError(message(err)); setLoading(false); setRefreshing(false); if (manualRefresh.current) { manualRefresh.current = false; notify(message(err), { position: "top-left", tone: "error" }); } } });
    return () => controller.abort();
  }, [revision, notify]);
  // Refresh group membership/deletions without interrupting forms with periodic remounts.
  useEffect(() => {
    function focused() { if (!document.hidden) { setRefreshing(true); setRevision((n) => n + 1); } }
    window.addEventListener("focus", focused);
    return () => window.removeEventListener("focus", focused);
  }, []);
  function reload() { setRefreshing(true); setRevision((n) => n + 1); invites.refresh(); }
  async function create(event: FormEvent) {
    event.preventDefault(); if (!draft || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ group: Group }>("/groups", { method: "POST", body: JSON.stringify({ ...draft, name: draft.name.trim() }) });
      setDraft(null); setSelectedId(result.group.id); setNotice("Group created. Invite your friends."); reload();
    } catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  async function respond(id: string, action: "ACCEPT" | "DECLINE") {
    if (busy) return; setBusy(true); setError(""); setNotice("");
    try {
      await api(`/groups/invitations/${id}/respond`, { method: "POST", body: JSON.stringify({ action }) });
      setNotice(action === "ACCEPT" ? "You joined the group." : "Invitation declined."); reload();
    } catch (err) { setError(message(err)); invites.refresh(); } finally { setBusy(false); }
  }
  const selected = data?.groups.find((group) => group.id === selectedId);
  const visible = data?.groups.filter((group) => group.name.toLowerCase().includes(search.toLowerCase())) ?? [];
  return <main className="signed-in-page pg-page groups-refresh">
    <header className="pg-between"><div className="brand"><BrandMark /><span>Paylet.</span></div><PageNavigation onBack={onBack} disabled={busy} beforeNavigate={() => !draft || window.confirm("Discard this unsaved group?")}/></header>
    <div className="page-tools"><button className="button button-outline" disabled={busy || refreshing} aria-label="Refresh groups" aria-busy={refreshing} onClick={() => { manualRefresh.current = true; setRefreshing(true); reload(); }}><RefreshCw size={18} className={refreshing ? "spin" : ""} aria-hidden="true"/> <span className="pg-refresh-label">{refreshing ? "Refreshing…" : "Refresh"}</span></button></div>
    <SettlementNotifications disabled={busy || !!draft} onOpen={(groupId) => { setSelectedId(groupId); reload(); }}/>
    {error && !draft && <p className="pg-error" role="alert">{error}</p>}{notice && <p className="pg-success" role="status">{notice}</p>}
    {loadError && <div className="pg-error" role="alert">{loadError} <button className="button button-outline" onClick={reload}>Retry</button></div>}
    {loading ? <p role="status">Loading groups…</p> : selected && data ? <GroupDetails timezone={timezone} key={selected.id} group={selected} viewerId={data.viewerId} owner={selected.ownerId === data.viewerId} onChange={reload} onBack={() => setSelectedId(null)}/> : <>
      <section className="pg-hero"><div><h1>Your groups</h1><p className="pg-muted">Split expenses and track what everyone owes.</p></div></section>
      <div className="pg-stats"><div><strong>{data?.groups.length ?? "—"}</strong><span>Your groups</span></div><div><strong>{invites.loading ? "—" : invites.invitations.length}</strong><span>Pending invitations</span></div><div><strong>{data?.groups.filter((group) => group.ownerId === data.viewerId).length ?? "—"}</strong><span>Created by you</span></div></div>
      <div className="pg-workspace pg-gallery-workspace">
        <section className="pg-panel pg-directory" aria-label="Your group list">
          <div className="pg-gallery-toolbar"><label className="pg-stack pg-grow" htmlFor="pg-search">Find a group<input id="pg-search" type="search" placeholder="Search your groups" value={search} onChange={(event) => setSearch(event.target.value)}/></label><button type="button" className="button pg-primary pg-create-action" aria-label="Create group" disabled={busy || !!draft} onClick={() => setDraft({ id: crypto.randomUUID(), name: "" })}><Plus size={18} aria-hidden="true"/>Create group</button><div className="pg-layout-toggle" role="group" aria-label="Group layout"><button className="button button-outline" aria-label="Grid view" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}><LayoutGrid size={19}/></button><button className="button button-outline" aria-label="List view" aria-pressed={layout === "list"} onClick={() => setLayout("list")}><List size={19}/></button></div></div>
          <div className={`pg-group-gallery pg-gallery-${layout}`}>

            {visible.map((group) => <article className="pg-gallery-item" key={group.id}>
              <button className="pg-group-tile" aria-label={`Open group ${group.name}`} disabled={busy || !!draft} onClick={() => { setSelectedId(group.id); setNotice(""); setError(""); }}>
                <span className="pg-avatar pg-avatar-large" aria-hidden="true">{initials(group.name)}</span>
                <span className="pg-tile-copy"><strong>{group.name}</strong><small className="group-member-count"><span className="group-face-stack" aria-hidden="true">{group.members.slice(0, 3).map(member => member.user && <MemberAvatar key={member.id} person={member.user}/>)}</span>{group.members.length} {group.members.length === 1 ? "member" : "members"}</small>
                  {group.balances?.map(({currency, net}) => <span className="group-net" key={currency}>
                    {Number(net) === 0 ? "Settled" : net.startsWith("-") ? "You owe" : "To receive"} · {currencyLabel(currency)} {net.replace(/^-/, "")}
                  </span>)}
                </span>
                <span className={`pg-tag pg-gallery-role ${group.ownerId === data?.viewerId ? "pg-owner" : ""}`}>{group.ownerId === data?.viewerId ? "Owner" : "Member"}</span><span className="pg-tile-open" aria-hidden="true"><ChevronRight size={18}/></span>
              </button>
            </article>)}
          </div>
          {!loadError && data && visible.length === 0 && <div className="pg-empty"><Users size={32}/><h2>{search ? "No matching groups" : "No groups yet"}</h2><p className="pg-muted">{search ? "Try a different group name." : "Create a group to split expenses."}</p></div>}
        </section>
        <aside className="pg-stack pg-overview-side" aria-label="Group overview and invitations">


      <section className="pg-panel pg-inbox" aria-label="Group invitations"><div className="pg-between"><h2><Mail size={20}/> Invitations <span className="pg-badge">{invites.invitations.length}</span></h2></div>
        {invites.error && <p className="pg-error" role="alert">{invites.error} <button className="button button-outline" onClick={invites.refresh}>Retry</button></p>}
        {invites.loading ? <p>Checking invitations…</p> : !invites.error && invites.invitations.length === 0 ? <p className="pg-muted">You’re all caught up. New invitations will appear here.</p> : null}
        <div className="pg-incoming-scroll">
        {invites.invitations.map((item) => <div className="pg-row pg-invite" key={item.id}><span className="pg-avatar" aria-hidden="true">{initials(item.group.name)}</span><div className="pg-grow"><strong>{item.group.name}</strong><p>{item.group.owner.displayName} (@{item.group.owner.username}) invited you</p></div><div className="pg-actions"><button className="button button-green" disabled={busy} onClick={() => void respond(item.id, "ACCEPT")}>Accept</button><button className="button button-danger" disabled={busy} onClick={() => void respond(item.id, "DECLINE")}>Decline</button></div></div>)}
        </div>
      </section>
        </aside>
      </div>
      {draft && <Modal title="Create a group" busy={busy} onClose={() => { setDraft(null); setError(""); }}>
        {error && <p className="pg-error" role="alert">{error}</p>}
        <form onSubmit={create}><label htmlFor="pg-create">Group name</label><input id="pg-create" data-autofocus placeholder="Weekend plans, Roommates, Dinner…" maxLength={80} required disabled={busy} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })}/><div className="profile-actions"><button className="button button-green" disabled={busy || !draft.name.trim()}><Plus size={18} />{busy ? "Creating…" : "Create group"}</button><button type="button" className="button button-outline" disabled={busy} onClick={() => { setDraft(null); setError(""); }}>Cancel</button></div></form>
      </Modal>}
    </>}
  </main>;
}

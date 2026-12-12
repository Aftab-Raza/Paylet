import { useSaveFeedback } from "../hooks/useSaveFeedback";
import { useContext } from "react";
import { Workspace } from "../lib/workspace";
import PageNavigation from "./PageNavigation";
import SharedPayments from "./SharedPayments";
import AlphabetAvatar from "./AlphabetAvatar";
import { useSuccessToast } from "../lib/successToast";
import { useEffect, useState } from "react";
import { currencyLabel } from "../lib/currencyLabel";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import LoanBook from "./LoanBook";
import { useHistoryParam } from "../lib/navigation";
import { Archive, RotateCcw, Pencil, Info, Plus, RefreshCw, UserPlus } from "lucide-react";
import Modal from "./Modal";
import InvitePaylet from "./InvitePaylet";

type PersonTotal = { currency: string; minorUnit: number; totalLent: string; totalBorrowed: string; owedToYou: string; youOwe: string };

type Contact = {
  id: string;
  name: string;
  nickname: string | null;
  notes: string | null;
  isArchived: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  linkedUser: { id: string; displayName: string; username: string } | null;
  linkRequest: { status: string; recipient: { username: string } } | null;
};
type LinkRequest = { id: string; name: string; owner: { displayName: string; username: string }; groups: string[] };


type Draft = {
  id: string;
  name: string;
  nickname: string;
  notes: string;
  version: number;
};

type Props = {
  startAdding?: boolean;
  onBack: () => void;
};

export default function People({ onBack, startAdding }: Props) {
  const notifySuccess = useSuccessToast();
  const [detailsContact, setDetailsContact] = useState<Contact | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Contact | null>(null);
  const [archiveError, setArchiveError] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [selectedContactId, setSelectedContactId] = useHistoryParam("person");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [money, setMoney] = useState<Record<string, PersonTotal[]> | null>(null);
  const [moneyError, setMoneyError] = useState(false);
  const [linkRequests, setLinkRequests] = useState<LinkRequest[]>([]);
  const [linkingContactId, setLinkingContactId] = useState<string | null>(null);
  const [linkUsername, setLinkUsername] = useState("");
  const [loading, setLoading] = useState(true);
  const {revision} = useContext(Workspace);
  const [refresh, setRefresh] = useState(0);

  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const [draft, setDraft] = useState<Draft | null>(() => startAdding ? { id: crypto.randomUUID(), name: "", nickname: "", notes: "", version: 1 } : null);
  const [editing, setEditing] = useState(false);

  const {acknowledge, submitButton} = useSaveFeedback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    Promise.allSettled([
      api<{ contacts: Contact[] }>("/contacts", { signal: controller.signal }),
      api<{ requests: LinkRequest[] }>("/contacts/link-requests", { signal: controller.signal }),
      api<{ summaries: { contactId: string; totals: PersonTotal[] }[] }>("/loans/people-summary", { signal: controller.signal }),
    ])
      .then(([contactsResult, linksResult, moneyResult]) => {
        if (controller.signal.aborted) return;

        if (contactsResult.status === "fulfilled") {
          setContacts(contactsResult.value.contacts);
          setError("");
        } else {
          setError(contactsResult.reason instanceof Error
            ? contactsResult.reason.message
            : "Unable to load contacts.");
        }
        setLinkRequests(linksResult.status === "fulfilled" ? linksResult.value.requests : []);
        if (moneyResult.status === "fulfilled") {
          setMoney(Object.fromEntries(moneyResult.value.summaries.map((item) => [item.contactId, item.totals]))); setMoneyError(false);
        } else { setMoney(null); setMoneyError(true); }
        setLoading(false);
      });

    return () => controller.abort();
  }, [refresh, revision]);

  async function requestLink(contactId: string) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/contacts/${contactId}/link-request`, { method: "POST", body: JSON.stringify({ username: linkUsername.trim() }) });
      setLinkingContactId(null); setLinkUsername(""); setNotice("Connection request sent. They must accept before the account is linked."); reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to send request."); } finally { setBusy(false); }
  }

  async function respondToLink(id: string, action: "ACCEPT" | "DECLINE") {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/contacts/link-requests/${id}/respond`, { method: "POST", body: JSON.stringify({ action }) });
      setNotice(action === "ACCEPT" ? "Connection accepted. You can see joined groups in Groups." : "Connection declined."); reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to respond."); } finally { setBusy(false); }
  }

  function reload() {
    setLoading(true);
    setError("");
    setRefresh((value) => value + 1);
  }

  function addContact() {
    setDraft({
      id: crypto.randomUUID(),
      name: "",
      nickname: "",
      notes: "",
      version: 1,
    });

    setEditing(false);
    setError("");
    setNotice("");
  }

  function editContact(contact: Contact) {
    setDraft({
      id: contact.id,
      name: contact.name,
      nickname: contact.nickname ?? "",
      notes: contact.notes ?? "",
      version: contact.version,
    });

    setEditing(true);
    setError("");
    setNotice("");


  }

  function updateDraft(
    field: "name" | "nickname" | "notes",
    value: string
  ) {
    setDraft((current) =>
      current ? { ...current, [field]: value } : current
    );
  }

  async function saveContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!draft || busy) return;

    setBusy(true);
    setError("");
    setNotice("");

    const body = {
      name: draft.name,
      nickname: draft.nickname,
      notes: draft.notes,
      ...(editing
        ? { version: draft.version }
        : { id: draft.id }),
    };

    try {
      await api(
        editing ? `/contacts/${draft.id}` : "/contacts",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify(body),
        }
      );

      await acknowledge();
      setDraft(null);
      notifySuccess(editing ? "Contact updated." : "Contact added.");
      reload();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save contact."
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleArchive() {
    if (!archiveTarget || busy) return;
    const contact = archiveTarget;

    setBusy(true);
    setArchiveError("");
    setError("");
    setNotice("");

    try {
      await api(`/contacts/${contact.id}/archive`, {
        method: "POST",
        body: JSON.stringify({
          version: contact.version,
          isArchived: !contact.isArchived,
        }),
      });

      setArchiveTarget(null);
      notifySuccess(
        contact.isArchived ? "Contact restored." : "Contact archived."
      );
      reload();
    } catch (err) {
      setArchiveError(
        err instanceof Error ? err.message : "Unable to update contact."
      );
    } finally {
      setBusy(false);
    }
  }

  const search = query.trim().toLowerCase();

  const matchingContacts = contacts.filter((contact) => {
    if (contact.isArchived !== showArchived) return false;

    return (
      contact.name.toLowerCase().includes(search) ||
      (contact.nickname ?? "").toLowerCase().includes(search)
    );
  });
  const visibleContacts = [...matchingContacts].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || b.id.localeCompare(a.id)).slice(0, 10);
   if (selectedContactId) {
    return (
      <LoanBook
        key={selectedContactId}
        contactId={selectedContactId}
        onBack={() => {
          setSelectedContactId(null);
          reload();
        }}
      />
    );
  }
  return (
    <main className="workarea signed-in-page people-page">
      <PageNavigation onBack={onBack} disabled={busy} beforeNavigate={() => !draft || window.confirm("Leave without saving this contact?")}/>

      <section className="dashboard-page">
        <div className="dashboard-heading">
          <div>

            <small>Workspace</small><h1>People</h1>
            <p className="form-description">
              Add someone without asking them to create an account.
            </p>
          </div>

          <div className="profile-actions">

          <button
            type="button"
            className="button button-primary"
            disabled={busy || loading}
            onClick={addContact}
          >
            <Plus size={18} /> Add person
          </button>
          </div>
        </div>

        {error && !draft && !linkingContactId && (
          <p className="error-message" role="alert">{error}</p>
        )}

        {notice && (
          <p className="google-success" role="status">{notice}</p>
        )}

        {draft && (
          <Modal title={editing ? "Edit contact" : "Add a person"} busy={busy} onClose={() => { setDraft(null); setError(""); }}>
            {error && <p className="error-message" role="alert">{error}</p>}

            <form onSubmit={saveContact}>
              <fieldset disabled={busy}>
                <label htmlFor="contact-name">Name</label>
                <input
                  id="contact-name"
                  data-autofocus
                  placeholder="Uncle or a person’s name"
                  value={draft.name}
                  maxLength={100}
                  onChange={(event) =>
                    updateDraft("name", event.target.value)
                  }
                  required
                />

                <label htmlFor="contact-nickname">
                  Nickname — optional
                </label>
                <input
                  id="contact-nickname"
                  placeholder="Chacha, Mama, Rahul…"
                  value={draft.nickname}
                  maxLength={100}
                  onChange={(event) =>
                    updateDraft("nickname", event.target.value)
                  }
                />

                <label htmlFor="contact-notes">
                  Private note — optional
                </label>
                <textarea
                  id="contact-notes"
                  placeholder="A note to help you identify this person"
                  value={draft.notes}
                  rows={3}
                  maxLength={500}
                  onChange={(event) =>
                    updateDraft("notes", event.target.value)
                  }
                />
                <small>
                  Only you can see this note. {draft.notes.length}/500
                </small>

                <div className="profile-actions">
                  {submitButton("Save contact", busy)}

                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => { setDraft(null); setError(""); }}
                  >
                    Cancel
                  </button>
                </div>
              </fieldset>
            </form>
          </Modal>
        )}
        {archiveTarget && (
          <Modal title={archiveTarget.isArchived ? "Restore contact?" : "Archive contact?"} busy={busy} onClose={() => { setArchiveTarget(null); setArchiveError(""); }}>
            <p>Do you want to {archiveTarget.isArchived ? "restore" : "archive"} {archiveTarget.name}?</p>
            {archiveError && <p className="error-message" role="alert">{archiveError}</p>}
            <div className="profile-actions">
              <button type="button" className={archiveTarget.isArchived ? "button button-green" : "button person-archive"} disabled={busy} onClick={() => void toggleArchive()}>{busy ? "Updating…" : "Yes"}</button>
              <button type="button" className="button button-outline" data-autofocus disabled={busy} onClick={() => { setArchiveTarget(null); setArchiveError(""); }}>No</button>
            </div>
          </Modal>
        )}
        {detailsContact && <Modal title="Contact details" onClose={() => setDetailsContact(null)}>
          <h3>{detailsContact.name}</h3>{detailsContact.nickname && <p>{detailsContact.nickname}</p>}{detailsContact.notes && <p>{detailsContact.notes}</p>}
          <p>{detailsContact.linkedUser ? `Connected to @${detailsContact.linkedUser.username}. Past money entries stay private until individually shared.` : "Private contact"}</p>
          {moneyError ? <p>Amounts unavailable. Please refresh People.</p> : money?.[detailsContact.id]?.map((total) => <p key={total.currency}>{currencyLabel(total.currency)} · Owed to you: {total.owedToYou} · You owe: {total.youOwe}</p>)}
        </Modal>}
        {showInvite && <InvitePaylet onClose={() => setShowInvite(false)} />}

        <div className="people-columns"><section className="people-directory">
        <div className="people-toolbar">
          <div className="people-search">
            <label htmlFor="people-search">Search people</label>
            <input
              id="people-search"
              type="search"
              placeholder="Search by name or nickname"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <label className="people-checkbox">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) =>
                setShowArchived(event.target.checked)
              }
            />
            Show archived
          </label>

          <button
            type="button"
            className="button button-outline"
            disabled={busy || Boolean(draft)}
            onClick={reload}
          >
            <RefreshCw size={18} /> Refresh
          </button>
        </div>

        {loading ? (
          <p role="status">Loading contacts…</p>
        ) : (
          <>
            <p className="profile-member">
              Showing {visibleContacts.length} of {matchingContacts.length} {showArchived ? "archived" : "active"} contacts · Latest first
            </p>

            {visibleContacts.length === 0 && (
              <section className="profile-panel">
                <h2>No contacts found</h2>
                <p>
                  {search
                    ? "Try another name or nickname."
                    : showArchived
                      ? "Archived contacts will appear here."
                      : "Add your first person to get started."}
                </p>
              </section>
            )}

            <div className="people-grid people-profile-grid">
              {visibleContacts.map((contact) => (
                <article className="profile-panel person-card" key={contact.id}>
                  <button type="button" className="person-card-open" aria-label={`Open money history for ${contact.name}`} disabled={busy || Boolean(draft)} onClick={() => setSelectedContactId(contact.id)} />
                  <div className="person-identity">
                  <AlphabetAvatar name={contact.name} />

                  <h2>{contact.name} {!contact.linkedUser && <span className="person-private-mark" title="Private contact" aria-label="Private contact">P</span>}</h2>
                  {contact.nickname && <p className="profile-handle">{contact.nickname}</p>}
                  <span className="contact-badge">{contact.isArchived ? "Archived" : contact.linkedUser ? `Connected · @${contact.linkedUser.username}` : contact.linkRequest?.status === "PENDING" ? `Pending · @${contact.linkRequest.recipient.username}` : "Private contact"}</span>
                  </div>
                  <div className="person-money" aria-label={`Money with ${contact.name}`}>
                    {moneyError ? <p className="profile-member">Amounts unavailable. <button type="button" className="person-money-retry" onClick={reload}>Retry</button></p> : !money ? <p className="profile-member">Loading amounts...</p> : !(money[contact.id]?.length) ? <p className="profile-member">No money records</p> : money[contact.id].map((total) => <div className="person-currency" key={`${total.currency}:${total.minorUnit}`}>
                      <span className="person-currency-label">{currencyLabel(total.currency)}</span>
                      <dl className="person-recorded"><div><dt>They owe you</dt><dd>{total.owedToYou}</dd></div><div><dt>You owe</dt><dd>{total.youOwe}</dd></div></dl>

                    </div>)}
                  </div>
                  <div className="person-actions">
                  {!contact.linkedUser && !contact.isArchived && <div className="connection-card">
                    {linkingContactId === contact.id ? <Modal title="Connect to Paylet" busy={busy} onClose={()=>setLinkingContactId(null)}>
                      {error && <p role="alert">{error}</p>}
                      <form onSubmit={(event) => { event.preventDefault(); void requestLink(contact.id); }}>
                      <label htmlFor={`link-${contact.id}`}>Their exact Paylet username</label>
                      <input id={`link-${contact.id}`} value={linkUsername} onChange={(event) => setLinkUsername(event.target.value)} maxLength={31} autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
                      <div className="profile-actions"><button className="button button-purple" disabled={busy || linkUsername.trim().length < 3}>Send connection request</button><button type="button" className="button button-outline" onClick={() => setLinkingContactId(null)}>Cancel</button></div>
                    </form></Modal> : <button type="button" className="button button-purple" disabled={busy} onClick={() => { setLinkingContactId(contact.id); setLinkUsername(""); }}>Connect to Paylet account</button>}
                  </div>}

                  <div className="profile-actions person-icon-actions">
                    <button type="button" className="button button-purple" aria-label={`Contact details for ${contact.name}`} title="Contact details" onClick={() => setDetailsContact(contact)}><Info size={17}/></button>
                    {!contact.isArchived && <button type="button" className="button button-blue" aria-label={`Edit ${contact.name}`} title="Edit" disabled={busy || Boolean(draft)} onClick={() => editContact(contact)}><Pencil size={17}/></button>}
                    <button type="button" className={contact.isArchived ? "button button-green" : "button person-archive"} aria-label={`${contact.isArchived ? "Restore" : "Archive"} ${contact.name}`} title={contact.isArchived ? "Restore" : "Archive"} disabled={busy || Boolean(draft)} onClick={() => { setArchiveTarget(contact); setArchiveError(""); }}>{contact.isArchived ? <RotateCcw size={17}/> : <Archive size={17}/>}</button>
                  </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        </section>
        <aside className="connections"><h2>Connections</h2>
          <button className="button button-purple" disabled={busy} onClick={() => setShowInvite(true)}><UserPlus size={18} /> Invite to Paylet</button>
        {linkRequests.length > 0 && <section className="profile-panel"><h2>Connection requests</h2>
          {linkRequests.map((request) => <div className="pg-row" key={request.id}>
            <div className="pg-grow"><strong>{request.owner.displayName} (@{request.owner.username}) wants to connect you with their record for {request.name}.</strong>
              <p>{request.groups.length ? `Accepting also joins: ${request.groups.join(", ")}. You will see their group bill history.` : "No groups will be joined."} Their private money records and notes remain hidden unless shared individually.</p></div>
            <div className="pg-actions"><button type="button" className="button button-green" disabled={busy} onClick={() => void respondToLink(request.id, "ACCEPT")}>Accept</button><button type="button" className="button button-outline" disabled={busy} onClick={() => void respondToLink(request.id, "DECLINE")}>Decline</button></div>
          </div>)}
        </section>}

          <SharedPayments onUpdated={reload} refreshKey={refresh+revision}/>
        </aside></div>
      </section>
    </main>
  );
}

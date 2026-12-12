import type { User } from "../lib/api";
import Modal from "./Modal";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { currencyLabel } from "../lib/currencyLabel";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import { Camera, Check, ImagePlus, LoaderCircle, Pencil, ReceiptText, ScanLine, Trash2, Type, Wallet } from "lucide-react";

type Intent = "EXPENSE" | "LENT" | "BORROWED" | "REPAYMENT_RECEIVED" | "REPAYMENT_PAID";
type Contact = { id: string; name: string; nickname: string | null; isArchived: boolean; version: number };
type Options = { categories: string[]; currencies: string[] };
type Preview = { draft: { intent: Intent | "CLARIFY" | "UNSUPPORTED"; amount: string | null; currency: string;
  date: string; purpose: string | null; category: string; contactName: string | null; merchantName?: string | null; questions: string[]; defaultsUsed: string[] }; matchedContactIds: string[] };
type Draft = { id: string; intent: Intent; amount: string; currency: string; date: string; purpose: string; category: string; contactId: string; newName: string; newContactId: string };
type Payload = { id: string; intent: Intent; amount: string; currency: string; date: string; purpose: string; category: string;
  contact: { mode: "existing"; id: string; version: number } | { mode: "new"; id: string; name: string } | null };
export type Receipt = { id: string; type: "EXPENSE" | "LEDGER"; contactId: string | null; alreadySaved: boolean };
const labels: Record<Intent, string> = { EXPENSE: "Personal expense", LENT: "I lent money", BORROWED: "I borrowed money",
  REPAYMENT_RECEIVED: "They repaid me", REPAYMENT_PAID: "I repaid them" };
function message(error: unknown) { return error instanceof Error ? error.message : "Request failed. Please try again."; }
function errorStatus(error: unknown) { return typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : 0; }

export default function AiQuickAdd({ fallbackOptions, user, personId, onBack, onSaved, initialText = "", photoMode = false }: { onBack: () => void; fallbackOptions?: Options; user: User; personId: string | null; onSaved: (receipt: Receipt, date: string) => void; initialText?: string; photoMode?: boolean }) {
  const [resources, setLoaded] = useState<{ contacts: Contact[]; options: Options } | null>(null);
  const [offline,setOffline] = useState(!navigator.onLine);
  const [loadKey, setLoadKey] = useState(0);
  const [loadError, setLoadError] = useState("");
  const loaded = resources ?? (loadError && fallbackOptions ? {contacts:[],options:fallbackOptions} : null);
  const [inputMode, setInputMode] = useState<"text" | "photo">(photoMode ? "photo" : "text");
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [photoNotes, setPhotoNotes] = useState(photoMode ? initialText : "");
  const [photoKey, setPhotoKey] = useState(0);
  const [text, setText] = useState(initialText);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Payload | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const autoReview = useRef(!photoMode && initialText.trim().length >= 3);
  useEffect(()=>{
    function online(){setOffline(false);setLoadKey(n=>n+1)}
    function disconnected(){setOffline(true)}
    window.addEventListener("online",online);
    window.addEventListener("offline",disconnected);
    return ()=>{window.removeEventListener("online",online);window.removeEventListener("offline",disconnected)};
  },[]);
  const prepareInitialText = useEffectEvent(() => { void prepare(); });
  useEffect(() => {
    if (!resources || !autoReview.current || offline) return;
    autoReview.current = false;
    prepareInitialText();
  }, [resources,offline]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([api<{ contacts: Contact[] }>("/contacts", { signal: controller.signal }), api<Options>("/expenses/options", { signal: controller.signal })])
      .then(([people, options]) => { if (!controller.signal.aborted) { setLoaded({ contacts: people.contacts, options }); setLoadError(""); } })
      .catch((err: unknown) => { if (!controller.signal.aborted) setLoadError(message(err)); });
    return () => controller.abort();
  }, [loadKey]);
  useEffect(() => {
    if (!pending) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [pending]);

  useEffect(() => {
    return () => { if (photo) URL.revokeObjectURL(photo.url); };
  }, [photo]);
  const context = loaded?.contacts.find(c=>c.id===personId);
  const reviewOpen = Boolean(draft);
  const [hint, setHint] = useState(0);
  useEffect(()=>{
    if (text || draft || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(()=>setHint(n=>(n+1)%3),4500);
    return ()=>window.clearInterval(timer);
  },[text,draft]);
  useEffect(()=>{
    if (reviewOpen) document.querySelector<HTMLInputElement>("#ai-review input[inputmode=decimal]")?.focus();
  },[reviewOpen]);
  function manual() {
    if (!loaded || locked) return;
    autoReview.current=false;
    setPreview(null); setError(""); setReviewed(false);
    const date = new Intl.DateTimeFormat("sv-SE",{timeZone:user.timezone}).format(new Date());
    setDraft({id:crypto.randomUUID(),intent:context && !context.isArchived?"LENT":"EXPENSE",date,
      amount:"",currency:user.defaultCurrency,purpose:(inputMode==="photo"?photoNotes:text).slice(0,200),
      category:loaded.options.categories.includes("Other")?"Other":loaded.options.categories[0]??"",
      contactId:context?.id??"",newName:"",newContactId:crypto.randomUUID()});
  }
  function choosePhoto(file: File | undefined) {
    setPreview(null); setDraft(null); setReviewed(false); setError("");
    if (!file) { setPhoto(null); return; }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 6 * 1024 * 1024) {
      setPhoto(null); setPhotoKey((value) => value + 1); setError("Choose a JPG, PNG or WebP photo up to 6 MB."); return;
    }
    setPhoto({ file, url: URL.createObjectURL(file) });
  }
  function switchInput(mode: "text" | "photo") {
    autoReview.current=false; setInputMode(mode); setPreview(null); setDraft(null); setReviewed(false); setError(""); setReceipt(null);
  }
  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => current ? { ...current, [key]: value } : current);
    setReviewed(false);
  }
  async function prepare(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (inFlight.current || pending || offline || !resources) return;
    autoReview.current=false;
    if (inputMode === "photo" && !photo) { setError("Choose a bill photo first."); return; }
    inFlight.current = true; setBusy(true); setError(""); setDraft(null); setPreview(null); setReceipt(null); setReviewed(false);
    try {
      let result: Preview;
      if (inputMode === "photo" && photo) {
        const form = new FormData(); form.append("bill", photo.file); form.append("text", photoNotes);
        result = await api<Preview>("/ai/receipt-preview", { method: "POST", body: form });
      } else {
        result = await api<Preview>("/ai/preview", { method: "POST", body: JSON.stringify({ text }) });
      }
      if (!mounted.current) return;
      setPreview(result);
      if (result.draft.intent !== "CLARIFY" && result.draft.intent !== "UNSUPPORTED") {
        setDraft({ id: crypto.randomUUID(), intent: result.draft.intent, amount: result.draft.amount ?? "", currency: result.draft.currency,
          date: result.draft.date, purpose: result.draft.purpose ?? result.draft.merchantName ?? "", category: result.draft.category,
          contactId: context && !result.draft.contactName && !result.matchedContactIds.length ? context.id :
            result.matchedContactIds.length === 1 && (!context || context.id === result.matchedContactIds[0]) ? result.matchedContactIds[0] : "", newName: result.draft.contactName ?? "", newContactId: crypto.randomUUID() });
      }
    } catch (err) { if (mounted.current) setError(message(err)); }
    finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  }
  async function save(payload: Payload) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(""); setPending(payload);
    try {
      const result = await api<{ receipt: Receipt }>("/ai/confirm", { method: "POST", body: JSON.stringify(payload) });
      if (!mounted.current) return;
      setReceipt(result.receipt);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        await new Promise(resolve => window.setTimeout(resolve, 450));
      }
      if (mounted.current) onSaved(result.receipt,payload.date);
    } catch (err) {
      if (!mounted.current) return;
      const status = errorStatus(err);
      if ([400, 401, 403, 404, 409, 422].includes(status)) {
        setPending(null); setReviewed(false); setError(message(err));
        setLoadKey((value) => value + 1);
      } else {
        setError(`${message(err)} We could not confirm the save result. Use Retry same entry below; it will not create a duplicate. Do not create this entry again in another tab.`);
      }
    } finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  }
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (offline) return;
    if (pending) { void save(pending); return; }
    if (!draft || !loaded || !reviewed || receipt || invalidAmount) return;
    const person = loaded.contacts.find((contact) => contact.id === draft.contactId);
    const contact: Payload["contact"] = draft.intent === "EXPENSE" ? null : draft.contactId === "new"
      ? { mode: "new", id: draft.newContactId, name: draft.newName }
      : person ? { mode: "existing", id: person.id, version: person.version } : null;
    if (draft.intent !== "EXPENSE" && !contact) { setError("Choose a person first."); return; }
    void save({ id: draft.id, intent: draft.intent, amount: draft.amount, currency: draft.currency, date: draft.date,
      purpose: draft.purpose, category: draft.category, contact });
  }
  const repayment = draft?.intent === "REPAYMENT_RECEIVED" || draft?.intent === "REPAYMENT_PAID";
  const person = loaded?.contacts.find((contact) => contact.id === draft?.contactId);
  const canCreate = draft?.intent === "LENT" || draft?.intent === "BORROWED";
  const locked = busy || Boolean(pending);
  const invalidAmount = Boolean(draft && (!/^[0-9]{1,12}([.][0-9]{1,4})?$/.test(draft.amount) || Number(draft.amount)<=0));
  const formattedDate = draft && /^\d{4}-\d{2}-\d{2}$/.test(draft.date) && !Number.isNaN(Date.parse(draft.date))
    ? new Intl.DateTimeFormat("en", { weekday: "long", year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${draft.date}T00:00:00Z`)) : "Choose a date";

  return <Modal title={draft?"Review your entry":"Quick Add"} className="quick-add-dialog" busy={locked} onClose={onBack}>
    <div className="pqa quick-add-flow">
    {offline && <p className="pqa-note" role="status">You’re offline. Finish your draft here and reconnect to save it.</p>}
    {loadError && <div className="pqa-error" role="alert">{loadError} <button className="pqa-btn pqa-outline" onClick={() => setLoadKey((value) => value + 1)}>Reload options</button></div>}
    {error && <div className="pqa-error" role="alert">{error}</div>}
    {!loaded && !loadError && <p role="status">Loading your contacts and currencies…</p>}
    <div className="pqa-layout"><section className="pqa-card" hidden={Boolean(draft)}>
      {context && <p className="pqa-note">Ledger · {context.name}</p>}<p className="pqa-muted">Write naturally in English or Hinglish, or use a bill photo.</p>
      <div className="pqa-input-modes" role="group" aria-label="Input method"><button type="button" aria-pressed={inputMode === "text"} disabled={locked} onClick={() => switchInput("text")}><Type size={18} /> Type an entry</button><button type="button" aria-pressed={inputMode === "photo"} disabled={locked} onClick={() => switchInput("photo")}><ScanLine size={18} /> Scan a bill</button></div>
      <form onSubmit={(event) => void prepare(event)}>
        {inputMode === "text" ? <>
        <label htmlFor="ai-text">Your entry</label>
        <textarea id="ai-text" required minLength={3} maxLength={2000} rows={3} value={text} disabled={locked} onChange={(event) => { autoReview.current=false; setText(event.target.value); setPreview(null); setDraft(null); setReviewed(false); }} data-autofocus onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}
          placeholder={["₹240 for lunch today","I lent Uncle 250 rupees for groceries today","Maine chai par 40 rupaye kharch kiye"][hint]} />
        </> : <>
          <div className="pqa-upload-actions"><button type="button" className="button button-blue" disabled={locked} onClick={() => cameraRef.current?.click()}><Camera size={18} /> Scan with camera</button><button type="button" className="button button-outline" disabled={locked} onClick={() => uploadRef.current?.click()}><ImagePlus size={18} /> Upload photo</button><p className="pqa-upload-hint">JPG, PNG or WebP · Up to 6 MB · One bill per scan</p></div><input ref={uploadRef} key={photoKey} className="pqa-hidden-input" aria-label="Bill photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={locked} onChange={(event) => choosePhoto(event.target.files?.[0])} /><input ref={cameraRef} key={`camera-${photoKey}`} className="pqa-hidden-input" aria-label="Camera photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={locked} onChange={(event) => choosePhoto(event.target.files?.[0])} />
          {photo && <><img src={photo.url} alt="Selected bill to scan" className="pqa-receipt-photo" /><p className="pqa-muted">{photo.file.name}</p><button type="button" className="pqa-btn pqa-outline" disabled={locked} onClick={() => { choosePhoto(undefined); setPhotoKey((value) => value + 1); }}><Trash2 size={17} /> Remove photo</button></>}
          <label>Notes (optional)<textarea maxLength={2000} rows={2} value={photoNotes} disabled={locked} onChange={(event) => { setPhotoNotes(event.target.value); setPreview(null); setDraft(null); setReviewed(false); }} placeholder="For example: the currency is ₹" /></label>
          <p className="pqa-note">This prepares one personal expense using the bill's final total. For shared bills, use Groups. Confirm only spending you actually paid.</p>
        </>}
        <p className="pqa-muted">{inputMode === "photo" ? "The selected bill image, notes and date/currency context are sent to Groq when you scan. Paylet does not keep the photo after processing." : "Only this text and date/currency context are sent to Groq."} Your saved contact list and financial history are not sent.</p>
        <button className="pqa-btn pqa-primary" type="submit" disabled={locked || offline || !resources || (inputMode === "photo" && !photo)}>{busy && !pending ? <LoaderCircle size={18} className="pqa-spinner" /> : <ReceiptText size={18} />}{busy && !pending ? "Preparing preview..." : inputMode === "photo" ? "Scan and review" : "Review with AI"}</button>
      </form>
      <button type="button" className="btn" disabled={!loaded || locked} onClick={manual}>Add manually</button>
      {inputMode === "text" && <div className="pqa-examples"><span className="pqa-muted">Try an example</span>{["I spent 200 rupees on lunch today", "Maine Uncle ko 250 rupees udhaar diye groceries ke liye", "Uncle returned 200 rupees of the money I lent him today"].map((example) => <button type="button" key={example} disabled={locked} onClick={() => { autoReview.current=false; setText(example); setPreview(null); setDraft(null); setReviewed(false); }}>{example}</button>)}</div>}
    </section>
    <section className="pqa-card" id="ai-review" hidden={!preview && !draft}>
      {draft && !preview && <small>Manual entry · {inputMode==="photo"?photoNotes:text}</small>}
      {draft && draft.intent!=="EXPENSE" && context && draft.contactId!==context.id && <p className="pqa-note">Opened from {context.name}. Check the person before saving.</p>}
      {preview && <>
        {preview.draft.merchantName && <p><strong>Merchant detected:</strong> {preview.draft.merchantName}<br /><small>The merchant name prefills Purpose. Keep it there to include it in your saved expense, or edit/clear it.</small></p>}
        {preview.draft.questions.length > 0 && <div className="pqa-note"><ul>{preview.draft.questions.map((question, index) => <li key={index}>{question}</li>)}</ul></div>}
        {preview.draft.intent === "CLARIFY" && <p>Add the missing details to your text or photo notes, or choose a clearer photo, then prepare a new preview.</p>}
        {preview.draft.intent === "UNSUPPORTED" && <p>This entry is outside Quick Add. Use Groups for shared expenses or the relevant dashboard screen.</p>}
        {preview.draft.defaultsUsed.length > 0 && draft && <p className="pqa-muted">Defaults used: {preview.draft.defaultsUsed.join("; ")}. Check these below.</p>}
      </>}
      {draft && loaded && <><div className="pqa-review-amount"><Wallet size={23} /> {currencyLabel(draft.currency)} {draft.amount || "0"}</div><div className="pqa-review-tools"><button type="button" className="pqa-btn pqa-blue" disabled={locked} onClick={() => document.querySelector<HTMLSelectElement>("#ai-review select")?.focus()}><Pencil size={16} /> Edit details</button><button type="button" className="pqa-btn pqa-outline" disabled={locked} onClick={() => { setDraft(null); setPreview(null); setReviewed(false); setError(""); }}><Trash2 size={16} /> Remove draft</button></div><form onSubmit={confirm}>
        <fieldset disabled={locked} className="pqa-fields">
          <label>Entry type<select value={draft.intent} onChange={(event) => { change("intent", event.target.value as Intent); if (draft.contactId === "new") change("contactId", ""); }}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {draft.intent !== "EXPENSE" && <>
            <label>Person<select required value={draft.contactId} onChange={(event) => change("contactId", event.target.value)}>
              <option value="">Choose a person</option>
              {loaded.contacts.map((contact) => <option key={contact.id} value={contact.id} disabled={contact.isArchived && !repayment}>{contact.name}{contact.nickname ? ` (${contact.nickname})` : ""}{contact.isArchived ? " · archived" : ""}{preview?.matchedContactIds.includes(contact.id) ? " · name match" : ""}</option>)}
              {canCreate && <option value="new">+ Create a private contact</option>}
            </select></label>
            {preview && preview.matchedContactIds.length > 1 && <p className="pqa-note">Several people match that name. Choose the correct person above.</p>}
            {draft.contactId === "new" && canCreate && <label>New contact name<input required maxLength={100} value={draft.newName} onChange={(event) => change("newName", event.target.value)} /><small>This creates a private contact when you save, not a login account or invitation.</small></label>}
            {person?.isArchived && !repayment && <p className="pqa-error">Restore this person in People before adding another loan.</p>}
          </>}
          <div className="pqa-row"><label>Amount<input required inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,4})?" title="A positive amount without commas" value={draft.amount} onChange={(event) => change("amount", event.target.value)} /></label>
            <label>Currency<select value={draft.currency} required onChange={(event) => change("currency", event.target.value)}>{!loaded.options.currencies.includes(draft.currency) && <option value={draft.currency}>{currencyLabel(draft.currency)} — choose a supported currency</option>}{loaded.options.currencies.map((currency) => <option key={currency} value={currency}>{currencyLabel(currency)}</option>)}</select></label></div>
          {invalidAmount && draft.amount && <p className="pqa-error">Enter an amount greater than zero without commas.</p>}
          <label>Date<input required type="date" min="1900-01-01" max="2199-12-31" value={draft.date} onChange={(event) => change("date", event.target.value)} /><small>{formattedDate}</small></label>
          <label>Purpose (optional)<input maxLength={200} value={draft.purpose} onChange={(event) => change("purpose", event.target.value)} /></label>
          {draft.intent === "EXPENSE" && <label>Category<select value={draft.category} onChange={(event) => change("category", event.target.value)}>{loaded.options.categories.map((category) => <option key={category}>{category}</option>)}</select></label>}
          <div className="pqa-note">{draft.intent === "EXPENSE" ? "Adds to your personal spending for this date." : draft.intent === "LENT" ? "Increases the amount this person owes you." : draft.intent === "BORROWED" ? "Increases the amount you owe this person." : draft.intent === "REPAYMENT_RECEIVED" ? "Reduces this person's total owed to you. It is not income or a personal expense." : "Reduces your total owed to this person. It is not counted again as spending."}</div>
          <label className="pqa-check"><input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} required /><span>I checked the type, person, amount, currency, purpose and date.{draft.contactId === "new" ? " Create this private contact with the entry." : ""}</span></label>
        </fieldset>
        <button type="submit" className="button button-primary quick-add-save" data-saved={Boolean(receipt)}
          disabled={offline || busy || Boolean(receipt) || (!pending && (invalidAmount || !reviewed || (draft.intent !== "EXPENSE" && (!draft.contactId || Boolean(person?.isArchived && !repayment)))))}>
          {receipt && <Check size={18} aria-hidden="true"/>}
          {receipt ? "Saved" : busy && pending ? "Saving…" : pending ? "Retry same entry" : "Confirm and save"}
        </button>
        <p className="pqa-muted">Loan and repayment entries cannot be edited after saving. Delete and recreate an incorrect entry from People.</p>
      </form></>}
    </section></div>
    </div>
  </Modal>;
}

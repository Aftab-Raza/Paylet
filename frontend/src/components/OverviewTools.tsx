import { Camera, Plus, Sparkles, Users, UserPlus, ArrowLeftRight } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { openScreen } from "../lib/navigation";

type Group = { id: string; name: string; members: unknown[] };
type Props = {
  disabled: boolean;
  onAdd: () => void;
  onInvite: () => void;
  ready: boolean;
  onStart: (task: "text" | "photo" | "group" | "person", text: string) => void;
};

export default function OverviewTools({ disabled, onStart, onAdd, onInvite, ready }: Props) {
  const [text, setText] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [settling, setSettling] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<{ groups: Group[] }>("/groups", { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setGroups(data.groups); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  return <>
    <form className="quick-entry" onSubmit={event => {
      event.preventDefault();
      onStart("text", text.trim());
    }}>
      <h2><Sparkles size={19}/> Quick Add</h2>
      <div className="quick-input">
        <input aria-label="Describe an entry" placeholder="₹240 for lunch" maxLength={2000}
          value={text} onChange={event => setText(event.target.value)} disabled={disabled}/>
        <button type="button" aria-label="Scan a receipt" disabled={disabled} onClick={() => onStart("photo", text)}><Camera size={18}/></button>
      </div>
      <div className="tool-line"><small>Text or receipt</small><button className="button button-primary" disabled={disabled}>Continue</button></div>
    </form>
    <section className="workspace-shortcuts">
      <h2>Quick actions</h2>
      <nav className="quick-actions" aria-label="Quick actions">
        <button disabled={disabled || !ready} onClick={onAdd}><Plus size={18}/> Add expense</button>
        <button disabled={disabled} onClick={() => onStart("group", "")}><Users size={18}/> Create group</button>
        <button disabled={disabled} onClick={() => onStart("person", "")}><UserPlus size={18}/> Add person</button>
        <button disabled={disabled} aria-expanded={settling} onClick={() => setSettling(!settling)}><ArrowLeftRight size={18}/> Settle up</button>
      </nav>
      {settling && <div className="settle-picker">
        <h3>Choose a group</h3>
        {groups.map(group => <button className="money-activity" key={group.id}
          onClick={() => openScreen("groups", { group: group.id, groupSection: "Repayments" })}>{group.name}</button>)}
        {!groups.length && <p>No groups available. Open People to record an individual repayment.</p>}
        <button className="button button-outline" onClick={() => openScreen("people")}>Personal repayment</button>
      </div>}
    </section>
    <section className="recent-groups">
      <div className="tool-line"><h2>Recent groups</h2><button className="button button-outline" onClick={onInvite} disabled={disabled}>Invite a friend</button></div>
      {failed && <p role="alert">Couldn’t load recent groups.</p>}
      {groups.slice(0, 3).map(group =>
        <button className="money-activity" disabled={disabled} key={group.id}
          onClick={() => openScreen("groups", { group: group.id, groupSection: "Overview" })}>
          <span>{group.name}</span><small>{group.members.length} members</small>
        </button>)}
      <button className="button button-outline" disabled={disabled} onClick={() => openScreen("groups")}>View groups</button>
    </section>
  </>;
}

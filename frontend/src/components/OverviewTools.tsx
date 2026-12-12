import { Camera, Plus, ArrowRight, Layers, ArrowUpRight, Share2, UserPlus, ArrowLeftRight, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { openScreen } from "../lib/navigation";

type Group = { id: string; name: string; members: unknown[] };
type Props = {
  text: string;
  onTextChange: (value: string) => void;
  spending: ReactNode; tools: ReactNode; metrics: ReactNode; lending: ReactNode;
  disabled: boolean;
  onAdd: () => void;
  onInvite: () => void;
  ready: boolean;
  onStart: (task: "text" | "photo" | "group" | "person", text: string) => void;
};

export default function OverviewTools({ disabled, onStart, onAdd, onInvite, ready, spending, tools, metrics, lending, text, onTextChange }: Props) {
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
    <div className="pair dashpair block">
      <div className="panel">{spending ?? <div className="skeleton" role="status">Loading activity…</div>}</div>
      <form className="panel quick-entry" onSubmit={event=>{event.preventDefault();onStart("text",text.trim())}}>
        <h3>Quick Add</h3>
        <label className="field">Describe an entry
          <textarea className="entry" rows={2} placeholder="₹240 for lunch today" maxLength={2000}
            disabled={disabled} value={text} onChange={e=>onTextChange(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter" && !e.shiftKey && !e.nativeEvent.isComposing){ e.preventDefault(); e.currentTarget.form?.requestSubmit() }}}/>
        </label>
        <small>Review sends your text and date/currency context to Groq.</small>
        <div className="between">
          <button type="button" className="round" aria-label="Scan a receipt" disabled={disabled} onClick={()=>onStart("photo",text)}><Camera size={19}/></button>
          <button className="btn primary quick-review" disabled={disabled}><ArrowRight size={18}/>Review entry</button>
        </div>
      </form>
    </div>
    {metrics}
    <div className="block pair">
      <div className="panel">{lending}</div>
      <section className="panel recent-groups">
        <div className="between"><h3>Recent groups</h3><button className="round" aria-label="All groups" onClick={()=>openScreen("groups")}><ArrowUpRight size={18}/></button></div>
        {failed && <p role="alert">Couldn’t load recent groups. <button className="btn" onClick={()=>openScreen("groups")}>Open Groups</button></p>}
        {groups.slice(0,3).map(group=><button className="listrow" key={group.id} onClick={()=>openScreen("groups",{group:group.id,groupSection:"Overview"})}>
          <span className="sym"><Layers size={18}/></span><span>{group.name}<small>{group.members.length} members</small></span>
          <span className="end"><ChevronRight size={17}/></span></button>)}
        {!groups.length && !failed && <p className="muted">Create a group to start splitting bills.</p>}
      </section>
    </div>
    <nav className="actions block quick-actions" aria-label="Quick actions">
      <button className="btn mobileonly primary" disabled={disabled || !ready} onClick={onAdd}><Plus size={18}/> Add expense</button>
      <button className="btn" disabled={disabled} aria-expanded={settling} onClick={()=>setSettling(!settling)}><ArrowLeftRight size={18}/> Settle up</button>
      <button className="btn" disabled={disabled} onClick={()=>onStart("group","")}><Layers size={18}/> Create group</button>
      <button className="btn" disabled={disabled} onClick={()=>onStart("person","")}><UserPlus size={18}/> Add person</button>
      <button className="btn" disabled={disabled} onClick={onInvite}><Share2 size={18}/> Invite a friend</button>
      {tools}
    </nav>
    {settling && <div className="block panel settle-picker">
      <h3>Choose a group</h3>
      {groups.map(group=><button className="listrow" key={group.id} onClick={()=>openScreen("groups",{group:group.id,groupSection:"Repayments"})}>{group.name}</button>)}
      {!groups.length && <p>No groups available. Open People to record an individual repayment.</p>}
      <button className="btn" onClick={()=>openScreen("people")}>Personal repayment</button>
    </div>}
  </>;
}

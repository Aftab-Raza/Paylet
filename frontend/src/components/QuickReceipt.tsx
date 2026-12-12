import { useState, useEffect, useEffectEvent } from "react";
import { Check, X } from "lucide-react";
import { api } from "../lib/api";
import type { Receipt } from "./AiQuickAdd";
import Modal from "./Modal";

export default function QuickReceipt({receipt,date,dismiss,onUndo}: {
  receipt: Receipt; date: string; dismiss: () => void; onUndo: () => void;
}) {
  const [confirm,setConfirm] = useState(false);
  const [paused,setPaused] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const expire = useEffectEvent(dismiss);
  useEffect(()=>{
    if(confirm || paused) return;
    const timer = window.setTimeout(()=>expire(),6500);
    return ()=>window.clearTimeout(timer);
  },[confirm,paused]);

  async function undo() {
    if (busy) return;
    setBusy(true);
    try {
      const id = encodeURIComponent(receipt.id);
      const changed = "This entry changed. Check its history before making another change.";
      if (receipt.type==="EXPENSE") {
        const {expenses} = await api<{expenses:{id:string;version:number;voidedAt:string|null}[]}>("/expenses?month="+date.slice(0,7));
        const item = expenses.find(e=>e.id===receipt.id);
        if (!item || item.voidedAt || item.version!==1) throw new Error(changed);
        await api("/expenses/"+id+"/void",{method:"POST",body:JSON.stringify({version:item.version})});
      } else {
        if (!receipt.contactId) throw new Error(changed);
        const ledger = await api<{contact:{version:number};entries:{id:string;deletedAt:string|null}[]}>("/loans?contactId="+encodeURIComponent(receipt.contactId));
        if (!ledger.entries.some(e=>e.id===receipt.id && !e.deletedAt)) throw new Error(changed);
        await api("/loans/"+id,{method:"DELETE",body:JSON.stringify({version:ledger.contact.version})});
      }
      onUndo();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check the entry before trying again.");
      setBusy(false);
    }
  }
  if (confirm) return <Modal title="Undo this entry?" busy={busy} onClose={dismiss}>
    <p>Remove this entry from totals and retain its history.{receipt.type==="LEDGER"?" The contact will remain in People.":""}</p>
    {error && <p role="alert">{error}</p>}
    <div className="profile-actions"><button className="btn" disabled={busy} onClick={dismiss}>Keep entry</button>
      <button className="btn danger" disabled={busy} onClick={undo}>{busy?"Removing…":"Undo entry"}</button></div>
  </Modal>;
  return <div className="receipt-toast" onPointerEnter={()=>setPaused(true)} onPointerLeave={()=>setPaused(false)} onFocus={()=>setPaused(true)} onBlur={()=>setPaused(false)}>
    <Check size={18}/><span role="status">Entry saved.</span>
    <button onClick={()=>setConfirm(true)}>Undo</button><button className="round" aria-label="Dismiss" onClick={dismiss}><X size={18}/></button>
  </div>;
}

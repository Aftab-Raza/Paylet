import { useState } from "react";
import { Check, LoaderCircle } from "lucide-react";

export function useSaveFeedback() {
  const [saved, setSaved] = useState(false);
  async function acknowledge() {
    setSaved(true);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      await new Promise(resolve => window.setTimeout(resolve, 450));
    }
    setSaved(false);
  }
  function submitButton(label: string, busy: boolean, disabled = false) {
    return <button className="button button-primary save-action" type="submit"
        data-saved={saved} aria-busy={busy && !saved} disabled={disabled || busy} aria-live="polite">
      <span className="save-label" aria-hidden={busy}>{label}</span>
      {busy && <span className="save-state">
        {saved ? <><Check size={18}/>{label.startsWith("Send") ? "Sent" : "Saved"}</> :
          <><LoaderCircle className="spin" size={18}/>Saving…</>}
      </span>}
    </button>;
  }
  return { acknowledge, submitButton };
}

import { createPortal } from "react-dom";
import { useEffect, useEffectEvent, useId, useRef } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";

type Props = {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  className?: string;
  showClose?: boolean;
};

export default function Modal({ title, children, onClose, busy = false, className = "", showClose = true }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const handleBack = useEffectEvent((event: PopStateEvent) => {
    if (history.state?.payletModal === titleId) return;
    if (busy) {
      event.stopImmediatePropagation();
      history.pushState({ ...history.state, payletModal: titleId }, "", location.href);
    } else onClose();
  });

  useEffect(() => {
    const dialog = dialogRef.current!;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const modalUrl = location.href;
    if (history.state?.payletModal !== titleId) {
      const method = history.state?.payletModal ? "replaceState" : "pushState";
      history[method]({ ...history.state, payletModal: titleId }, "", modalUrl);
    }
    const pop = (event: PopStateEvent) => handleBack(event);
    window.addEventListener("popstate", pop, true);
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      window.removeEventListener("popstate", pop, true);
      // Strict Mode reuses the connected dialog; only a real unmount removes its entry.
      queueMicrotask(() => {
        if (!dialog.isConnected && history.state?.payletModal === titleId && location.href === modalUrl) {
          window.addEventListener("popstate", () => requestAnimationFrame(() => {
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
          }), { once: true });
          history.back();
        }
      });
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [titleId]);

  const start = useRef(0);
  const centered = /^(Delete|Void|Log out|Undo|Archive|Restore|Confirm|Reverse|Remove|Reject|Cancel|Leave|Keep payment|Request payment|Share entry|Not received)/i.test(title);
  return createPortal(
    <dialog onClick={event=>{
      if (busy || event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom) onClose();
    }} ref={dialogRef} className={`paylet-modal ${centered?"dialog":"drawer"} ${className}`} aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]'
        )).filter((element) => element.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      {!centered && <div className="handle" aria-hidden="true"
        onPointerDown={e=>{start.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId) && !busy)dialogRef.current!.style.translate="0 "+Math.max(0,e.clientY-start.current)+"px"}}
        onPointerCancel={()=>{dialogRef.current!.style.translate=""}}
        onPointerUp={e=>{dialogRef.current!.style.translate="";if(!busy && e.clientY-start.current>80)onClose()}}/>}
      <div className="modal-heading">
        <h2 id={titleId}>{title}</h2>
        {showClose && <button type="button" className="button button-outline icon-button" aria-label="Close dialog"
          title="Close dialog" disabled={busy} onClick={onClose}><X size={20} /></button>}
      </div>
      <div className="modal-body">{children}</div>
    </dialog>, document.body
  );
}

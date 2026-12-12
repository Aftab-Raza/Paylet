import { flushSync } from "react-dom";
import { useEffect, useSyncExternalStore } from "react";

function normalizeLegacyQuickAdd() {
  const url = new URL(location.href);
  if (url.searchParams.get("screen") !== "ai") return;
  url.searchParams.delete("screen");
  history.replaceState(history.state, "", url);
}
normalizeLegacyQuickAdd();

const navigationEvent = "paylet:navigate";
let navigationGuard: (() => boolean) | null = null;
let previousUrl = location.href;
let previousState = history.state;
// Track app-owned entries; history.length cannot tell whether Forward is available.
let historyEnd = Number(history.state?.payletIndex) || 0;
try { historyEnd = Math.max(historyEnd, Number(sessionStorage.getItem("paylet:history-end")) || 0); } catch { /* Storage may be unavailable. */ }
if (!Number.isInteger(history.state?.payletIndex)) {
  saveHistoryEnd(0);
  history.replaceState({ ...history.state, payletIndex: 0 }, "");
  previousState = history.state;
}
function saveHistoryEnd(index: number) {
  historyEnd = index;
  try { sessionStorage.setItem("paylet:history-end", String(index)); } catch { /* Keep the in-memory history. */ }
}
export function usePageHistory() {
  const snapshot = useSyncExternalStore(subscribe, () => `${history.state?.payletIndex ?? 0}/${historyEnd}`);
  const [index, end] = snapshot.split("/").map(Number);
  return { canGoBack: index > 0, canGoForward: index < end };
}

window.addEventListener("popstate", (event) => {
  if (navigationGuard && !navigationGuard()) {
    event.stopImmediatePropagation();
    history.pushState(previousState, "", previousUrl);
    saveHistoryEnd(Number(previousState?.payletIndex) || 0);
    window.dispatchEvent(new Event(navigationEvent));
    return;
  }
  normalizeLegacyQuickAdd();
  previousUrl = location.href;
  previousState = history.state;
}, true);
export function useNavigationGuard(guard: () => boolean) {
  useEffect(() => { navigationGuard = guard; return () => { navigationGuard = null; }; }, [guard]);
}
function subscribe(callback: () => void) {
  previousUrl = location.href;
  previousState = history.state;
  window.addEventListener("popstate", callback);
  window.addEventListener(navigationEvent, callback);
  return () => { window.removeEventListener("popstate", callback); window.removeEventListener(navigationEvent, callback); };
}
function changeUrl(url: URL) {
  if (url.href === window.location.href) return;
  const fromOverlay = Boolean(history.state?.payletModal);
  if (!fromOverlay && window.history.state?.payletParent === url.href) { window.history.back(); return; }
  if (navigationGuard && !navigationGuard()) return;
  const index = (Number(window.history.state?.payletIndex) || 0) + 1;
  saveHistoryEnd(index);
  window.history[fromOverlay ? "replaceState" : "pushState"]({ payletParent: window.location.href, payletIndex: index }, "", url);
  previousUrl = location.href;
  previousState = history.state;
  window.dispatchEvent(new Event(navigationEvent));
  window.scrollTo(0, 0);
}
export function openScreen(screen: string, details: Record<string, string> = {}) {
  const url = new URL(window.location.href);
  url.searchParams.set("view", "dashboard");
  for (const key of ["screen", "person", "group", "logMonth", "groupSection", "personSection"]) url.searchParams.delete(key);
  if (screen !== "dashboard") url.searchParams.set("screen", screen);
  for (const [key, value] of Object.entries(details)) url.searchParams.set(key, value);
  changeUrl(url);
}
export function useScreen(name: string): [boolean, (open: boolean) => void] {
  const screen = useSyncExternalStore(subscribe, () => new URLSearchParams(location.search).get("screen") ?? "dashboard");
  return [screen === name, (open) => openScreen(open ? name : "dashboard")];
}
export function useHistoryParam(key: string): [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(subscribe, () => new URLSearchParams(location.search).get(key));
  return [value, (next) => {
    const url = new URL(window.location.href);
    if (key === "group") url.searchParams.delete("groupSection");
    if (key === "person") url.searchParams.delete("personSection");
    if (next === null) url.searchParams.delete(key); else url.searchParams.set(key, next);
    changeUrl(url);
  }];
}

// Name only the element being opened, even when several copies of a row are visible.
export function expandFrom(origin: HTMLElement, name: string, open: () => void) {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    open();
    return;
  }
  origin.style.viewTransitionName = name;
  const transition = document.startViewTransition(() => {
    origin.style.viewTransitionName = "";
    flushSync(open);
  });
  void transition.finished.finally(() => { origin.style.viewTransitionName = ""; });
}

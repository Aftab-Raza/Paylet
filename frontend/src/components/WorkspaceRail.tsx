import { useContext, useState } from "react";
import BrandMark from "./BrandMark";
import Modal from "./Modal";
import { Activity, ChartNoAxesColumnIncreasing, House, Layers, MoreHorizontal, Settings, Users } from "lucide-react";
import { expandFrom, openScreen, useHistoryParam } from "../lib/navigation";
import { Workspace } from "../lib/workspace";

const destinations = [
  ["dashboard", "Overview", House], ["logs", "Activity", Activity],
  ["people", "People", Users], ["groups", "Groups", Layers],
  ["reports", "Reports", ChartNoAxesColumnIncreasing], ["profile", "My profile", Settings],
] as const;
export default function WorkspaceRail({disabled}: {disabled: boolean}) {
  const { quick } = useContext(Workspace);
  const [screen] = useHistoryParam("screen");
  const [more, setMore] = useState(false);
  const links = (mode: "rail" | "bottom" | "more") => destinations.map(([id, label, Icon]) => {
    const active = (screen ?? "dashboard") === id;
    const main = ["dashboard","people","groups"].includes(id);
    if (mode === "more" && main) return null;
    if (mode === "bottom" && !main) return id === "logs" ?
      <button key="quick" disabled={disabled} onClick={event=>expandFrom(event.currentTarget,"quick-panel",quick)}><i className="orbit"/>Quick Add</button> : null;
    return <button key={id} data-screen={id} title={label} aria-label={mode==="rail" && id==="profile"?"Account settings":label}
      className={(mode === "rail" ? "round" : mode === "more" ? "btn" : "") + (active ? " sel" : "")}
      aria-current={active ? "page" : undefined} disabled={disabled}
      onClick={() => { setMore(false); openScreen(id); }}>
      <Icon size={19}/>{mode !== "rail" && label}
    </button>;
  });
  const mobile = links("bottom");
  return <>
    <nav className="rail workspace-rail" aria-label="Workspace">
      <a className="brand round" href="/" aria-label="Paylet home"><BrandMark/></a>
      {links("rail")}
    </nav>
    <nav className="bottom" aria-label="Mobile navigation">
      {mobile[0]}{mobile[2]}{mobile[1]}{mobile[3]}
      <button disabled={disabled} onClick={() => setMore(true)}><MoreHorizontal size={19}/>More</button>
    </nav>
    {more && <Modal title="More" onClose={() => setMore(false)}><div className="stack">{links("more")}</div></Modal>}
  </>;
}

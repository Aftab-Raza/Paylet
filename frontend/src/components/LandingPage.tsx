import BrandMark from "./BrandMark";
import {useState} from "react";
import {ArrowRight, BarChart3, CheckCheck, Menu, Plus, ShieldCheck, Users, Wallet} from "lucide-react";
import type { User } from "../lib/api";
import Testimonials from "./Testimonials";
import CommunityCount from "./CommunityCount";
import SampleChart from "./SampleChart";

type Props = {
  user: User | null;
  checking: boolean;
  sessionError: string;
  onLogin: () => void;
  onRegister: () => void;
  onDashboard: () => void;
  onLogout: () => Promise<void>;
};

export default function LandingPage({ user, checking, sessionError, onLogin, onRegister, onDashboard, onLogout }: Props) {
  const [communityRefresh, setCommunityRefresh] = useState(0);
  const [total,setTotal] = useState("1800");
  const [count,setCount] = useState("4");
  const valid = /^\d{1,10}(\.\d{1,2})?$/.test(total) && Number(total)>0 && Number.isInteger(Number(count)) && Number(count)>=2 && Number(count)<=12;
  const share = Math.floor(Math.round(Number(total)*100)/Number(count))/100;
  const start = user ? onDashboard : onRegister;
  return <div className="public landing-page">
    <a className="landing-skip" href="#landing-main">Skip to content</a>
    <header className="brandbar">
      <a className="brand" href="/" aria-label="Paylet home"><BrandMark/>Paylet</a>
      <div className="actions">
        <a className="desktoponly" href="#about">About</a>
        <a className="desktoponly" href="#privacy">Privacy</a>
        {user && <button className="desktoponly" onClick={()=>void onLogout()}>Log out</button>}
        <button className="btn" disabled={checking} onClick={user?onDashboard:onLogin}>{user?"Dashboard":"Sign in"}<ArrowRight size={17}/></button>
      </div>
      <details className="mobileonly mobilemenu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}
        onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus()}}}>
        <summary aria-label="Navigation menu"><Menu size={20}/></summary>
        <div onClick={e=>{e.currentTarget.closest("details")!.open=false}}>
          <a href="#about">About</a><a href="#privacy">Privacy</a>
          {user && <button onClick={()=>void onLogout()}>Log out</button>}
        </div>
      </details>
    </header>
    {sessionError && <div className="notice error" role="alert">{sessionError} <button className="btn" onClick={()=>window.location.reload()}>Retry</button></div>}
    <main id="landing-main">
      <section className="hero landing-hero">
        <div aria-hidden="true" className="floatcard three"><Users size={19}/><div className="label">Mira owes you</div><div className="amount">₹1,250</div></div>
        <div aria-hidden="true" className="floatcard four"><CheckCheck size={19}/><div className="label">Repayment received</div><div className="amount">₹250</div></div>
        <div aria-hidden="true" className="floatcard one"><small>Weekly spending</small><div className="amount">₹2,500</div><SampleChart/></div>
        <div><h1>Everyday<br/><span className="hottext">money.</span></h1>
          <div className="actions"><button className="btn primary" disabled={checking} onClick={start}>{user?"Open dashboard":"Create an account"}<ArrowRight size={18}/></button></div>
        </div>
        <div aria-hidden="true" className="floatcard two"><small>Your share · Dinner</small><div className="amount">₹450</div></div>
      </section>
      <section id="about" className="publicsection stack">
        <div className="pair">
          <div><h2>One dinner.<br/>Four shares.</h2><p>Keep a record of what you paid, who shared the bill, and what comes back.</p></div>
          <div className="photo" role="img" aria-label="Two people reviewing a laptop together">
            <div className="landing-split"><small>Illustrative split</small><div className="between"><h3>Dinner at Anokhi</h3><strong>₹1,800</strong></div><small>You paid · 4 people · ₹450 each</small></div>
          </div>
        </div>
        <div className="pair">
          <div className="panel"><h3>Try a split</h3>
            <label className="field">Dinner total · INR<input type="number" min="0.01" step="0.01" value={total} onChange={e=>setTotal(e.target.value)}/></label>
            <label className="field">People including you<input type="number" min="2" max="12" value={count} onChange={e=>setCount(e.target.value)}/></label>
            <output>{valid?"₹"+share.toFixed(2)+" each":"Enter a positive total and 2–12 people."}</output>
            {valid && Math.round(Number(total)*100)%Number(count)!==0 && <small>One extra paisa for each of the first {Math.round(Number(total)*100)%Number(count)} shares.</small>}
          </div>
          <div className="panel"><h3>Your monthly record</h3><small>Example · 6–12 December</small><div className="chartamt">₹2,500</div><SampleChart/></div>
        </div>
      </section>
      <section id="privacy" className="publicsection stack"><h2>Your records stay private.</h2>
        <p>Choose which individual entries to share with a connected person. Each group member sees that group’s bills and repayments.</p>
        <CommunityCount refreshKey={communityRefresh}/>
        <Testimonials user={user} checking={checking} onLogin={onLogin} onChange={()=>setCommunityRefresh(v=>v+1)}/>
        <div className="landing-questions">
        <details><summary>Do I need to connect my bank account?<Plus size={22} /></summary><p>No. Paylet records the expenses and money entries you add. It does not need your bank balance or banking credentials.</p></details>
        <details><summary>Can I include someone who does not use Paylet?<Plus size={22} /></summary><p>Yes. Add them to People and include them in a group split. If they join later, send a connection request using their username. They must accept before their account is connected.</p></details>
        <details><summary>Can Paylet show my monthly spending?<Plus size={22} /></summary><p>Yes. Your dashboard and reports show recorded expenses by month, with separate totals for each currency.</p></details>
</div>
      </section>
      <section className="hero landing-final-cta"><div><h2>Start with your next expense.</h2><div className="actions"><button className="btn primary" disabled={checking} onClick={start}>{user?"Dashboard":"Join Paylet"}<ArrowRight size={18}/></button></div></div></section>
    </main>
    <footer className="landing-footer"><div className="landing-width landing-footer-main"><div><a className="brand" href="/"><BrandMark /><span>Paylet</span></a><p>A clear record of your everyday money</p></div><nav aria-label="Footer navigation"><a href="#about"><Wallet size={16} /> About Paylet</a><a href="#privacy"><ShieldCheck size={16} /> Your privacy</a><button onClick={user ? onDashboard : onLogin}><BarChart3 size={16} /> {user ? "Dashboard" : "Log in"}</button></nav></div><div className="landing-width landing-footer-bottom"><span>&copy; 2026 Raza.co. All rights reserved.</span></div></footer>
  </div>;
}

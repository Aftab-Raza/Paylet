import BrandMark from "./BrandMark";
import { ArrowLeft } from "lucide-react";
import type { User } from "../lib/api";
import Testimonials from "./Testimonials";

export default function TestimonialsPage({ user, checking, onLogin, onHome }: { user: User | null; checking: boolean; onLogin: () => void; onHome: () => void }) {
  return <div className="public testimonials-page"><header className="landing-header"><div className="brandbar"><a className="brand" href="/"><BrandMark /><span>Paylet</span></a><div className="testimonials-page-nav"><button className="button button-outline" onClick={onHome}><ArrowLeft size={17} /> Home</button></div></div></header><main className="publicsection"><Testimonials user={user} checking={checking} onLogin={onLogin} fullPage /></main></div>;
}

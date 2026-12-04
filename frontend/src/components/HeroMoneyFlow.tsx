import { ReceiptText, Users } from "lucide-react";

export default function HeroMoneyFlow() {
  return <div className="hero-ledger-art" aria-hidden="true">
    <svg className="hero-ledger-trail" viewBox="0 0 1440 400" preserveAspectRatio="none" fill="none">
      {Array.from({ length: 22 }, (_, i) => (
        <path key={i} d={`M-80 ${55 + i * 5} C320 ${40 + i * 2}, 710 ${430 - i * 4}, 1520 ${295 + i * 3}`}
          stroke="currentColor" strokeWidth={i % 5 === 0 ? 2 : 0.8} />
      ))}
    </svg>
    <div className="hero-slip hero-slip-expense">
      <ReceiptText size={24}/><span>Lunch after lectures</span><strong>₹ 250</strong><small>Personal expense</small>
    </div>
    <div className="hero-slip hero-slip-group">
      <Users size={24}/><span>The weekend plan</span><strong>₹ 1,200</strong><small>4 friends · ₹ 300 each</small>
    </div>
  </div>;
}

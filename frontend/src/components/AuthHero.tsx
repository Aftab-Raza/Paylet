import SampleChart from "./SampleChart";

export default function AuthHero() {
  return <div className="hero" aria-hidden="true">
    <h1>Everyday<br/><span className="hottext">money.</span></h1>
    <div className="authshot"><div className="metal"><small>Your December</small><div className="amount">₹12,480</div><SampleChart/></div>
      <div className="authshot-row">Dinner · Your share <b>₹450</b></div>
      <div className="authshot-row">Metro pass <b>₹350</b></div>
    </div>
  </div>;
}

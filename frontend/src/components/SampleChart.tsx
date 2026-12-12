export default function SampleChart() {
  return <div className="bars" aria-label="Example week">
    {[42,29,74,100,73,56,29].map((value,i)=><div className="bar" key={i}>
      <span className="track"><i style={{height:value+"%"}}/></span>
      <small>{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][i]}</small>
    </div>)}
  </div>;
}

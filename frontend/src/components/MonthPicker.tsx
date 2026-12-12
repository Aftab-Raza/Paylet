import { ChevronDown } from "lucide-react";

type Props = { id: string; label: string; month: string; disabled?: boolean; onChange: (value: string) => void };
export default function MonthPicker({id,label,month,disabled,onChange}: Props) {
  const date = new Date(month + "-01T00:00:00Z");
  return <label className="btn month-picker" title={month}>
    {date.toLocaleString("en", {month:"long",timeZone:"UTC"})}<ChevronDown size={16}/>
    <input id={id} type="month" aria-label={label} value={month} disabled={disabled} min="1900-01" max="2199-12"
      onClick={event => { try { event.currentTarget.showPicker(); } catch { /* Keep native keyboard editing. */ } }}
      onChange={event => { if (event.target.validity.valid && event.target.value) onChange(event.target.value); }}/>
  </label>;
}

type Props = { label: string; choices: readonly string[]; current: string; select: (choice: string) => void; disabled?: boolean };
export default function SectionPicker({ label, choices, current, select, disabled }: Props) {
  return <nav className="section-picker" aria-label={label}>
    {choices.map(choice => <button key={choice} type="button" disabled={disabled} aria-pressed={current === choice} onClick={() => select(choice)}>{choice}</button>)}
  </nav>;
}

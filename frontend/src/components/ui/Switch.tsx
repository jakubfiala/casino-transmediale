const Switch = ({ checked, onChange, disabled, label }: { checked: boolean; onChange: () => void; disabled?: boolean; label: string }) => (
  <button
    type='button'
    role='switch'
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    disabled={disabled}
    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-50 ${
      checked ? 'border-yes bg-yes' : 'border-border-strong bg-surface-3'
    }`}
  >
    <span className={`inline-block h-5 w-5 rounded-full bg-canvas transition-transform duration-fast ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
  </button>
);

export default Switch;

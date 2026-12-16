import DatePicker from './DatePicker';

/**
 * Drop-in replacement for <input type="date">. Same props (value, onChange, name, min,
 * max, required, disabled, className, placeholder, id, aria-label); onChange gets an
 * event-like object, so `e.target.value` and `e.target.name` keep working.
 * A hidden field keeps `required` form checks and form data working.
 */
export default function DateInput({
  value, onChange, name, min, max, required, disabled, className = '', placeholder, id,
  'aria-label': ariaLabel, ...rest
}) {
  const v = value ? String(value).slice(0, 10) : '';
  // Width and flex classes size the wrapper; the rest style the field itself.
  const tokens = className.split(/\s+/).filter(Boolean);
  const isOuter = (c) => /^([a-z0-9]+:)*(w-|min-w-|max-w-|flex-1|flex-none|basis-|col-span|row-span|shrink|grow|self-|justify-self|order-)/.test(c);
  const outer = tokens.filter(isOuter).filter((c) => c !== 'w-full').join(' ');
  const inner = tokens.filter((c) => !isOuter(c)).join(' ');
  const emit = (next) => {
    const target = { name, value: next, type: 'date', id };
    onChange?.({ target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
  };
  return (
    <div className={`relative ${outer || 'w-full'}`} {...rest}>
      <DatePicker
        plain
        numeric
        id={id}
        value={v}
        onChange={emit}
        min={min}
        max={max}
        disabled={disabled}
        label={ariaLabel}
        placeholder={placeholder || 'dd/mm/yyyy'}
        triggerClassName={`w-full ${inner} ${inner.includes('bg-') ? '' : 'bg-white'} ${/\bh-\d|\bpy-/.test(inner) ? '' : 'h-10'} ${/\bborder\b/.test(inner) ? '' : 'border border-paper-200 rounded-xl px-3'}`}
      />
      {(required || name) && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          name={name}
          required={required}
          value={v}
          onChange={() => {}}
          className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
        />
      )}
    </div>
  );
}

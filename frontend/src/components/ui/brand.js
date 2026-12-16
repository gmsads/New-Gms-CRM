// Brand colours, measured from the logo (public/logo.png). The logo is one gradient,
// deep indigo (top of the "g") to azure (end of the "s"), with a charcoal tagline.
// Every chart and branded surface takes its colours from here.
export const LOGO = {
  indigo: '#393185',     // "g", top left
  indigoBlue: '#304294',
  royal: '#2559A7',      // "m" and "s": the most common logo colour
  blue: '#1C68B4',
  azure: '#1479C2',      // "s", bottom right
  charcoal: '#2A2928',   // "A New Era..."
};

// The logo gradient, for headers, hero cards and primary buttons (white text passes AA on every stop).
export const LOGO_GRADIENT = 'linear-gradient(135deg, #393185 0%, #2559A7 55%, #1479C2 100%)';
export const LOGO_GRADIENT_SHORT = 'linear-gradient(135deg, #393185, #2559A7)';

// Ordered data (stages, funnels, priority), light to dark along the logo's own hue range.
// Validated: monotone lightness, visible steps, one hue family, light end clears white.
export const RAMP6 = ['#7DB9E8', '#3F95D6', '#1F77C0', '#2459A6', '#2E3F8F', '#2F2A74'];
export const RAMP5 = ['#74B4E6', '#2B8AD0', '#2367B0', '#29489A', '#2A2B78'];

// Unordered categories, in this fixed order. Logo indigo and azure lead; teal, amber,
// brick and lavender keep neighbours apart for colour-blind readers (adjacent ΔE ≥ 14.8).
export const CAT = ['#4A44A6', '#1A9E8F', '#1479C2', '#D99A1E', '#C2544A', '#7A6FD0'];

// Meaning colours stay as they are: good / warning / bad.
export const STATUS = { good: '#23935F', warning: '#D99A1E', bad: '#C2544A', neutral: '#CBD0DD' };

// Single-series charts use the logo's main blue; the "other" bar beside it is a light tint.
export const PRIMARY = LOGO.royal;
export const PRIMARY_SOFT = '#D7E6F5';

// Light text on a ramp step needs a dark label instead (first two steps are light).
export const onRamp = (hex) => (['#7DB9E8', '#74B4E6', '#3F95D6'].includes(hex) ? '#14163A' : '#FFFFFF');

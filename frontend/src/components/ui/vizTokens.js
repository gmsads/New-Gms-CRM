// Chart colors and axis styling shared by every chart.
// Categorical order from the logo palette (components/ui/brand.js), validated for colour-vision deficiency (adjacent ΔE ≥ 14.8).
export const SERIES = ['#2559A7', '#1A9E8F', '#1479C2', '#D99A1E', '#C2544A', '#7A6FD0', '#393185', '#23935F'];

export const STATUS = { good: '#18794D', warning: '#D98A12', critical: '#C42F2F', neutral: '#CBD0DD' };

export const INK = { primary: '#171B2B', secondary: '#616880', grid: '#EEF0F5', axis: '#CBD0DD' };

export const axisTick = { fill: INK.secondary, fontSize: 11, fontWeight: 500 };

export const gridProps = { stroke: INK.grid, vertical: false };


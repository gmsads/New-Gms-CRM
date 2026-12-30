// Matches backend/src/domains/hr/positions.js: IT, digital marketing and video move up by level.
export const LEVELS = [['INTERN', 'Intern'], ['EXECUTIVE', 'Executive'], ['SENIOR', 'Senior'], ['TEAM_LEAD', 'Team lead'], ['MANAGER', 'Manager']];
export const LEVEL_ROLES = ['IT', 'DIGITAL_MARKETING', 'VIDEOGRAPHER'];
const UPPER = { HR: 'HR', IT: 'IT', MD: 'MD', CEO: 'CEO', COO: 'COO', SR: 'Senior', EXEC: 'Executive' };
const words = (role) => String(role || '').split('_').filter(Boolean).map((w) => UPPER[w] || w[0] + w.slice(1).toLowerCase()).join(' ');

/** The job title people read, e.g. "Senior Videographer". */
export const titleOf = ({ role, position } = {}) => {
  if (!LEVEL_ROLES.includes(role) || !LEVELS.some(([k]) => k === position)) return words(role);
  if (role === 'VIDEOGRAPHER') return { INTERN: 'Videographer Intern', EXECUTIVE: 'Videographer', SENIOR: 'Senior Videographer', TEAM_LEAD: 'Video Team Lead', MANAGER: 'Video Manager' }[position];
  const team = words(role);
  return { INTERN: `${team} Intern`, EXECUTIVE: `${team} Executive`, SENIOR: `Senior ${team} Executive`, TEAM_LEAD: `${team} Team Lead`, MANAGER: `${team} Manager` }[position];
};
export const usesLevel = (role) => LEVEL_ROLES.includes(role);
export const isTeamLead = (u) => usesLevel(u?.role) && ['TEAM_LEAD', 'MANAGER'].includes(u?.position);
export const isIntern = (u) => usesLevel(u?.role) && u?.position === 'INTERN';

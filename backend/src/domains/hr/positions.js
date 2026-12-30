/**
 * Who can move up to what.
 * Sales, service, operations and production have a role for each step. IT, digital marketing and
 * video keep one role and move up by position: intern, executive, senior, team lead, manager.
 */
const POSITIONS = ['INTERN', 'EXECUTIVE', 'SENIOR', 'TEAM_LEAD', 'MANAGER'];
const POSITION_ROLES = ['IT', 'DIGITAL_MARKETING', 'VIDEOGRAPHER'];
const NEW_ROLES = ['SR_SALES_EXEC', 'SR_SALES_MANAGER', 'DIGITAL_MARKETING', 'VIDEOGRAPHER'];
const NEW_DEPARTMENTS = ['Digital Marketing', 'Video Production'];
const TOP = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
const MANAGER_ROLES = ['BRANCH_HEAD', 'SR_SALES_MANAGER', 'SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];
const DEPARTMENT_OF = {
  SALES_EXEC: 'Sales', SR_SALES_EXEC: 'Sales', SALES_MANAGER: 'Sales', SR_SALES_MANAGER: 'Sales', FIELD_EXEC: 'Field',
  OPERATION_EXEC: 'Operations', OPERATION_MANAGER: 'Operations', DESIGNER: 'Design & Creative', IT: 'IT', ACCOUNTS: 'Accounts', HR: 'Human Resources',
  DIGITAL_MARKETING: 'Digital Marketing', VIDEOGRAPHER: 'Video Production', BRANCH_HEAD: 'Management', COO: 'Management', CEO: 'Management',
};

const NEXT = {
  AGENT: ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER'], TELE_EXEC: ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER'],
  FIELD_EXEC: ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER'], SALES_EXEC: ['SR_SALES_EXEC', 'SALES_MANAGER'], SR_SALES_EXEC: ['SALES_MANAGER', 'SR_SALES_MANAGER'],
  SALES_MANAGER: ['SR_SALES_MANAGER', 'BRANCH_HEAD'], SR_SALES_MANAGER: ['BRANCH_HEAD'],
  SERVICE_EXEC: ['SERVICE_MANAGER'], SERVICE_MANAGER: ['OPERATION_MANAGER', 'BRANCH_HEAD'],
  PRODUCTION_EXEC: ['PRODUCTION_MANAGER'], PRODUCTION_MANAGER: ['OPERATION_MANAGER', 'BRANCH_HEAD'],
  OPERATION_EXEC: ['OPERATION_MANAGER'], OPERATION_MANAGER: ['BRANCH_HEAD'],
  BRANCH_HEAD: ['COO', 'CEO'], COO: ['CEO'],
};

const UPPER = { HR: 'HR', IT: 'IT', MD: 'MD', CEO: 'CEO', COO: 'COO', SR: 'Senior', EXEC: 'Executive', ADMIN: 'Administrator' };
const roleWords = (role) => String(role || '').split('_').filter(Boolean).map((w) => UPPER[w] || w[0] + w.slice(1).toLowerCase()).join(' ');
/** The job title people read, e.g. "Senior Videographer" or "IT Team Lead". */
const titleOf = (role, position) => {
  if (!POSITION_ROLES.includes(role) || !POSITIONS.includes(position)) return roleWords(role);
  if (role === 'VIDEOGRAPHER') return { INTERN: 'Videographer Intern', EXECUTIVE: 'Videographer', SENIOR: 'Senior Videographer', TEAM_LEAD: 'Video Team Lead', MANAGER: 'Video Manager' }[position];
  const team = roleWords(role);
  return { INTERN: `${team} Intern`, EXECUTIVE: `${team} Executive`, SENIOR: `Senior ${team} Executive`, TEAM_LEAD: `${team} Team Lead`, MANAGER: `${team} Manager` }[position];
};

const usesPosition = (role) => POSITION_ROLES.includes(role);
/** Team leads and managers of the teams that move up by position. */
const isTeamLead = (u) => usesPosition(u?.role) && ['TEAM_LEAD', 'MANAGER'].includes(u?.position);
const isIntern = (u) => usesPosition(u?.role) && u?.position === 'INTERN';
/** People can report to them. */
const leadsPeople = (u) => [...TOP, 'COO', 'HR', ...MANAGER_ROLES].includes(u?.role) || isTeamLead(u);
/** Has a team of their own to look after (Admin, CEO, COO and HR see everyone anyway). */
const runsTeam = (u) => MANAGER_ROLES.includes(u?.role) || isTeamLead(u);

/** The steps up from here. Someone in a position team without a position counts as an executive. */
const nextSteps = ({ role, position }) => {
  if (!usesPosition(role)) return (NEXT[role] || []).map((r) => ({ role: r, position: null }));
  const at = POSITIONS.indexOf(position || 'EXECUTIVE');
  return [...POSITIONS.slice(at + 1).map((p) => ({ role, position: p })), ...(position === 'MANAGER' ? [{ role: 'BRANCH_HEAD', position: null }] : [])];
};

module.exports = { POSITIONS, POSITION_ROLES, NEW_ROLES, NEW_DEPARTMENTS, TOP, MANAGER_ROLES, DEPARTMENT_OF, titleOf, usesPosition, isTeamLead, isIntern, leadsPeople, runsTeam, nextSteps };

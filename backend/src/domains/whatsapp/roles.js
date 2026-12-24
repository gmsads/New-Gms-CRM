// Who works with WhatsApp chats. A chat may only belong to someone who can open it.
const ALL = ['ADMIN', 'MD_CEO', 'MD', 'CEO', 'COO'];
const TEAM = ['BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const OWN = ['SALES_EXEC', 'SR_SALES_EXEC'];
const VENDORS = ['OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];
const SELLERS = [...TEAM, ...OWN];
const WORKING = ['ACTIVE', 'PROBATION'];

module.exports = { ALL, TEAM, OWN, VENDORS, SELLERS, WORKING };

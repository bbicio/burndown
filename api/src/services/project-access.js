const { query } = require('../db/client');
const { isAdminRole } = require('../lib/is-admin');

// Can this user see this project: an admin, its owner, or a user it is shared with.
async function canAccess(userId, role, projectId) {
  if (isAdminRole(role)) return true;
  const { rows } = await query(
    `SELECT 1 FROM projects p
     LEFT JOIN resource_shares rs ON rs.resource_type = 'project' AND rs.resource_id = p.id AND rs.user_id = $1
     WHERE p.id = $2 AND (p.owner_id = $1 OR rs.user_id IS NOT NULL)`,
    [userId, projectId]
  );
  return rows.length > 0;
}

module.exports = { canAccess };

// The target of a POT at a past date, pure. A change belongs to a day by its Europe/Rome day,
// so "within the end of dateIso" is todayInRome(changed_at) <= dateIso.
const { todayInRome } = require('./dates');

function romeDay(value) {
  return todayInRome(new Date(value));
}

// pot { amount, created_at }; history [{ old_value, new_value, changed_at }]; dateIso 'YYYY-MM-DD' or null (Today).
// null when the POT was created after the date.
function potTargetAt(pot, history, dateIso) {
  if (dateIso === null || dateIso === undefined) return pot.amount;
  if (romeDay(pot.created_at) > dateIso) return null;
  const rows = (history || []).slice().sort((a, b) => new Date(a.changed_at) - new Date(b.changed_at));
  let within = null;
  for (const row of rows) {
    if (romeDay(row.changed_at) <= dateIso) within = row;
    else break;
  }
  if (within) return within.new_value;
  const next = rows[0];
  if (next && next.old_value !== null && next.old_value !== undefined) return next.old_value;
  return pot.amount;
}

module.exports = { potTargetAt };

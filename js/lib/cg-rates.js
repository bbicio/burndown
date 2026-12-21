import { readMoneyInput, moneyFormatExample } from './money.js?v=7';

// The cost grid's rate and PTC cells commit their text when the field is left: what the text means.
// `stored`: the amount the cell was opened with (readMoneyInput keeps it when the text is unchanged).
export function commitMoneyCell(text, code, currencies, { stored } = {}) {
  const v = readMoneyInput(text, code, currencies, { stored });
  if (v === null) return { kind: 'empty' };
  if (Number.isNaN(v)) return { kind: 'invalid' };
  return { kind: 'value', value: v };
}

// The Save block shown while `count` cells hold a text that is not an amount; null when none does.
export function invalidCellsMessage(count, code, currencies) {
  if (!count) return null;
  return `Fix the highlighted amounts before saving: enter amounts in ${code}, e.g. ${moneyFormatExample(code, currencies)}.`;
}

// One row of the export's Rate Card sheet. `baseline`: the rate a reset would give the role in the
// version's currency (null when the role is unknown); the custom mark is the role's own flag.
export function rateCardRow(role, baseline) {
  const isCustom = !!role.rateIsCustom;
  return {
    cells: [role.roleCode, role.roleLabel, baseline === null || baseline === undefined ? '—' : baseline, role.rate, isCustom ? '✎ custom' : ''],
    isCustom,
  };
}

if (typeof window !== 'undefined') {
  window.rateCardRow = rateCardRow;
  window.commitMoneyCell = commitMoneyCell;
  window.invalidCellsMessage = invalidCellsMessage;
}

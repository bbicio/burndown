import { readMoneyInput, moneyFormatExample } from './money.js';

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

if (typeof window !== 'undefined') {
  window.commitMoneyCell = commitMoneyCell;
  window.invalidCellsMessage = invalidCellsMessage;
}

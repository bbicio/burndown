import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const page = readFileSync(join(process.cwd(), 'master-pipelines.html'), 'utf8');

describe('the phasing level is gone', () => {
  // Built from parts: the residue grep of the spec (criterion 4) must not match this file.
  const j = (...parts) => parts.join('');
  const read = f => readFileSync(join(process.cwd(), f), 'utf8');
  it('the page has no phasing view, export link or table classes', () => {
    for (const s of [j("level === '", "phasing'"), j('exports/', 'phasing'), j('phasing', 'Entries'), 'mdp-ph-']) expect(page).not.toContain(s);
  });
  it('the page script has no phasing state or wide mode', () => {
    const js = read('js/pages/master-pipelines.js');
    for (const s of ['ensurePhasing', 'phasingMode', j('md-layout', '--wide')]) expect(js).not.toContain(s);
  });
  it('the shared files have no phasing route or wide layout', () => {
    const api = read('js/api.js');
    expect(api).not.toContain(j('/reporting', '/phasing'));
    expect(api).not.toContain(j('project', 'Phasing:'));
    expect(read('css/style.css')).not.toContain(j('md-layout', '--wide'));
  });
});

describe('master-pipelines POT table and year row', () => {
  it('folds E and SIP into the achievement bar, not into columns', () => {
    expect(page).not.toContain('>Expected</th>');
    expect(page).not.toContain('>SIP</th>');
    expect(page).toContain('in SIP / Expected');
    expect(page).toContain('+pot.expected_total');
    expect(page).toContain('+pot.sip_total');
  });

  it('keeps achievement on achieved_total', () => {
    expect(page).toContain('achievement(+pot.achieved_total');
    expect(page).toContain("formatMoney(+pot.committed_total || 0, 'EUR', activeCurrencies)");
    expect(page).toContain("formatMoney(+pot.anticipated_total || 0, 'EUR', activeCurrencies)");
  });

  it('Update target needs a reason', () => {
    const i = page.lastIndexOf('Update target');   // the POT form's button; the pipeline target form (earlier on the page) has its own
    const btn = page.slice(page.lastIndexOf('<button', i), i);
    expect(btn).toContain('potf.note.trim()');
  });

  it('keeps the server error under the row and the row open', () => {
    const fn = page.slice(page.indexOf('async savePot('), page.indexOf('async deletePot('));
    const i = fn.indexOf('this.potf.error = res.message');
    expect(i).toBeGreaterThan(-1);
    const branch = fn.slice(i, i + 200);
    expect(branch).toContain('return');
    expect(branch).not.toContain('this.potf.show = false');
  });

  it('hides the outside-POT note when there is nothing outside', () => {
    expect(page).toContain('v-if="outsideCommitted != null"');
    expect(page).toContain('outsidePotCommitted(');
  });

  it('creates a pipeline hidden', () => {
    const fn = page.slice(page.indexOf('async createPipelineYear('), page.indexOf('async togglePipelineYear('));
    expect(fn).toContain("apiSave('POST', '/pipeline-years', { year, active: false, target })");
  });

  it('disables delete when the year has offers', () => {
    expect(page).toContain(':disabled="!!deleteBlock(py)');
    expect(page).toContain("py.offers > 0) return 'Not available: '");
    expect(page).toContain('Hide it instead.');
  });

  it('toggles with the switch disabled while saving', () => {
    expect(page).toContain('class="md-switch"');
    expect(page).toContain(':disabled="py._toggling"');
  });

  it('has no native dialogs', () => {
    expect(page).not.toMatch(/(^|[^.\w])(confirm|alert)\(/);
  });

  it('keeps the year row achievement on achieved_total', () => {
    expect(page).toContain('achievement(yearTotals[py.year].achieved_total, yearTotals[py.year].pot_total)');
  });
});

describe('savePot on the save contract', () => {
  const whole = page.slice(page.indexOf('async savePot('), page.indexOf('async deletePot('));
  const fn = whole.slice(whole.indexOf('saveAndReload('));

  it('creates through saveAndReload and reloads the POTs', () => {
    expect(fn).toContain("saveAndReload('POST', '/pots', body, () => this.loadPots())");
  });

  it('closes the form on ok before it checks the reload', () => {
    const i = fn.indexOf("res.kind === 'ok'");
    expect(i).toBeGreaterThan(-1);
    const branch = fn.slice(i, i + 400);
    expect(branch.indexOf('this.potf.show = false')).toBeGreaterThan(-1);
    expect(branch.indexOf('this.potf.show = false')).toBeLessThan(branch.indexOf('res.reloaded'));
    expect(branch).toContain('this.globalError = window.SAVED_NOT_RELOADED');
  });

  it('closes the form on an unknown outcome and shows its message', () => {
    const i = fn.indexOf("res.kind === 'unknown'");
    expect(i).toBeGreaterThan(-1);
    const branch = fn.slice(i, i + 400);
    expect(branch).toContain('this.potf.show = false');
    expect(branch).toContain('this.globalError = res.message');
  });

  it('writes the edit with apiSave and adopts the answer', () => {
    expect(whole).toContain("apiSave('PATCH', '/pots/' + this.potf.id, { amount, note: this.potf.note.trim() })");
    expect(whole).toContain('p.amount = res.data.amount');
  });

  it('has no Api.pots write left in the page', () => {
    expect(page).not.toMatch(/Api\.pots\.(create|update|delete)/);
    expect(page).not.toMatch(/Api\.pipelineYears\.(create|toggle|delete)/);
  });
});

describe('POT details drawer', () => {
  const start = page.indexOf('class="mdp-drawer"');
  const drawer = page.slice(page.lastIndexOf('<', start), page.indexOf('<!-- /drawer -->'));

  it('is a Vue template, not a Bootstrap modal filled with innerHTML', () => {
    expect(start).toBeGreaterThan(-1);
    expect(page).not.toContain('id="potDetailsModal"');
    expect(page).not.toContain('openPotDetails');
    expect(page).not.toContain('innerHTML');
    expect(page).toContain('Api.pots.details(');
  });

  it('renders only for a POT of the open year (a stale deep link opens no drawer)', () => {
    expect(page).toContain('<div v-if="drawerView" class="mdp-drawer-wrap">');
    expect(page).toContain("return this.drawerPot ? 'details' : null;");
    expect(page).toContain('resolvePot(this.pots, this.potId)');
  });

  it('closes on the scrim, the close button and Escape', () => {
    expect(page).toContain('@click="onScrimClick"');
    expect(page).toMatch(/onScrimClick\(\) \{[\s\S]{0,160}this\.dismissDrawer\(false\)/);
    expect(drawer).toContain('aria-label="Close" @click="dismissDrawer(true)"');
    expect(page).toMatch(/keydown[\s\S]{0,200}Escape[\s\S]{0,240}dismissDrawer\(false\)/);
    expect(page).toContain("if (r === 'close-drawer' && this.drawerPot) this.closeDrawer();");
  });

  it('writes no literal hex colour and takes stage colours from the tokens', () => {
    expect(drawer).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(drawer).not.toContain('stageBg(');
    expect(drawer).not.toContain('stageColor(');
    expect(drawer).toContain('var(--pipeline-');
  });

  it('shows the original currency only for a non-EUR proposal', () => {
    expect(drawer).toContain("p.currency && p.currency !== 'EUR'");
    expect(drawer).toContain('p.value_original');
  });

  it('opens a proposal in a new tab and lists E and SIP as not counted', () => {
    expect(drawer).toContain('/costgrid.html?cgId=');
    expect(drawer).toContain('target="_blank"');
    expect(drawer).toContain('not counted in the gap');
    expect(drawer).toContain('Only Committed and Anticipated count towards the target.');
    expect(drawer).toContain('No proposals for this target in this year.');
    expect(drawer).toContain('No history yet.');
  });

  it('edits through the row editor', () => {
    expect(drawer).toContain('Edit target');
    expect(page).toContain('editFromDrawer(');
  });
});


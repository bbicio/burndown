// Static guard: master-roles.html ("Roles & rates") panel, delete dialog and responsive layout.
// The rate inputs themselves are pinned by master-roles-rate-input-guard.test.js.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Read as LF: the repo stores LF, a Windows checkout may hand back CRLF (the slices below match on '\n').
const html = fs.readFileSync(path.resolve(__dirname, '..', '..', 'master-roles.html'), 'utf8').replace(/\r\n/g, '\n');
const between = (from, to) => {
  const a = html.indexOf(from);
  expect(a, from).toBeGreaterThan(-1);
  const b = html.indexOf(to, a + from.length);
  expect(b, to).toBeGreaterThan(-1);
  return html.slice(a, b);
};

describe('master-roles panel', () => {
  it('opens with every stored override, inactive currencies included', () => {
    const open = between('openRoleForm(role) {', 'closePanel()');
    expect(open).toContain('Object.entries(role?.rateOverrides || {})');
    expect(open).toContain('window.splitCode(');
  });
  it('saves the composed code and every override, never the team field', () => {
    const save = between('async saveRole()', 'async deleteRole');
    expect(save).toContain('Object.entries(this.rf.overrideTexts)');
    expect(save).toContain("const code  = untouched ? this.rf.origCode.trim() : window.joinCode(this.rf.team, this.rf.roleCode);");
    expect(save).toContain('r.code.toLowerCase() === code.toLowerCase()');
    expect(save).not.toMatch(/team\s*:/);
  });
  it('starts a new role in the last team used, else the first team', () => {
    const open = between('openRoleForm(role) {', 'closePanel()');
    expect(open).toContain("role ? split.team : (this.lastTeam || window.teamOptions(this.roles)[0] || '')");
  });
  it('is a modal dialog: Esc closes it, Tab stays inside, and it closes before the delete dialog opens', () => {
    expect(html).toContain('class="mdr-drawer" role="dialog" aria-modal="true"');
    const keys = between('onPanelKeydown(e) {', 'comboOptions(field)');
    expect(keys).toContain("e.key === 'Escape'");
    expect(keys).toContain("e.key !== 'Tab'");
    const fromPanel = between('deleteFromPanel() {', 'async confirmDelete()');
    expect(fromPanel.indexOf('this.closePanel(')).toBeLessThan(fromPanel.indexOf('this.deleteRole('));
  });
  it('refuses an empty role code also on Enter, and saves against the form it started from', () => {
    const save = between('async saveRole()', 'async deleteRole');
    expect(save).toContain("if (!this.rf.roleCode.trim()) { this.rf.error = 'Role code is required.'; return; }");
    const after = save.slice(save.indexOf('const form = this.rf;'));
    expect(after).not.toMatch(/this.rf.(id|show|error|loading)\b/);
    // the saved row (code included) is the server's answer, not the form's inputs
    expect(save).toContain('const row = this.fromApi(res.data);');
    expect(save).toContain('window.extractTeam(row.code)');
  });
  it('saves through apiSave with the version it opened with, and offers Reload on a conflict or a lost answer', () => {
    const save = between('async saveRole()', 'async deleteRole');
    expect(save).toContain("window.apiSave('PATCH', '/roles/' + form.id, { label, code, hourlyRate: rate, rateOverrides, ...attrs, version: form.version })");
    // a role deleted elsewhere (404) takes the same Reload path, which ends on "This role no longer exists."
    expect(save).toContain("form.reloadable = res.kind === 'conflict' || res.kind === 'unknown' || res.status === 404;");
    expect(between('async confirmDelete()', 'hideDeleteDialog(del) {')).toContain("del.reloadable = res.kind === 'conflict' || res.kind === 'unknown' || res.status === 404;");
    expect(html).toContain('@click="reloadRole">Reload</button>');
    expect(html).toContain('@click="reloadAfterDelete">Reload</button>');
    const reload = between('async reloadRole()', 'async saveRole()');
    expect(reload).toContain("'This role no longer exists.'");
    // one reload at a time, and a failed reload never reopens the panel on the stale version
    expect(reload).toContain('form.loading = true;');
    expect(reload).toContain('const loaded = await this.loadAll();');
    expect(reload).toContain('if (!loaded) { form.error = this.loadError; return; }');
  });
  it('sends an untouched code back as stored, ignores the double-click second click, locks fields while saving', () => {
    expect(between('openRoleForm(role) {', 'closePanel({')).toContain('origCode, origTeam: team, origRole: roleCode,');
    expect(html).toContain('onScrimClick(e) { if (e.detail > 1) return; this.closePanel(); }');
    expect((html.match(/:readonly="rf\.loading"/g) || []).length).toBe(7);
    expect(html).toContain('<select class="mdr-input" aria-labelledby="rfLbl-seniority" v-model="rf.seniority" :disabled="rf.loading">');
  });
  it('does not close or open the delete dialog while a save runs', () => {
    expect(between('closePanel({', 'focusBack(el, roleId)')).toContain('if (this.rf.loading) return;');
    expect(between('deleteFromPanel() {', 'async confirmDelete()')).toContain('if (this.rf.loading) return;');
    for (const cls of ['mdr-dr-close', 'mdr-del-link', 'mdr-cancel']) {
      expect(html, cls).toMatch(new RegExp('class="' + cls + '"[^>]*:disabled="rf\\.loading"'));
    }
  });
  it('returns focus to the opener, else the role row, else + Add', () => {
    const back = between('focusBack(el, roleId) {', 'onPanelKeydown(e)');
    expect(back).toContain('isConnected');
    expect(back).toContain('[data-role-id=');
    expect(back).toContain('.mdr-add');
    expect(html).toContain(':data-role-id="r.id"');
  });
  it('opens a role and toggles a team from the keyboard', () => {
    expect(html).toContain('class="mdr-grp-btn" :aria-expanded="isGroupOpen(g)"');
    expect(html).toContain('class="mdr-role-btn" :data-role-id="r.id" @click.stop="openRoleForm(r)"');
  });
  it('disables the primary while saving or without label and role code', () => {
    expect(html).toContain(':disabled="rf.loading || !rf.label.trim() || !rf.roleCode.trim()"');
  });
});

describe('master-roles role attributes (team assistant cycle 2b)', () => {
  it('one combo method for Team, Department, Discipline and Family', () => {
    expect(html).toContain(`@keydown="onComboKey($event, 'team')"`);
    expect(html).toContain('@keydown="onComboKey($event, a.key)"');
    expect(html).not.toContain('onTeamKey');
  });
  it('shows the description as text, never as markup', () => {
    expect(html).toContain('<textarea class="mdr-input mdr-textarea" v-model="rf.description"');
    expect(html).not.toMatch(/v-html/);
  });
  it('asks before a save moves the other roles of a discipline, and shows ROLE_RULE by the fields', () => {
    const save = between('async saveRole()', 'async deleteRole');
    expect(save).toContain('window.disciplineMoveCount(this.roles, this.rf.id, attrs.discipline, attrs.family)');
    expect(save).toContain("if (res.kind === 'rule' && res.code === 'ROLE_RULE') form.attrError = res.message;");
    expect(html).toContain('id="confirmModal"');
  });
  it('leaves a key pressed inside a modal to the modal (Esc on the move confirmation keeps the panel)', () => {
    // Bootstrap hides the modal (no more .show) before the keydown reaches document: the target decides
    const keys = between('onPanelKeydown(e) {', 'comboOptions(field)');
    expect(keys).toContain("e.target && e.target.closest && e.target.closest('.modal')");
    expect(keys.indexOf(".closest('.modal')")).toBeLessThan(keys.indexOf("e.key === 'Escape'"));
  });
  it('fills the family only when the discipline changed, and says the move in the singular for one role', () => {
    expect(between('fillFamily() {', 'async reloadRole()')).toContain('window.familyToFill(');
    expect(between('confirmMove(count, family) {', 'async deleteRole(role)')).toContain('window.moveMessage(count, family)');
  });
  it('adds the attribute columns, the group row spanning them', () => {
    expect(html).toContain(':colspan="columns.length + visibleAttrCols.length + 3"');
  });
});

describe('master-roles delete dialog', () => {
  it('lives inside the Vue root and states the server rule', () => {
    expect(html.indexOf('id="roleDeleteModal"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="roleDeleteModal"')).toBeLessThan(html.indexOf('</div><!-- #app -->'));
    expect(html).toContain("A role used in a cost grid or assigned to a team resource can't be deleted.");
  });
  it('sends one request and keeps a refusal inside the dialog', () => {
    const body = between('async confirmDelete()', '\n    },\n  },\n})');
    expect(body).toMatch(/^async confirmDelete\(\) \{\s*if \(this\.del\.loading/);
    expect(body).toContain("window.apiSave('DELETE', '/roles/' + role.id, { version: role.version })");
    expect(body).toContain('del.error = res.message');
    expect(body).not.toContain('globalError');
    expect(body).toContain('const del = this.del, role = del.role;');
    expect(body).toContain('this.roles.filter(r => r.id !== role.id)');
    // only the rule refusal blocks a retry
    expect(body).toContain("del.blocked = res.kind === 'error' && res.status === 400 && /^Cannot delete role /.test(res.message);");
    expect(html).toContain(':disabled="del.loading || del.blocked"');
  });
  it('cannot be dismissed while its delete runs', () => {
    expect(html).toContain('data-bs-dismiss="modal" :disabled="del.loading"');
    expect(html).toContain("this._onDelHide = e => { if (this.del.loading) e.preventDefault(); };");
    expect(html).toContain("addEventListener('hide.bs.modal', this._onDelHide)");
  });
  it('closes once shown when the delete succeeds during the fade-in, and announces a refusal', () => {
    expect(html).toContain('else del.closeWhenShown = true;');
    expect(html).toContain("addEventListener('shown.bs.modal', this._onDelShown)");
    expect(html).toContain('class="alert alert-danger alert-sm mt-3 mb-0" role="alert"');
  });
  it('still closes on success: loading ends before hide()', () => {
    const body = between('async confirmDelete()', '\n    },\n  },\n})');
    const ok = body.slice(body.indexOf('this.roles = this.roles.filter('), body.indexOf('hideDeleteDialog(del) {'));
    expect(ok.indexOf('del.loading = false')).toBeGreaterThan(-1);
    expect(ok.indexOf('del.loading = false')).toBeLessThan(ok.indexOf('this.hideDeleteDialog(del)'));
    expect(between('hideDeleteDialog(del) {', 'async reloadAfterDelete()')).toContain('.hide()');
  });
});

describe('master-roles responsive layout', () => {
  it('has the tablet and phone breakpoints', () => {
    expect(html).toContain('@media (max-width: 1279.98px)');
    expect(html).toContain('@media (max-width: 767.98px)');
  });
  it('shows one currency at a time on the phone and keeps Missing rates reachable', () => {
    expect(html).toMatch(/<div class="md-seg"[^>]*>\s*<button v-for="cu in columns"/);
    expect(html).toContain(':aria-pressed="missingOnly"');
  });
});

describe('team assistant alternatives', () => {
  it('has the section with the two selects 0..8 and Save', () => {
    expect(html).toContain('<h2 class="md-card-title">Team assistant alternatives</h2>');
    expect(html).toContain('Alternatives come from roles of the same family with a seniority within this window of the required one.');
    expect(html).toContain('Seniority levels below');
    expect(html).toContain('Seniority levels above');
    expect(html).toMatch(/v-for="n in 9"[^>]*:value="n - 1"/);
  });
  it('saves through apiSave with the version and adopts the answer', () => {
    const save = between('async saveTeamAssistant()', 'reloadTeamAssistant(');
    expect(save).toContain("window.apiSave('PUT', '/app-settings/team-assistant', { seniorityBelow: this.ta.below, seniorityAbove: this.ta.above, version: this.ta.version })");
    expect(save).toContain('this.adoptTeamAssistant(res.data)');
    expect(between('adoptTeamAssistant(s) {', 'async saveTeamAssistant()')).toContain('below: s.seniorityBelow');
  });
  it('a conflict offers Reload', () => {
    const save = between('async saveTeamAssistant()', 'reloadTeamAssistant(');
    expect(save).toContain("res.kind === 'conflict'");
    expect(save).toContain('reloadable');
  });
  it('an answer lost or a missing row offers Reload too, like the role panel', () => {
    const save = between('async saveTeamAssistant()', 'reloadTeamAssistant(');
    expect(save).toContain("this.ta.reloadable = res.kind === 'conflict' || res.kind === 'unknown' || res.status === 404;");
  });
  it('a reload of the roles keeps unsaved window edits, and a failed read of the window does not block the page', () => {
    const load = between('async loadAll()', 'adoptTeamAssistant(s) {');
    expect(load).toContain('if (!this.taDirty) this.adoptTeamAssistant(ta);');
    expect(load).toContain('Api.appSettings.teamAssistant().catch(');
    // the defaults shown after a failed read are not the window in use: offer the retry
    expect(load).toContain('if (ta.error) { this.ta.error = ta.error; this.ta.reloadable = true; }');
  });
  it('the Seniority popover reads the window in use', () => {
    expect(html).not.toContain('taHint');
    expect(html).toContain('{ below: this.ta.origBelow, above: this.ta.origAbove }');
    expect(html).not.toContain('only roles of the same family with a near seniority');
  });
});

describe('master-roles layout', () => {
  it('has a Group by segmented control in the tools row and in the phone bar', () => {
    expect(html).toContain('class="mdr-tools"');
    expect(html).toContain('aria-label="Group by"');
    expect(html).toContain('v-for="f in groupByFields"');
    expect(html).toContain(':aria-pressed="groupBy === f"');
    expect(html).toContain('@click="setGroupBy(f)"');
    expect(html.split('aria-label="Group by"').length - 1).toBe(2);
  });
  it('shows the attribute columns except the grouping field', () => {
    const head = between('<thead>', '</thead>');
    expect(head).toContain('v-for="f in visibleAttrCols"');
    expect(html).toContain("visibleAttrCols() {");
    expect(html).toContain("['discipline', 'family', 'seniority'].filter(f => f !== this.groupBy)");
    expect(html).toContain('visibleAttrCols.length + 3');
  });
  it('lists the discipline on the phone card', () => {
    expect(html).toContain("[r.discipline, r.family, r.seniority ? 'seniority ' + r.seniority : '']");
  });
  it('remembers the choice, tolerating a storage that throws', () => {
    const set = between('setGroupBy(field) {', 'isGroupOpen(g)');
    expect(set).toContain("try { localStorage.setItem('PDash_rolesGroupBy'");
    expect(html).toMatch(/try \{ this\.groupBy = window\.readGroupBy\(localStorage\.getItem\('PDash_rolesGroupBy'\)\); \} catch/);
  });
  it('keys the open and closed groups by the grouping field', () => {
    expect(html).toContain("this.groupBy + ':' + g.key");
    expect(html).not.toContain('closedTeams');
  });
  it('keeps the storage key in core.js', () => {
    const core = fs.readFileSync(path.resolve(__dirname, '..', 'core.js'), 'utf8');
    expect(core).toMatch(/const keep = new Set\([^)]*'PDash_rolesGroupBy'/);
  });
});

describe('master-roles info popovers', () => {
  it('has an info button on each attribute header and each panel label', () => {
    const head = between('<thead>', '</thead>');
    expect(head).toContain('class="mdr-info-btn"');
    expect(head).toContain(":aria-label=\"'About ' + attrLabels[f]\"");
    expect(head).toContain('toggleInfo(f, $event)');
    expect(html).toContain('toggleInfo(a.key, $event)');
    expect(html).toContain("toggleInfo('seniority', $event)");
    expect(html).toContain(':aria-expanded="info.field === a.key"');
    expect(html.split('@click.stop="toggleInfo(').length - 1).toBe(3);
  });
  it('has one popover, fixed, outside the scroll container and interpolated as text', () => {
    const pop = html.indexOf('id="mdrInfoPop"');
    expect(pop).toBeGreaterThan(html.indexOf('</aside>'));
    expect(pop).toBeGreaterThan(html.indexOf('</table>'));
    expect(html.split('id="mdrInfoPop"').length - 1).toBe(1);
    expect(between('id="mdrInfoPop"', '</div>')).toContain('{{ infoText }}');
    expect(html).not.toContain('v-html');
  });
  it('keeps the four texts in js/lib/master-roles.js only', () => {
    const raw = fs.readFileSync(path.resolve(__dirname, '..', '..', 'master-roles.html'), 'utf8') + fs.readFileSync(path.resolve(__dirname, '..', 'pages', 'master-roles.js'), 'utf8');
    for (const t of ['The part of the agency', 'The craft of the role', 'Roles that can stand in for one another', 'From 1 (most junior)']) expect(raw).not.toContain(t);
  });
  it('closes when the context changes', () => {
    expect(between('setGroupBy(field) {', 'groupKey(g)')).toContain('this.closeInfo(');
    expect(between('closePanel({', 'onScrimClick')).toContain('this.closeInfo(');
    expect(html).toContain("this._onInfoKey = e => { if (this.info.field && e.key === 'Escape') { e.stopImmediatePropagation(); this.closeInfo(true); } };");
    expect(html).toContain("document.addEventListener('scroll', this._onInfoClose, true)");
    expect(html).toContain("addEventListener('resize'");
  });
  it('reads the window in use for the Seniority text', () => {
    expect(between('infoText() {', '},')).toContain('attributeInfo(this.info.field');
  });
});

describe('master-roles info popovers: review round 1', () => {
  it('puts no info button inside a <label> (it would take the label from its control)', () => {
    const labels = [...html.matchAll(/<label[\s>][\s\S]*?<\/label>/g)];
    expect(labels.length).toBeGreaterThan(0);
    for (const m of labels) expect(m[0]).not.toContain('mdr-info-btn');
    expect(html).toContain('<span class="mdr-field-label" id="rfLbl-seniority">Seniority</span>');
    expect(html).toContain('<select class="mdr-input" aria-labelledby="rfLbl-seniority"');
  });
  it('sizes the tablet table from the column widths the CSS sets', () => {
    const text = Number(html.match(/\.mdr-attr \{ width: (\d+)px/)[1]);
    const num = Number(html.match(/\.mdr-table \.is-num \{ width: (\d+)px; \}/)[1]);
    const comp = between('attrsWidth() {', '},');
    expect(comp).toContain('* ' + text);
    expect(comp).toContain('? ' + num);
  });
  it('is a tooltip that always exists, described by the open button', () => {
    const pop = between('id="mdrInfoPop"', '>');
    expect(pop).toContain('role="tooltip"');
    expect(pop).toContain('v-show="info.field"');
    expect(html).not.toMatch(/v-if="info\.field" id="mdrInfoPop"/);
    expect(html.split(":aria-describedby=\"info.field === ").length - 1).toBe(3);
  });
});

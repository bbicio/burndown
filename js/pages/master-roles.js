
const ROLE_CONFLICT = 'This role was changed by someone else since you opened it. Reload to see the current values — your edits will be discarded.';

const TA_CONFLICT = 'These settings were changed by someone else since you opened them. Reload to see the current values — your edits will be discarded.';

window.__cfgApp = Vue.createApp({
  data() {
    return {
      ready:        false,
      accessDenied: false,
      loadError:    null,

      roles:    [],

      // List state (memory only)
      query:         '',
      missingOnly:   false,
      groupBy:       'department',   // remembered in localStorage (PDash_rolesGroupBy)
      groupByFields: window.GROUP_BY_FIELDS,
      groupByLabels: window.GROUP_BY_LABELS,
      attrLabels:    window.ATTRIBUTE_LABELS,
      closedGroups:  new Set(),
      info:          { field: null, top: 0, left: 0, placed: false },   // the one open info popover
      phoneCurrency: 'EUR',
      lastTeam:      '',   // team of the last role opened or saved: a new role starts in it

      // Role panel state; the saved code is joinCode(team, roleCode). comboField: the combo whose list is open.
      rf: { show: false, id: null, version: null, title: '', label: '', team: '', roleCode: '', comboField: null, comboIdx: -1,
            department: '', discipline: '', family: '', seniority: '', description: '', attrError: null,
            rateText: '', overrideTexts: {}, stored: {}, error: null, reloadable: false, loading: false },
      // The three text attributes of a role, each a combo of the values in use plus a new one.
      attrFields: [
        { key: 'department', label: 'Department', hint: 'Pick one in use or type a new one' },
        { key: 'discipline', label: 'Discipline', hint: 'A discipline in use brings its family' },
        { key: 'family', label: 'Family', hint: 'Alternatives come from the same family' },
      ],

      // Delete dialog state
      del: { role: null, error: null, blocked: false, reloadable: false, loading: false, closeWhenShown: false },

      // Team assistant alternatives window (GET/PUT /app-settings/team-assistant); orig* = the saved values
      ta: { below: 2, above: 1, version: 0, origBelow: 2, origAbove: 1, saving: false, error: null, reloadable: false },

      currencies:    [],

      // Money helpers for the template (bridged on window by js/lib/money.js)
      formatMoney:      (...a) => window.formatMoney(...a),
      formatMoneyInput: (...a) => window.formatMoneyInput(...a),
      readMoneyInput:   (...a) => window.readMoneyInput(...a),
      currencyInfo:     (...a) => window.currencyInfo(...a),
      // Roles helpers (bridged on window by js/lib/master-roles.js)
      isMissingRate:    (...a) => window.isMissingRate(...a),

    };
  },

  computed: {
    columns() { return window.rateColumns(this.currencies); },
    taDirty() { return this.ta.below !== this.ta.origBelow || this.ta.above !== this.ta.origAbove; },
    infoText() { return window.attributeInfo(this.info.field, { below: this.ta.origBelow, above: this.ta.origAbove }); },
    missingCount() { return this.roles.filter(r => window.isMissingRate(r.rate)).length; },
    // Groups of the roles that pass the search and the Missing rates filter.
    groupedRoles() {
      return window.groupRoles(window.filterRoles(this.roles, { query: this.query, missingOnly: this.missingOnly }), this.groupBy);
    },
    // The attribute columns of the table: the grouping field is the group's name, not a column.
    visibleAttrCols() { return ['discipline', 'family', 'seniority'].filter(f => f !== this.groupBy); },
    // The tablet table's min-width share of these columns: the widths master-roles.html's CSS gives them there.
    attrsWidth() { return (this.visibleAttrCols.filter(f => f !== 'seniority').length * 120 + (this.visibleAttrCols.includes('seniority') ? 80 : 0)) + 'px'; },
    filtering() { return !!this.query.trim() || this.missingOnly; },
    // Preview only: with a team and no role code yet it reads "TEAM - ROLE", as on the board.
    fullCode() {
      const role = this.rf.roleCode.trim() || (this.rf.team.trim() ? 'ROLE' : '');
      return window.joinCode(this.rf.team, role).toUpperCase();
    },
  },

  async created() {
    const user = await initNav('config', { breadcrumbs: [
      { label: 'Home', href: '/pipeline.html' },
      { label: 'Master Data', href: '/master-clients.html' },
      { label: 'Roles & rates' },
    ]});
    if (!user) return;
    try { this.groupBy = window.readGroupBy(localStorage.getItem('PDash_rolesGroupBy')); } catch (e) { /* storage blocked: default */ }
    if (!['admin', 'sysadmin'].includes(user.role)) { this.accessDenied = true; return; }
    await this.loadAll();
    this.ready = true;
  },

  mounted() {
    this._onKeydown = e => this.onPanelKeydown(e);
    // Esc closes the info popover first and goes no further (it would close the panel under it)
    this._onInfoKey = e => { if (this.info.field && e.key === 'Escape') { e.stopImmediatePropagation(); this.closeInfo(true); } };
    document.addEventListener('keydown', this._onInfoKey);
    document.addEventListener('keydown', this._onKeydown);
    // the info popover closes on a click elsewhere, on scroll (the button moves away) and on resize
    this._onInfoPointer = e => { if (this.info.field && !e.target.closest?.('#mdrInfoPop, .mdr-info-btn')) this.closeInfo(); };
    this._onInfoClose = () => { if (this.info.field) this.closeInfo(); };
    document.addEventListener('pointerdown', this._onInfoPointer);
    document.addEventListener('scroll', this._onInfoClose, true);
    window.addEventListener('resize', this._onInfoClose);
    // a dialog opened from code gets no focus return from Bootstrap: give it back to what opened it
    this._onDelHidden = () => { this._delShown = false; this.focusBack(this._delOpener, this.del.role?.id); this._delOpener = null; };
    // Esc, the backdrop and Cancel do not dismiss the dialog while its delete runs
    this._onDelHide = e => { if (this.del.loading) e.preventDefault(); };
    this._onDelShown = () => {
      this._delShown = true;
      if (this.del.closeWhenShown) bootstrap.Modal.getInstance(document.getElementById('roleDeleteModal'))?.hide();
    };
    const delModal = document.getElementById('roleDeleteModal');
    delModal?.addEventListener('hidden.bs.modal', this._onDelHidden);
    delModal?.addEventListener('hide.bs.modal', this._onDelHide);
    delModal?.addEventListener('shown.bs.modal', this._onDelShown);
  },
  beforeUnmount() {
    document.removeEventListener('keydown', this._onInfoKey);
    document.removeEventListener('keydown', this._onKeydown);
    document.removeEventListener('pointerdown', this._onInfoPointer);
    document.removeEventListener('scroll', this._onInfoClose, true);
    window.removeEventListener('resize', this._onInfoClose);
    document.getElementById('roleDeleteModal')?.removeEventListener('hidden.bs.modal', this._onDelHidden);
    document.getElementById('roleDeleteModal')?.removeEventListener('hide.bs.modal', this._onDelHide);
    document.getElementById('roleDeleteModal')?.removeEventListener('shown.bs.modal', this._onDelShown);
  },

  methods: {
    async loadAll() {
      this.loadError = null;
      try {
        const [roles, currencies, ta] = await Promise.all([
          Api.roles.list(),
          Api.currencies.list(),
          // a failed read of the window leaves the roles usable: the section says so instead
          Api.appSettings.teamAssistant().catch(e => ({ error: e.message || 'Failed to load the Team assistant settings.' })),
        ]);
        this.roles    = roles.map(r => this.fromApi(r));
        this.currencies    = currencies;
        // a reload after a role save keeps the window edits not saved yet, and a conflict shown on them
        if (ta.error) { this.ta.error = ta.error; this.ta.reloadable = true; }
        else if (!this.taDirty) this.adoptTeamAssistant(ta);
        return true;
      } catch (e) {
        this.loadError = e.message || 'Failed to load data.';
        return false;
      }
    },
    // ── Team assistant alternatives ──
    // The server's answer (GET or the saved PUT) becomes both the shown and the saved values.
    adoptTeamAssistant(s) {
      this.ta = { ...this.ta, below: s.seniorityBelow, above: s.seniorityAbove, origBelow: s.seniorityBelow, origAbove: s.seniorityAbove,
        version: s.version, error: null, reloadable: false };
    },
    async saveTeamAssistant() {
      if (!this.taDirty || this.ta.saving) return;
      this.ta.saving = true;
      this.ta.error = null;
      try {
        const res = await window.apiSave('PUT', '/app-settings/team-assistant', { seniorityBelow: this.ta.below, seniorityAbove: this.ta.above, version: this.ta.version });
        if (res.kind === 'ok') this.adoptTeamAssistant(res.data);
        else {
          this.ta.error = res.kind === 'conflict' ? TA_CONFLICT : res.message;
          this.ta.reloadable = res.kind === 'conflict' || res.kind === 'unknown' || res.status === 404;
        }
      } finally { this.ta.saving = false; }
    },
    async reloadTeamAssistant() {
      try { this.adoptTeamAssistant(await Api.appSettings.teamAssistant()); }
      catch (e) { this.ta.error = e.message || 'Failed to load the settings.'; }
    },

    // A role as the server answers it (GET /roles row or the saved snapshot) → the row in memory.
    fromApi(r) {
      return { id: r.id, label: r.label, code: r.code, rate: r.hourly_rate || 0, rateOverrides: r.rate_overrides || {}, version: r.version,
        department: r.department || null, discipline: r.discipline || null, family: r.family || null,
        seniority: r.seniority ?? null, description: r.description || null };
    },

    // ── List ──
    setGroupBy(field) {
      this.groupBy = window.readGroupBy(field);
      this.closeInfo();
      try { localStorage.setItem('PDash_rolesGroupBy', this.groupBy); } catch (e) { /* storage blocked: not remembered */ }
    },
    // Opens the group a saved role lands in, whatever the grouping field.
    revealGroup(row) {
      const v = this.groupBy === 'team' ? window.extractTeam(row.code) : row[this.groupBy];
      const k = this.groupBy + ':' + (v === '—' ? '' : String(v ?? '').trim().toLowerCase());
      if (this.closedGroups.has(k)) { const next = new Set(this.closedGroups); next.delete(k); this.closedGroups = next; }
    },
    // ── Info popover: one for the page, opened by a button, placed by infoPopPosition ──
    toggleInfo(field, event) {
      if (this.info.field === field) { this.closeInfo(); return; }
      const btn = event.currentTarget;
      this._infoBtn = btn;
      this.info = { field, top: 0, left: 0, placed: false };
      this.$nextTick(() => {
        const pop = document.getElementById('mdrInfoPop');
        if (!pop || this.info.field !== field) return;
        const a = btn.getBoundingClientRect();
        const p = window.infoPopPosition({ top: a.top, bottom: a.bottom, left: a.left },
          { width: pop.offsetWidth, height: pop.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
        this.info = { field, top: p.top, left: p.left, placed: true };
      });
    },
    closeInfo(returnFocus = false) {
      if (!this.info.field) return;
      this.info = { field: null, top: 0, left: 0, placed: false };
      if (returnFocus) this._infoBtn?.focus();
      this._infoBtn = null;
    },
    groupKey(g) { return this.groupBy + ':' + g.key; },
    isGroupOpen(g) { return this.filtering || !this.closedGroups.has(this.groupKey(g)); },
    toggleGroup(g) {
      if (this.filtering) return;
      const next = new Set(this.closedGroups);
      const k = this.groupKey(g);
      if (next.has(k)) next.delete(k); else next.add(k);
      this.closedGroups = next;
    },
    // Tablet and phone open the panel from the row (the Edit link is hidden there).
    onRowClick(role) {
      if (window.matchMedia('(max-width: 1279.98px)').matches) this.openRoleForm(role);
    },
    // A list amount: no decimals when it is a whole number (150, 150,50); the table's unit is in its header.
    rateText(v, code, { symbol = false } = {}) {
      return window.formatMoney(v, code, this.currencies, { symbol, rounded: Number.isInteger(Number(v)) });
    },
    // A non-EUR cell: the role's own override, else "—" with what a proposal would use.
    rateCell(r, cu) {
      const ov = (r.rateOverrides || {})[cu.code];
      if (ov != null) return { text: this.rateText(ov, cu.code), title: window.formatMoney(ov, cu.code, this.currencies) };
      const v = window.fallbackRate(r, cu);
      return { text: '', title: v == null ? 'No rate' : `≈ ${this.rateText(v, cu.code)} from € × rate` };
    },
    // The phone card's value in the currency picked in the segmented control.
    phoneValue(r) {
      const code = this.phoneCurrency;
      if (code === 'EUR') {
        return window.isMissingRate(r.rate)
          ? { text: 'No rate', missing: true, approx: false }
          : { text: this.rateText(r.rate, 'EUR', { symbol: true }), missing: false, approx: false };
      }
      const cu = this.columns.find(c => c.code === code);
      const ov = (r.rateOverrides || {})[code];
      if (ov != null) return { text: this.rateText(ov, code, { symbol: true }), missing: false, approx: false };
      const v = cu ? window.fallbackRate(r, cu) : null;
      return v == null
        ? { text: 'No rate', missing: true, approx: false }
        : { text: '≈ ' + this.rateText(v, code, { symbol: true }), missing: false, approx: true };
    },

    // Text of a stored amount; keepZero makes a stored 0 reopen as '0' (a missing amount stays '').
    amountText(v, code) {
      if (v == null || v === '') return '';
      return window.formatMoneyInput(v, code, this.currencies, { keepZero: true });
    },

    // ── Panel ──
    openRoleForm(role) {
      if (!this.rf.show) this._opener = document.activeElement;
      const overrideTexts = {};
      const stored = { EUR: role?.rate == null ? null : Number(role.rate) };
      for (const [cur, val] of Object.entries(role?.rateOverrides || {})) { overrideTexts[cur] = this.amountText(val, cur); stored[cur] = val == null ? null : Number(val); }
      const split = window.splitCode(role?.code || '');
      const team = role ? split.team : (this.lastTeam || window.teamOptions(this.roles)[0] || '');
      const roleCode = split.role;
      const origCode = role?.code || '';
      if (role && team) this.lastTeam = team;
      this.rf = {
        show:         true,
        id:           role?.id    || null,
        version:      role?.version ?? null,   // the version the edit starts from, sent back with the save
        title:        role?.label || '',
        label:        role?.label || '',
        team, roleCode,
        // the code as stored and as it opened: untouched, it is sent back unchanged (spacing included)
        origCode, origTeam: team, origRole: roleCode,
        comboField: null, comboIdx: -1,
        department:   role?.department || '',
        discipline:   role?.discipline || '',
        filledFor:    role?.discipline || '',   // the discipline the family was last filled for (fillFamily)
        family:       role?.family || '',
        seniority:    role?.seniority == null ? '' : String(role.seniority),
        description:  role?.description || '',   // shown in a textarea: always text, never markup
        attrError:    null,
        rateText:     this.amountText(role?.rate, 'EUR'),
        overrideTexts,
        // the amounts the form opened with: an untouched field is sent back as the stored value, not re-rounded
        stored,
        error: null, reloadable: false, loading: false,
      };
      this.$nextTick(() => this.$refs.rfLabel?.focus());
    },
    // Not while a save runs: the save resolves against the form it started from.
    closePanel({ restoreFocus = true } = {}) {
      if (this.rf.loading) return;
      this.closeInfo();
      this.rf.show = false;
      const opener = this._opener, roleId = this.rf.id; this._opener = null;
      if (restoreFocus) this.$nextTick(() => this.focusBack(opener, roleId));
    },
    // The second click of the double-click that opened the panel lands on the scrim: not a close.
    onScrimClick(e) { if (e.detail > 1) return; this.closePanel(); },
    // Focus back to what opened the panel or dialog; if Vue re-rendered or removed it, to the role's own
    // button, else to the visible "+ Add".
    focusBack(el, roleId) {
      const visible = n => n && n.isConnected && n.offsetParent !== null;
      if (visible(el) && el !== document.body) { el.focus(); return; }
      const byRole = roleId == null ? [] : [...document.querySelectorAll('[data-role-id="' + roleId + '"]')];
      const target = byRole.find(visible) || [...document.querySelectorAll('.mdr-add')].find(visible);
      target?.focus();
    },
    // Esc closes the panel; Tab stays inside it (it is a modal dialog). The delete dialog never sits above
    // it: the panel closes before that dialog opens.
    onPanelKeydown(e) {
      if (!this.rf.show) return;
      // A key pressed inside a modal (the move confirmation above the panel) is the modal's: Bootstrap has already
      // removed .show on Esc when the event reaches here, so the target decides, not the class.
      if (e.target && e.target.closest && e.target.closest('.modal')) return;
      if (document.querySelector('.modal.show')) return;
      if (e.key === 'Escape') { this.closePanel(); return; }
      if (e.key !== 'Tab') return;
      const drawer = document.querySelector('.mdr-drawer');
      const items = drawer ? [...drawer.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')] : [];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !drawer.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    },
    // ── Combos: Team, Department, Discipline, Family — values in use, filtered by the text typed ──
    comboOptions(field) {
      const all = field === 'team' ? window.teamOptions(this.roles) : window.valueOptions(this.roles, field);
      const q = String(this.rf[field] ?? '').trim().toLowerCase();
      return all.filter(t => !q || t.toLowerCase().includes(q));
    },
    comboShown(field) { return this.rf.comboField === field && this.comboOptions(field).length > 0; },
    openCombo(field) { this.rf.comboField = field; this.rf.comboIdx = -1; },
    closeCombo(field) {
      if (this.rf.comboField === field) this.rf.comboField = null;
      if (field === 'discipline') this.fillFamily();
    },
    onComboKey(e, field) {
      const options = this.comboOptions(field), n = options.length;
      const open = this.rf.comboField === field;
      if (e.key === 'ArrowDown' && n) { e.preventDefault(); this.rf.comboField = field; this.rf.comboIdx = open ? (this.rf.comboIdx + 1) % n : 0; }
      else if (e.key === 'ArrowUp' && n) { e.preventDefault(); this.rf.comboField = field; this.rf.comboIdx = open ? (this.rf.comboIdx - 1 + n) % n : n - 1; }
      else if (e.key === 'Enter' && open && this.rf.comboIdx >= 0) { e.preventDefault(); this.pickCombo(field, options[this.rf.comboIdx]); }
      else if (e.key === 'Escape' && open && n) { e.stopPropagation(); this.rf.comboField = null; }
    },
    pickCombo(field, value) {
      this.rf[field] = value; this.rf.comboField = null; this.rf.comboIdx = -1;
      if (field === 'discipline') this.fillFamily();
    },
    // A new discipline already used by another role brings that role's family; leaving the field with the
    // discipline unchanged keeps a family typed on purpose.
    fillFamily() {
      const family = window.familyToFill(this.roles, this.rf.id, this.rf.discipline, this.rf.filledFor);
      this.rf.filledFor = this.rf.discipline;
      if (family) this.rf.family = family;
    },
    // The € rate typed so far, when it can be converted (a positive amount and a currency with a rate).
    typedEur(cu) {
      const eur = window.readMoneyInput(this.rf.rateText, 'EUR', this.currencies, { stored: this.rf.stored['EUR'] });
      return typeof eur === 'number' && eur > 0 && Number(cu.current_rate) > 0 ? eur : null;
    },
    overridePlaceholder(cu) {
      const eur = this.typedEur(cu);
      return eur == null ? 'Optional' : '≈ ' + window.formatMoneyInput(eur * cu.current_rate, cu.code, this.currencies);
    },
    overrideHint(cu) {
      if ((this.rf.overrideTexts[cu.code] ?? '').trim()) return `Used as is in ${cu.code} proposals`;
      return this.typedEur(cu) == null ? 'Optional' : `Empty: € rate × ${Number(cu.current_rate)}`;
    },

    // code 'EUR' is the base rate; any other code is that currency's override.
    getMoneyText(code) { return code === 'EUR' ? this.rf.rateText : (this.rf.overrideTexts[code] ?? ''); },
    setMoneyText(code, t) { if (code === 'EUR') this.rf.rateText = t; else this.rf.overrideTexts[code] = t; },

    // Focus shows the unformatted amount, blur the formatted one; blank or invalid text stays as typed.
    onMoneyFocus(code) {
      const text = this.getMoneyText(code);
      const v = window.readMoneyInput(text, code, this.currencies, { stored: this.rf.stored[code] });
      if (typeof v !== 'number' || Number.isNaN(v)) return;
      this.setMoneyText(code, window.formatMoneyInput(v, code, this.currencies, { keepZero: true }));
    },
    onMoneyBlur(code) {
      const v = window.readMoneyInput(this.getMoneyText(code), code, this.currencies, { stored: this.rf.stored[code] });
      if (typeof v !== 'number' || Number.isNaN(v)) return;
      this.setMoneyText(code, window.formatMoney(v, code, this.currencies));
    },

    // Reload after a conflict or a lost answer: the server's values replace the edits.
    async reloadRole() {
      if (this.rf.loading) return;
      const form = this.rf, id = form.id;
      form.loading = true;   // one reload at a time; Save, Cancel and Reload wait for it
      const loaded = await this.loadAll();
      form.loading = false;
      if (this.rf !== form) return;
      if (!loaded) { form.error = this.loadError; return; }
      const role = id && this.roles.find(r => r.id === id);
      if (role) { this.openRoleForm(role); return; }
      this.closePanel();
      // a new role's lost answer: the reloaded list shows whether it was saved
      if (id) window.showInfo('This role no longer exists.');
    },

    async saveRole() {
      if (this.rf.loading) return;
      const label = this.rf.label.trim();
      const untouched = this.rf.id && this.rf.team === this.rf.origTeam && this.rf.roleCode === this.rf.origRole;
      const code  = untouched ? this.rf.origCode.trim() : window.joinCode(this.rf.team, this.rf.roleCode);
      this.rf.error = null;
      const badAmount = c => `Enter a valid amount in ${c}, e.g. ${window.moneyFormatExample(c, this.currencies)}.`;

      if (!label) { this.rf.error = 'Label is required.'; return; }
      if (!code)  { this.rf.error = 'Code is required.'; return; }
      if (!this.rf.roleCode.trim()) { this.rf.error = 'Role code is required.'; return; }
      const rate = window.readMoneyInput(this.rf.rateText, 'EUR', this.currencies, { stored: this.rf.stored['EUR'] });
      if (rate === null) { this.rf.error = 'Default rate is required.'; return; }
      if (Number.isNaN(rate)) { this.rf.error = badAmount('EUR'); return; }
      // Every stored override is sent back, those of currencies now inactive (no input) included.
      const rateOverrides = {};
      for (const [cur, text] of Object.entries(this.rf.overrideTexts)) {
        const v = window.readMoneyInput(text, cur, this.currencies, { stored: this.rf.stored[cur] });
        if (v === null) continue;
        if (Number.isNaN(v)) { this.rf.error = badAmount(cur); return; }
        rateOverrides[cur] = v;
      }

      const dup = this.roles.find(r => r.code.toLowerCase() === code.toLowerCase() && r.id !== this.rf.id);
      if (dup) { this.rf.error = `Code "${code}" is already used by role "${dup.label}".`; return; }

      this.rf.attrError = window.roleAttributesError(this.rf);
      if (this.rf.attrError) return;
      const attrs = {
        department: this.rf.department.trim(), discipline: this.rf.discipline.trim(), family: this.rf.family.trim(),
        seniority: this.rf.seniority === '' ? null : Number(this.rf.seniority), description: this.rf.description.trim(),
      };
      // A discipline has one family: saving moves its other roles to this family, after a confirmation.
      const moves = window.disciplineMoveCount(this.roles, this.rf.id, attrs.discipline, attrs.family);
      if (moves > 0 && !(await this.confirmMove(moves, attrs.family))) return;

      const form = this.rf;
      if (form.loading) return;
      form.loading = true;
      form.reloadable = false;
      try {
        const res = form.id
          ? await window.apiSave('PATCH', '/roles/' + form.id, { label, code, hourlyRate: rate, rateOverrides, ...attrs, version: form.version })
          : await window.apiSave('POST', '/roles', { label, code, hourlyRate: rate, rateOverrides, ...attrs });
        if (res.kind !== 'ok') {
          if (res.kind === 'rule' && res.code === 'ROLE_RULE') form.attrError = res.message;
          else form.error = res.kind === 'conflict' ? ROLE_CONFLICT : res.message;
          form.reloadable = res.kind === 'conflict' || res.kind === 'unknown' || res.status === 404;
          if (this.rf === form) this.$nextTick(() => this.$refs.rfLabel?.focus());
          return;
        }
        // the moved roles have a new family and version: read them again before anyone edits them
        if ((res.data.moved || []).length) await this.loadAll();
        // the row is the server's answer, not the form's inputs
        const row = this.fromApi(res.data);
        const i = this.roles.findIndex(r => r.id === row.id);
        if (i >= 0) this.roles.splice(i, 1, row); else this.roles.push(row);
        form.id = row.id;   // lets focusBack fall back to the new role's button if the opener is gone
        // open the role's group, keep search and filter
        const team = window.extractTeam(row.code);
        if (form.team.trim()) this.lastTeam = team;
        this.revealGroup(row);
        form.loading = false;
        if (this.rf === form) this.closePanel();
      } finally {
        form.loading = false;
      }
    },

    confirmMove(count, family) {
      return new Promise(resolve => window.showConfirm(
        window.moveMessage(count, family),
        () => resolve(true), () => resolve(false), 'Move the discipline'));
    },

    // ── Delete ──
    async deleteRole(role) {
      if (!this._delOpener) this._delOpener = document.activeElement;
      this.del = { role, error: null, blocked: false, reloadable: false, loading: false, closeWhenShown: false };
      await this.$nextTick();
      bootstrap.Modal.getOrCreateInstance(document.getElementById('roleDeleteModal')).show();
    },
    deleteFromPanel() {
      if (this.rf.loading) return;   // a running save first: never a dialog above an open panel
      const role = this.roles.find(r => r.id === this.rf.id);
      this._delOpener = this._opener;   // focus goes back to what opened the panel
      this.closePanel({ restoreFocus: false });
      if (role) this.deleteRole(role);
    },
    // A 400 from the server (role used in a cost grid / assigned to a team resource) stays in the dialog.
    // Only the rule refusal disables Delete; a timeout or a server error leaves it to retry.
    async confirmDelete() {
      if (this.del.loading || !this.del.role) return;
      const del = this.del, role = del.role;
      del.loading = true;
      del.error = null;
      del.reloadable = false;
      try {
        const res = await window.apiSave('DELETE', '/roles/' + role.id, { version: role.version });
        if (res.kind !== 'ok') {
          del.error = res.message;
          del.blocked = res.kind === 'error' && res.status === 400 && /^Cannot delete role /.test(res.message);
          del.reloadable = res.kind === 'conflict' || res.kind === 'unknown' || res.status === 404;
          // the clicked Delete is now disabled: keep focus (and Esc) inside the dialog
          if (this.del === del) this.$nextTick(() => document.querySelector('#roleDeleteModal .mdr-cancel')?.focus());
          return;
        }
        this.roles = this.roles.filter(r => r.id !== role.id);
        del.loading = false;   // before hide(): the hide.bs.modal guard refuses while a delete runs
        if (this.del === del) this.hideDeleteDialog(del);
      } finally {
        del.loading = false;
      }
    },
    hideDeleteDialog(del) {
      if (this._delShown) bootstrap.Modal.getInstance(document.getElementById('roleDeleteModal'))?.hide();
      else del.closeWhenShown = true;
    },
    // Reload from the delete dialog: the list is read again and the dialog closes.
    async reloadAfterDelete() {
      const del = this.del;
      if (del.loading) return;
      await this.loadAll();
      if (this.del === del) this.hideDeleteDialog(del);
    },
  },
}).component('ph-icon', window.PhIcon).mount('#app');

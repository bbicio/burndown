
  // Pipeline reporting (admin only): shell, page head, data loading and the general states. The Overview body
  // (Compare with, tiles, stage bar, Movements) renders from this state; see the slot in pipeline-reporting.html.
  // Detail: docs/pages/pipeline-reporting.md.

  const FALLBACK_CURRENCIES = [{ code: 'EUR', symbol: '€', locale: 'it-IT', name: 'Euro', active: true }];

  Vue.createApp({
    data() {
      const url = window.parseReportingUrl(window.location.search);
      const currentYear = new Date().getFullYear();
      return {
        ready: false,            // the years list is in: the header controls are enabled
        loading: true,           // a selection is being loaded: skeletons in the body
        error: null,             // set when a request failed: banner with Retry, no numbers
        years: [],               // Api.pipelineYears.list()
        snapshots: [],           // snapshots of state.year, newest first
        failedMonthEnd: null,
        currencies: [],
        currentYear,
        state: { year: url.year !== null ? url.year : currentYear, asOf: 'today', compare: null, reading: 'total', tab: 'overview' },
        now: null,               // reading at state.asOf
        then: null,              // reading at state.compare, or null
        nowDeals: null,          // deals at state.asOf
        thenDeals: null,         // deals at state.compare, or null
        todayIso: null,          // the date of the live reading, once one has been loaded
        openMenu: null,          // 'year' | 'asof' | 'compare' | null
        expanded: {},            // Movements rows opened, by row key
      };
    },

    computed: {
      controlsDisabled() { return !this.ready; },
      yearRows() {
        return this.years.slice().sort((a, b) => b.year - a.year).map(py => ({
          year: py.year, pill: window.yearPill(py, this.currentYear), offers: window.offersLabel(py),
        }));
      },
      selectedYearRow() { return this.yearRows.find(r => r.year === this.state.year) || null; },
      asOfSnapshot() { return this.state.asOf === 'today' ? null : this.snapshots.find(s => s.id === this.state.asOf) || null; },
      readOnly() { return this.state.asOf !== 'today'; },
      asOfDateText() {
        const iso = this.asOfSnapshot ? this.asOfSnapshot.asOf : this.todayIso;
        return iso ? window.formatDayText(iso) : '';
      },
      asOfButtonText() { return this.state.asOf === 'today' ? 'Today' : this.asOfDateText; },
      todayLabel() { return this.todayIso ? 'Today · ' + window.formatDayText(this.todayIso) : 'Today'; },
      subtitle() {
        return 'Pipeline ' + this.state.year + (this.asOfDateText ? ' · as of ' + this.asOfDateText : '') + (this.readOnly ? ' · read only' : '');
      },

      // ── Overview ──
      readingName() { return this.state.reading === 'weighted' ? 'Weighted' : 'Total'; },
      readingWord() { return this.state.reading === 'weighted' ? 'weighted' : 'total'; },
      barSubtitle() {
        return this.state.reading === 'weighted'
          ? 'Each stage total × its weight, against the pipeline target'
          : 'Total amount by stage, against the pipeline target';
      },
      compareDefaultId() { return window.defaultCompare(this.snapshots, this.state.asOf); },
      compareOptions() {
        const def = this.compareDefaultId;
        return window.compareCandidates(this.snapshots, this.state.asOf).map(s => ({
          id: s.id, kind: s.kind,
          text: this.snapshotLabel(s) + (s.id === def && s.kind === 'month_end' ? ' · month-end before' : ''),
        }));
      },
      compareButtonText() {
        const o = this.compareOptions.find(x => x.id === this.state.compare);
        return o ? o.text : 'Select a snapshot';
      },
      tilesModel() {
        return window.buildTiles({ now: this.now, then: this.then, reading: this.state.reading, currencies: this.currencies });
      },
      bar() { return window.buildStageBar(this.now, this.state.reading, this.currencies); },
      targetFull() {
        return this.now.target ? 'Pipeline target ' + this.money(this.now.target.amount) : '';
      },
      movements() {
        if (!this.then || !this.thenDeals || !this.nowDeals) return null;
        return window.classifyMovements(this.thenDeals.deals, this.nowDeals.deals);
      },
      thenDateText() { return this.then ? window.formatDayText(this.then.asOf) : ''; },
      nowDateText() { return window.formatDayText(this.now.asOf); },
      movementsEmptyText() {
        if (this.bar.empty) return 'No deals yet, so nothing has moved.';
        if (this.readOnly && this.snapshots.length === 1) {
          return window.formatDayText(this.snapshots[0].asOf) + ' is the only snapshot of this pipeline: there is nothing earlier to compare it with.';
        }
        return 'Movements appear once there is an earlier snapshot to compare with.';
      },
      weightsDiffer() {
        if (!this.then) return false;
        return ['sip', 'expected', 'anticipated', 'committed'].some(k => this.now.weights[k] !== this.then.weights[k]);
      },
      weightedNote() {
        const w = this.now.weights;
        return this.weightsDiffer
          ? 'weights differ between these dates; each date keeps its own weights'
          : 'weights ' + [w.sip, w.expected, w.anticipated, w.committed].join(' · ') + ' on both dates; not split by deal';
      },
      weightedDelta() { return Math.round((this.now.weighted - this.then.weighted) * 100) / 100; },
    },

    async created() {
      // Module-level state that is not reactive: the request counter, the caches, the last URL asked for.
      this._counter = window.createRequestCounter();
      this._snapshotCache = new Map();   // year -> { snapshots, failedMonthEnd }
      this._readingCache = new Map();    // `${year}|${asOf}` -> { reading, deals }
      this._userReading = null;          // the Total / Weighted choice made on this page
      this._lastUrl = window.parseReportingUrl(window.location.search);

      const user = await initNav('pipelinereporting', { breadcrumbs: [
        { label: 'Home', href: '/pipeline.html' },
        { label: 'Pipeline reporting' },
      ]});
      if (!user) return;
      if (!['admin', 'sysadmin'].includes(user.role)) { window.location.href = '/pipeline.html'; return; }

      this._onDocClick = e => { if (this.openMenu && !(e.target.closest && e.target.closest('.pr-menu'))) this.openMenu = null; };
      this._onKeydown = e => { if (e.key === 'Escape' && this.openMenu) { e.preventDefault(); this.closeMenu(true); } };
      document.addEventListener('click', this._onDocClick);
      document.addEventListener('keydown', this._onKeydown);

      await this.load(this._lastUrl);
    },

    beforeUnmount() {
      document.removeEventListener('click', this._onDocClick);
      document.removeEventListener('keydown', this._onKeydown);
    },

    methods: {
      snapshotLabel(s) { return window.formatDayText(s.asOf) + (s.label ? ' · ' + s.label : ''); },

      async fetchCurrencies() {
        let list = FALLBACK_CURRENCIES;
        try {
          const active = await Api.currencies.active();
          if (Array.isArray(active) && active.length) list = active;
        } catch { /* EUR with the it-IT locale is the fallback */ }
        window.__currencies = list;
        return list;
      },

      async getSnapshots(year) {
        if (!this._snapshotCache.has(year)) this._snapshotCache.set(year, await Api.pipelineReporting.snapshots(year));
        return this._snapshotCache.get(year);
      },

      // One reading and its deals, from the memory cache when the (year, asOf) pair was loaded before.
      // A failed request is not cached, so Retry asks again only for what failed.
      async getReading(year, asOf) {
        const key = year + '|' + asOf;
        if (!this._readingCache.has(key)) {
          const [reading, deals] = await Promise.all([
            Api.pipelineReporting.reading(year, asOf), Api.pipelineReporting.deals(year, asOf),
          ]);
          this._readingCache.set(key, { reading, deals });
        }
        return this._readingCache.get(key);
      },

      syncUrl() {
        history.replaceState(null, '', window.reportingSearch(this.state, this.snapshots));
      },

      // Loads everything the state needs for `url` ({ year, asOf, compare, reading, tab } as parsed from a query
      // string; null/omitted values mean the default). Of overlapping calls only the latest one shows its data.
      async load(url) {
        const token = this._counter.next();
        const latest = () => this._counter.isLatest(token);
        this._lastUrl = url;
        this.loading = true;
        this.error = null;
        this.now = this.then = this.nowDeals = this.thenDeals = null;
        this.expanded = {};
        try {
          const stored = window.readStoredPipelineYear();
          const guess = url.year !== null && url.year !== undefined ? url.year : (stored !== null ? stored : this.currentYear);
          // the snapshots of the guessed year load beside the years list; a wrong guess is asked again below
          const guessed = this.getSnapshots(guess).then(r => ({ ok: true, r }), e => ({ ok: false, e }));
          const [years, currencies] = await Promise.all([
            this.years.length ? this.years : Api.pipelineYears.list(),
            this.currencies.length ? this.currencies : this.fetchCurrencies(),
          ]);
          if (!latest()) return;
          const yearNumbers = years.map(y => y.year);
          const year = window.resolvePipelineYear({ urlYear: url.year, storedYear: stored, availableYears: yearNumbers, currentYear: this.currentYear });
          let snapRes;
          if (year === guess) {
            const g = await guessed;
            if (!g.ok) throw g.e;
            snapRes = g.r;
          } else {
            snapRes = await this.getSnapshots(year);
          }
          if (!latest()) return;
          const state = window.resolveReportingState({
            url: { ...url, year, reading: this._userReading || url.reading },
            years: yearNumbers, snapshots: snapRes.snapshots, storedYear: stored, currentYear: this.currentYear,
          });
          this.years = years;
          this.currencies = currencies;
          this.snapshots = snapRes.snapshots;
          this.failedMonthEnd = snapRes.failedMonthEnd;
          this.state = state;
          this.ready = true;
          this.syncUrl();

          const [nowR, thenR] = await Promise.all([
            this.getReading(state.year, state.asOf),
            state.compare ? this.getReading(state.year, state.compare) : null,
          ]);
          if (!latest()) return;
          this.now = nowR.reading;
          this.nowDeals = nowR.deals;
          this.then = thenR ? thenR.reading : null;
          this.thenDeals = thenR ? thenR.deals : null;
          if (state.asOf === 'today' && nowR.reading.asOf) this.todayIso = nowR.reading.asOf;
          this.loading = false;
        } catch (e) {
          if (!latest()) return;
          this.error = e;
          this.loading = false;
        }
      },

      retry() { return this.load(this._lastUrl); },

      selectYear(year) {
        this.closeMenu(true);
        if (year === this.state.year) return;
        window.storePipelineYear(year);
        this.snapshots = [];
        this.state = { ...this.state, year, asOf: 'today', compare: null };
        return this.load({ year, asOf: null, compare: null, reading: this.state.reading, tab: null });
      },
      selectAsOf(asOf) {
        this.closeMenu(true);
        if (asOf === this.state.asOf) return;
        this.state = { ...this.state, asOf, compare: null };
        return this.load({ year: this.state.year, asOf: asOf === 'today' ? null : asOf, compare: null, reading: this.state.reading, tab: null });
      },
      selectCompare(compare) {
        this.closeMenu(true);
        if (compare === this.state.compare) return;
        this.state = { ...this.state, compare };
        return this.load({ year: this.state.year, asOf: this.state.asOf === 'today' ? null : this.state.asOf, compare, reading: this.state.reading, tab: null });
      },
      backToToday() { return this.selectAsOf('today'); },
      // Total / Weighted changes what is shown, not what is loaded: no request.
      setReading(reading) {
        this._userReading = reading;
        this.state = { ...this.state, reading };
        this.syncUrl();
      },

      // ── Overview helpers ──
      money(v) { return window.formatMoney(v, 'EUR', this.currencies, { rounded: true }); },
      // A signed amount: "+ € 1.000" / "− € 1.000" (U+2212); "—" at zero.
      signed(d) {
        if (Math.round(Math.abs(d || 0)) === 0) return '—';
        return (d > 0 ? '+ ' : '− ') + this.money(Math.abs(d));
      },
      deltaTone(d) { return Math.round(Math.abs(d || 0)) === 0 ? 'is-zero' : d > 0 ? 'is-up' : 'is-down'; },
      stageClass(stage) { return stage ? 'is-' + stage.toLowerCase() : 'is-none'; },
      isExpanded(row) { return row.count > 0 && !!this.expanded[row.key]; },
      toggleRow(row) {
        if (row.count === 0) return;
        this.expanded = { ...this.expanded, [row.key]: !this.expanded[row.key] };
      },

      // ── header menus ──
      toggleMenu(name) {
        if (this.openMenu === name) { this.closeMenu(true); return; }
        this.openMenu = name;
        this.$nextTick(() => {
          const box = this.$el.querySelector('.pr-listbox');
          const target = box && (box.querySelector('.pr-option.is-selected') || box.querySelector('.pr-option'));
          if (target) target.focus();
        });
      },
      closeMenu(focusButton) {
        const name = this.openMenu;
        this.openMenu = null;
        if (focusButton && name) {
          this.$nextTick(() => {
            const btn = name === 'year' ? this.$refs.yearBtn : name === 'compare' ? this.$refs.compareBtn : this.$refs.asOfBtn;
            if (btn) btn.focus();
          });
        }
      },
      onListKeydown(e) {
        const keys = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last' };
        if (!(e.key in keys)) return;
        e.preventDefault();
        const opts = [...e.currentTarget.querySelectorAll('.pr-option')];
        const at = opts.indexOf(document.activeElement);
        const step = keys[e.key];
        const next = step === 'first' ? 0 : step === 'last' ? opts.length - 1 : Math.min(opts.length - 1, Math.max(0, at + step));
        if (opts[next]) opts[next].focus();
      },
    },
  }).component('ph-icon', window.PhIcon).mount('#app');

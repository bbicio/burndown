
  // Pipeline reporting (admin only): shell, page head, data loading and the general states. The Overview body
  // (Compare with, tiles, stage bar, Movements) renders from this state; see the slot in pipeline-reporting.html.
  // Detail: docs/pages/pipeline-reporting.md.

  const FALLBACK_CURRENCIES = [{ code: 'EUR', symbol: '€', locale: 'it-IT', name: 'Euro', active: true }];
  const FAILED_ERROR_MAX = 160;   // the banner shows this many characters of the recorded error; the title has all of it
  const TAB_ORDER = ['overview', 'clients', 'phasing', 'snapshots'];
  const TAB_SELECTABLE = ['overview', 'clients', 'phasing', 'snapshots'];
  const PH_STAGES = ['SIP', 'Expected', 'Anticipated', 'Committed'];   // the Phasing chips: Canceled never enters the tab
  const NO_CLIENT_FILTERS = () => ({ stages: [], ownerId: null, currency: null });

  const POPOVER_WIDTH = 240;       // px, as .pr-evo-pop in the stylesheet
  const SVP_POPOVER_WIDTH = 340;   // px, as .pr-svp-pop in the stylesheet
  const SVP_POPOVER_HEIGHT = 110;  // px, the Sold vs planned popover's estimate (heading + three rows)
  const POPOVER_HEIGHT = 200;    // px, an upper estimate used only to keep it inside the card
  const POPOVER_MARGIN = 8;        // px kept free between the popover and the card edges
  const PHONE_QUERY = '(max-width: 767.98px)';   // the same breakpoint as the stylesheet's phone block

  // Movements over the year: the sort and Stage filter choices (their keys are those of js/lib/pipeline-year-grid.js).
  const GRID_SORTS = [
    { key: 'stage', label: 'Current stage' }, { key: 'fee', label: 'Fee' },
    { key: 'months', label: 'Months in stage' }, { key: 'name', label: 'Name' },
  ];
  const GRID_STAGES = [
    { key: 'SIP', label: 'SIP' }, { key: 'Expected', label: 'Expected' }, { key: 'Anticipated', label: 'Anticipated' },
    { key: 'Committed', label: 'Committed' }, { key: 'Canceled', label: 'Lost' }, { key: 'left', label: 'Left the year' },
  ];
  const GRID_NO_STAGE = '_none';   // gridStages when every box is unticked: matches no deal ([] means all)

  // The year of today as the server reads it (Europe/Rome, from the live reading's date), for the Over the year sentences only.
  function todayYearOf(ctx) {
    const y = ctx.todayIso ? Number(String(ctx.todayIso).slice(0, 4)) : NaN;
    return Number.isFinite(y) ? y : ctx.currentYear;
  }

  // The detail text of the series item with this id, or null.
  function detailText(ctx, id) {
    if (!id) return null;
    const item = ctx.findEvoItem(id);
    return item ? window.columnDetail(item, { reading: ctx.state.reading, mix: ctx.state.evo.mix, currencies: ctx.currencies }) : null;
  }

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
        state: {
          year: url.year !== null ? url.year : currentYear, asOf: 'today', compare: null, reading: 'total', tab: 'overview', phk: 'proposal', amt: 'eur', phc: 'forecast', phm: 'cumulative',
          cview: 'pot',            // the Clients tab's view: 'pot' (By client) | 'owner' (By owner)
          evo: { view: 'stacked', mix: false, onRequest: false, lost: false },   // the Evolution card's view and options
          mov: url.mov === 'year' ? 'year' : 'between',   // the Movements card's view: 'between' | 'year'
        },
        yearGrid: { year: null, loading: false, error: null, data: null },   // Movements over the year: the grid of `year`
        gridSort: 'stage',       // sort and filters of the year grid; not in the URL
        gridStages: [],          // [] = every stage and "Left the year"
        gridClient: null,        // null = all clients
        pinnedDetail: null,      // the month or on-request snapshot whose detail is pinned (id, or null); drawn by the detail region
        svpHover: null,          // the Sold vs planned tooltip: { month, left, top } of the hovered or focused month area, or null
        hoverDetail: null,      // the popover: { id, left, top } of the hovered or focused chart shape, or null
        phone: false,            // below 768px: the detail is a bottom sheet and there is no popover
        now: null,               // reading at state.asOf
        then: null,              // reading at state.compare, or null
        nowDeals: null,          // deals at state.asOf
        thenDeals: null,         // deals at state.compare, or null
        todayIso: null,          // the date of the live reading, once one has been loaded
        openMenu: null,          // 'year' | 'asof' | 'compare' | 'gsort' | 'gclient' | null
        expanded: {},            // Movements rows opened, by row key
        clientsPots: null,       // Clients tab: the answer of Api.pipelineReporting.pots for clientsKey, or null
        clientsKey: null,        // `${year}|${asOf}` of clientsPots
        clientsLoading: false,   // the POTs are being read
        clientsError: null,      // set when the read failed: banner with Retry, no numbers
        clientFilters: { stages: [], ownerId: null, currency: null },   // Stage / Owner / Currency of the Clients tab; reset by a year change
        clExpanded: {},          // Clients rows opened, by key (see clId / clientKey)
        targets: {},             // target history by year number, newest first (Api.pipelineYears.targets)
        statusMessage: '',       // the role="status" line above the body; cleared by every selection
        retrying: false,         // the failed month-end Retry is in flight
        retryMessage: '',        // the refusal shown under the failed month-end banner
        todayReading: null,      // the live reading, always (the chart's Today column) beside `now` at As of
        phChartWidth: 0,         // the Forecast card's measured width (0: not measured yet), see phChartHeight
        chartWidth: 0,          // the evolution chart's measured width (0: not measured yet), see box()
        snapModal: { open: false, label: '', sending: false, error: '', unknown: false },   // Take snapshot (PR-14)
        drawer: { open: false, loading: false, error: '', costGridId: null, answer: null },   // deal history (PR-13)
        potDrawer: { open: false, potId: null },   // POT details (Clients tab); one drawer is open at a time
        phasing: { cache: {}, loading: false, error: null },   // Phasing tab: the readings by `year|asOf|kind`, the read in flight, its failure
        svp: { loading: false, error: null },   // Sold vs planned: the read of the kind the tab did not ask for, its failure (shown inside the card)
        phFilter: { stages: [], clientId: '', potId: '' },     // Phasing filters; never in the URL, reset by a year or As of change
        phFiltersOpen: false,    // tablet: the filter row of the Phasing toolbar is open
        phSheet: null,           // phone: the open bottom sheet, null | 'filters' | 'undated' | { month }
        phUndatedOpen: false,    // the "deals without dates" popover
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

      // ── Snapshots tab, Target history, failed month-end banner ──
      snapshotRows() { return window.buildSnapshotRows(this.snapshots, this.failedMonthEnd, this.currencies); },
      targetRevisions() { return this.targets[this.state.year] || []; },
      failedDayText() { return this.failedMonthEnd ? window.formatDayText(this.failedMonthEnd.asOf) : ''; },
      failedDayShort() { return this.failedDayText.replace(/, \d{4}$/, ''); },
      // "Dec 1, 00:05": the attempt's Europe/Rome time, from the failed row of the table (no year)
      failedAttemptText() {
        const row = this.snapshotRows.find(r => r.failed);
        return row ? row.takenText.replace('Attempted ', '').replace(/, \d{4} · /, ', ') : '';
      },
      // ── Clients tab ──
      // The key of the selection the POTs must belong to.
      clientsKeyNow() { return this.state.year + '|' + this.state.asOf; },
      // The rows of By client from the deals at As of, the POTs read for this selection, the filters and the pipeline
      // target of the date; null until all of them are in (js/lib/pipeline-clients.js).
      clientsModel() {
        if (!this.clientsPots || this.clientsKey !== this.clientsKeyNow || !this.nowDeals || this.loading) return null;
        return window.clientsByPot({
          deals: this.nowDeals.deals, pots: this.clientsPots.pots, clientGroups: this.clientsPots.clientGroups,
          filters: this.clientFilters, pipelineTarget: this.now && this.now.target ? this.now.target.amount : null,
          currencies: this.currencies, stageSince: this.clientsPots.stageSince, weights: this.clWeights,
        });
      },
      // By owner, from the same deals and filters; null with the POT read (the tab shows both views from one load).
      ownerModel() {
        if (!this.clientsModel) return null;
        return window.clientsByOwner({ deals: this.nowDeals.deals, filters: this.clientFilters, currencies: this.currencies, weights: this.clWeights });
      },
      // What the Stage, Owner and Currency menus offer: the stages, owners and currencies of the open deals.
      clientOptions() {
        return this.nowDeals ? window.clientFilterOptions(this.nowDeals.deals) : { stages: [], owners: [], currencies: [] };
      },
      // How many open deals (Canceled out) the selection has, before any filter.
      clOpenDeals() {
        return this.nowDeals ? window.applyFilters(this.nowDeals.deals, {}).length : 0;
      },
      clStageLabel() {
        const s = this.clientFilters.stages;
        return s.length === 0 ? 'All' : s.length === 1 ? s[0] : s.length + ' stages';
      },
      clOwnerLabel() {
        const id = this.clientFilters.ownerId;
        if (!id) return 'All';
        const o = this.clientOptions.owners.find(x => x.id === id);
        return o ? o.name : 'All';
      },
      clCurrencyLabel() { return this.clientFilters.currency || 'All'; },
      clFiltered() {
        const f = this.clientFilters;
        return f.stages.length > 0 || !!f.ownerId || !!f.currency;
      },
      // A filter is on and no deal passes it: both views say so instead of drawing zeros.
      clEmptyFiltered() {
        return this.clFiltered && !!this.nowDeals && window.applyFilters(this.nowDeals.deals, this.clientFilters).length === 0;
      },
      // The header of the Clients total column and the word before the figure on a phone card.
      clTotalWord() { return this.clWeights ? 'Weighted' : 'Total'; },
      clTotalHead() { return this.clWeights ? 'Weighted' : 'Total amount'; },
      clAchHead() { return this.clWeights ? 'POT achievement · C + A · real values' : 'POT achievement · C + A'; },
      noPotSub() {
        const n = this.clientsModel.noPot;
        return n.clientCount + (n.clientCount === 1 ? ' client' : ' clients') + ' without a POT target · '
          + n.dealCount + (n.dealCount === 1 ? ' deal' : ' deals');
      },

      // ── Phasing tab (js/lib/pipeline-phasing.js) ──
      phStages() { return PH_STAGES; },
      phKind() { return this.state.phk === 'project' ? 'project' : 'proposal'; },
      phKey() { return this.state.year + '|' + this.state.asOf + '|' + this.phKind; },
      // The reading of the selection in the cache, or null: a reading of another selection is never drawn.
      phReading() { return this.phasing.cache[this.phKey] || null; },
      phNoRecording() {
        return (!!this.asOfSnapshot && this.asOfSnapshot.phasingRecorded === false)
          || (!!this.phReading && this.phReading.phasingRecorded === false);
      },
      // The reading, the deals (clients) and the POTs of this very selection are all in.
      phReady() {
        return !!this.phReading && !!this.nowDeals && !this.loading && !!this.clientsPots && this.clientsKey === this.clientsKeyNow
          && !!this.phForecastReadings;
      },
      // Every entity of the reading but Canceled, phased or not: the undated list needs the ones without dates.
      phAllRows() {
        if (!this.phReady) return [];
        return window.phasingRows({
          reading: this.phReading, deals: this.nowDeals.deals, pots: this.clientsPots.pots, clientGroups: this.clientsPots.clientGroups,
        });
      },
      // The rows of the table, the chips, the filters and "N of M": an unphased entity is only in the undated popover/sheet.
      phRows() { return this.phAllRows.filter(r => r.phased !== false); },
      phOptions() { return window.phasingFilterOptions(this.phRows, this.phReady ? this.clientsPots.pots : []); },
      // The filters in force: a Client or POT the rows no longer have (another kind or date) is not applied.
      phFilterEff() {
        const f = this.phFilter;
        const o = this.phOptions;
        return {
          stages: f.stages,
          clientId: f.clientId && o.clients.some(c => c.id === f.clientId) ? f.clientId : '',
          potId: f.potId && o.pots.some(p => p.id === f.potId) ? f.potId : '',
        };
      },
      phFilterCount() {
        const f = this.phFilterEff;
        return (f.stages.length ? 1 : 0) + (f.clientId ? 1 : 0) + (f.potId ? 1 : 0);
      },
      phFiltered() { return window.filterPhasing(this.phRows, this.phFilterEff); },
      // Chip counts: the rows of the Client and POT filters, whatever stages are ticked.
      phCounts() { return window.phasingStageCounts(window.filterPhasing(this.phRows, { ...this.phFilterEff, stages: [] })); },
      phClientLabel() {
        const c = this.phOptions.clients.find(x => x.id === this.phFilterEff.clientId);
        return c ? c.name : 'All';
      },
      phPotLabel() {
        const p = this.phOptions.pots.find(x => x.id === this.phFilterEff.potId);
        return p ? p.name : 'All';
      },
      phMonths() {
        if (this.phReading && Array.isArray(this.phReading.months) && this.phReading.months.length) return this.phReading.months;
        return Array.from({ length: 12 }, (_, i) => this.state.year + '-' + String(i + 1).padStart(2, '0'));
      },
      // The weights of the Phasing figures: those of the reading drawn (a snapshot's own, or the current ones), null in Total.
      phWeights() { return this.state.reading === 'weighted' && this.phReading && this.phReading.weights ? this.phReading.weights : null; },
      phWeightsNote() { return this.phWeights ? window.weightsNoteText(this.phWeights) : ''; },
      // The weights of the Clients figures: those of the As of reading, null in Total.
      clWeights() { return this.state.reading === 'weighted' && this.now && this.now.weights ? this.now.weights : null; },
      clWeightsNote() { return this.clWeights ? window.weightsNoteText(this.clWeights) : ''; },
      // The weights of Over the year: the current ones of the grid's answer, null in Total.
      gridWeights() {
        const d = this.yearGrid && this.yearGrid.data;
        return this.state.reading === 'weighted' && d && d.weights ? d.weights : null;
      },
      phTotals() { return window.phasingTotalsByCurrency(this.phFiltered, this.phMonths, this.state.amt === 'orig' ? 'orig' : 'eur', this.phWeights); },
      // The same rows on real values: the other half of a Total row's title in Weighted.
      phTotalsReal() { return this.phWeights ? window.phasingTotalsByCurrency(this.phFiltered, this.phMonths, this.state.amt === 'orig' ? 'orig' : 'eur', null) : []; },
      // The currencies other than EUR of the rows shown: what the footer says was converted at the version rate.
      phForeign() {
        return [...new Set(this.phFiltered.map(r => String(r.currency || 'EUR').trim() || 'EUR').filter(c => c !== 'EUR'))].sort();
      },
      // Proposals with no phasing at all; unfiltered, a data note about the year and not about the table.
      phUndated() {
        if (this.phKind !== 'proposal' || !this.phReady) return [];
        return window.undatedDeals(this.phAllRows, this.nowDeals.deals);
      },
      // The day the reading is as of: the months before its month are past, its own month is current.
      phAsOfMonth() {
        const iso = this.asOfSnapshot ? this.asOfSnapshot.asOf : this.todayIso;
        return iso ? String(iso).slice(0, 7) : '';
      },
      // "1 deal without dates is not phased" / "N deals without dates are not phased".
      phUndatedText() {
        const n = this.phUndated.length;
        return n + (n === 1 ? ' deal without dates is' : ' deals without dates are') + ' not phased';
      },
      // ── Forecast evolution (js/lib/pipeline-forecast-chart.js) ──
      // The day of the As of reading, as YYYY-MM-DD; null until the live reading has a date.
      phAsOfIso() {
        const iso = this.asOfSnapshot ? this.asOfSnapshot.asOf : this.todayIso;
        return iso ? String(iso).slice(0, 10) : null;
      },
      // The month-end snapshots with phasing that draw a dashed line: the window of the spec, never the As of one (the As of line is the reading).
      // None on a phone: it draws no chart, so it neither reads these snapshots nor waits for them.
      phForecastSnapshots() {
        if (this.phone || !this.phAsOfIso) return [];
        return window.forecastWindow(this.snapshots, { year: this.state.year, asOfIso: this.phAsOfIso }).filter(s => s.id !== this.state.asOf);
      },
      // Their readings of the selected kind, oldest first, or null while one is missing: no partial Forecast.
      phForecastReadings() {
        const out = [];
        for (const s of this.phForecastSnapshots) {
          const reading = this.phasing.cache[this.state.year + '|' + s.id + '|' + this.phKind];
          if (!reading) return null;
          out.push({ id: s.id, asOf: s.asOf, reading });
        }
        return out;
      },
      phChartHeight() { return this.phChartWidth >= 900 ? 170 : 136; },
      // The Forecast lines: in Weighted each snapshot line is read with the weights of its own snapshot (the snapshot list),
      // the As of line with the weights of its reading.
      phForecastSeries() {
        if (!this.phReady || this.phNoRecording || !this.phAsOfIso) return null;
        const lineWeights = {};
        if (this.phWeights) for (const s of this.phForecastSnapshots) if (s.weights) lineWeights[s.id] = s.weights;
        return window.forecastSeries({
          main: this.phReading, others: this.phForecastReadings, asOfIso: this.phAsOfIso, year: this.state.year, filters: this.phFilterEff,
          deals: this.nowDeals.deals, pots: this.clientsPots.pots, clientGroups: this.clientsPots.clientGroups,
          weights: this.phWeights, lineWeights,
        });
      },
      phForecastWeightsDiffer() { return !!this.phWeights && !!this.phForecastSeries && this.phForecastSeries.weightsDiffer === true; },
      phForecast() {
        if (!this.phForecastSeries || !window.buildForecastChart) return null;
        return window.buildForecastChart({ series: this.phForecastSeries, width: this.phChartWidth, height: this.phChartHeight, currencies: this.currencies });
      },

      // ── Sold vs planned (js/lib/pipeline-phasing.js soldVsPlannedSeries, js/lib/pipeline-forecast-chart.js) ──
      // The As of readings of both kinds, whichever kind the table shows; null while one is not in the cache.
      svpProposalReading() { return this.phasing.cache[this.state.year + '|' + this.state.asOf + '|proposal'] || null; },
      svpProjectReading() { return this.phasing.cache[this.state.year + '|' + this.state.asOf + '|project'] || null; },
      svpReady() { return this.phReady && !this.phNoRecording && !!this.svpProposalReading && !!this.svpProjectReading; },
      // The phased rows of each set, before the filters (the "no project phasing" note reads these) and after them.
      svpProposalsAll() { return this.svpRowsOf(this.svpProposalReading); },
      svpProjectsAll() { return this.svpRowsOf(this.svpProjectReading); },
      svpNoProjects() { return this.svpReady && this.svpProjectsAll.length === 0; },
      svpNoProjectsText() { return 'No project phasing in ' + this.state.year + '.'; },
      // The two sets are independent (no matching); the filters of the tab apply to both, the weights are those of the reading.
      svpSeries() {
        if (!this.svpReady) return null;
        return window.soldVsPlannedSeries({
          proposalRows: window.filterPhasing(this.svpProposalsAll, this.phFilterEff),
          projectRows: window.filterPhasing(this.svpProjectsAll, this.phFilterEff),
          months: this.phMonths, weights: this.phWeights, mode: this.state.phm === 'monthly' ? 'monthly' : 'cumulative',
        });
      },
      svpSummary() {
        const s = this.svpSeries;
        if (!s) return '';
        const money = (n) => window.formatMoney(n, 'EUR', this.currencies, { rounded: true });
        return 'Proposals ' + money(s.totals.proposals) + ' · Projects ' + money(s.totals.projects) + ' · Difference ' + money(s.totals.difference);
      },
      svpChart() {
        if (!this.svpSeries || !window.buildSoldPlannedChart) return null;
        return window.buildSoldPlannedChart({
          series: this.svpSeries, width: this.phChartWidth, height: this.phChartHeight, currencies: this.currencies,
          asOfMonth: this.phAsOfMonth, mode: this.state.phm === 'monthly' ? 'monthly' : 'cumulative',
        });
      },

      // The month under the pointer or the focus, as the HTML tooltip's model (heading + one row per series).
      svpHoverModel() {
        const chart = this.state.phc === 'svp' ? this.svpChart : this.phForecast;
        if (!this.svpHover || !chart) return null;
        return chart.months.find(m => m.month === this.svpHover.month) || null;
      },

      // ── Phasing tab on a phone (below 768px): the twelve month bars and the bottom sheets ──
      // One bar per month of the rows shown, in EUR whatever Amounts says; months before the As of month are past.
      phBars() {
        if (!this.phReady) return [];
        return window.monthBars(this.phFiltered, this.phMonths, this.phAsOfIso || '', this.phWeights);
      },
      phBarMax() { return Math.max(0, ...this.phBars.map(b => b.amountEur)); },
      // The proposals (projects) of the month the sheet is open on, largest first.
      phMonthRows() {
        const s = this.phSheet;
        return s && typeof s === 'object' ? window.monthProposals(this.phFiltered, s.month, this.phWeights) : [];
      },
      phSheetTitle() {
        const s = this.phSheet;
        if (s && typeof s === 'object') return this.phMonthLong(s.month) + ' · ' + (this.phKind === 'project' ? 'projects' : 'proposals');
        return s === 'undated' ? 'Deals without dates' : 'Filters';
      },

      // ── Evolution chart (Spec 4) ──
      // The chart's coordinate box (js/lib/pipeline-evolution-chart.js), the model's own once there is one.
      box() { return window.chartBox(this.chartWidth); },
      // The twelve months of the year (js/lib/pipeline-evolution-series.js); the three views read it. The live
      // reading only enters the chart of the current year.
      // A pipeline year after the year of the live reading (js/lib/pipeline-upcoming.js): the chart draws its Baseline.
      upcoming() { return window.isUpcomingYear(this.state.year, this.todayIso); },
      // The open deals of an upcoming year as of the As of date (Movements · Between dates); null for a started year.
      upcomingList() {
        if (!this.upcoming || !this.nowDeals) return null;
        return window.upcomingDealList(this.nowDeals.deals, {
          weighted: this.state.reading === 'weighted' ? this.now.weighted : null, currencies: this.currencies,
        });
      },
      series() {
        if (!this.todayReading || !this.now) return null;
        return window.buildEvolutionSeries({
          year: this.state.year, currentYear: this.currentYear, todayIso: this.todayIso, snapshots: this.snapshots,
          today: this.todayReading, targets: this.targetRevisions, reading: this.state.reading,
          includeOnRequest: this.state.evo.onRequest, showLost: this.state.evo.lost, upcoming: this.upcoming,
        });
      },
      stacked() {
        if (!this.series || this.state.evo.view !== 'stacked') return null;
        return window.buildEvolutionChart({
          series: this.series, targets: this.targetRevisions, reading: this.state.reading, mix: this.state.evo.mix,
          asOf: this.state.asOf, currencies: this.currencies, width: this.chartWidth, year: this.state.year,
        });
      },
      lines() {
        if (!this.series || this.state.evo.view !== 'lines') return null;
        return window.buildEvolutionLines({
          series: this.series, targets: this.targetRevisions, reading: this.state.reading, mix: this.state.evo.mix,
          showLost: this.state.evo.lost, asOf: this.state.asOf, currencies: this.currencies, width: this.chartWidth,
          year: this.state.year,
        });
      },
      evoRows() {
        if (!this.series || this.state.evo.view !== 'table') return null;
        return window.buildEvolutionRows(this.series, {
          reading: this.state.reading, mix: this.state.evo.mix, showLost: this.state.evo.lost,
          asOf: this.state.asOf, currencies: this.currencies,
        });
      },
      evoSubText() {
        return this.state.evo.mix
          ? 'Share of the ' + this.readingWord + ' amount by stage at each month-end snapshot'
          : this.readingName + ' amount at each month-end snapshot';
      },
      // What an empty year lacks (Spec 7); '' once the year has a month-end snapshot of its own.
      evoEmptyText() {
        if (!this.series) return '';
        const year = this.state.year;
        if (this.series.months.some(m => m.source === 'snapshot')) return '';
        // The same year as the chart and the year pill: the browser's.
        const today = this.currentYear;
        if (year > today) return year + ' has not started yet.';
        if (year < today) return 'No month-end snapshot of ' + year + '.';
        return 'No month-end snapshot of ' + year + ' yet.' + (year === today ? ' Months fill in as each month ends.' : '');
      },
      // The text of the popover and of the pinned detail (columnDetail), from the series item with that id.
      hoverModel() { return detailText(this, this.hoverDetail && this.hoverDetail.id); },
      detailModel() { return detailText(this, this.pinnedDetail); },
      sheetOpen() { return !!(this.phone && this.pinnedDetail && this.detailModel); },
      // The on-request snapshots of the Lines view, grouped by snapshot (one dot per stage each).
      linesOnRequest() {
        const groups = [];
        const byId = {};
        for (const d of this.lines ? this.lines.onRequestDots : []) {
          if (!byId[d.id]) { byId[d.id] = { id: d.id, x: d.x, hitW: d.hitW, dots: [] }; groups.push(byId[d.id]); }
          byId[d.id].dots.push(d);
        }
        return groups;
      },
      // The vertical joins between two neighbouring target steps that sit at different heights.
      stepJoins() {
        const steps = this.stacked && this.stacked.target ? this.stacked.target.steps : [];
        const joins = [];
        for (let i = 0; i + 1 < steps.length; i++) {
          if (steps[i].x2 === steps[i + 1].x1 && steps[i].y !== steps[i + 1].y) joins.push({ x: steps[i].x2, y1: steps[i].y, y2: steps[i + 1].y });
        }
        return joins;
      },

      // ── Movements over the year: rows, sort and filters from the loaded grid (js/lib/pipeline-year-grid.js) ──
      // Null until the grid of the selected year is in: a grid of another year is never drawn.
      gridModel() {
        const g = this.yearGrid;
        if (!g || !g.data || g.year !== this.state.year) return null;
        return window.yearGridRows(g.data, { sort: this.gridSort, stages: this.gridStages, client: this.gridClient, currencies: this.currencies, weights: this.gridWeights });
      },

      gridSortOptions() { return GRID_SORTS; },
      gridStageOptions() { return GRID_STAGES; },
      gridSortLabel() { return (GRID_SORTS.find(o => o.key === this.gridSort) || GRID_SORTS[0]).label; },
      gridClientLabel() {
        if (this.gridClient == null) return 'All clients';
        const c = this.gridModel && this.gridModel.clients.find(x => x.id === this.gridClient);
        return c ? c.name : 'All clients';   // loadYearGrid drops a client the grid no longer has
      },
      // The Movements card stays mounted while the Overview reloads when Over the year already shows its grid.
      keepYearGrid() { return this.state.mov === 'year' && !!this.gridModel; },
      gridFiltered() { return this.gridStages.length > 0 || this.gridClient != null; },
      // What a year without a month-end snapshot of its own lacks (the sentences of the Evolution card); '' otherwise.
      gridNoSnapshotText() {
        if (!this.gridModel || this.gridModel.months.some(m => m.source === 'snapshot')) return '';
        const year = this.state.year;
        const today = todayYearOf(this);
        if (year > today) return year + ' has not started yet.';
        if (year < today) return 'No month-end snapshot of ' + year + '.';
        return 'No month-end snapshot of ' + year + ' yet. Months fill in as each month ends.';
      },

      // ── Deal history drawer ──
      dealModel() {
        if (!this.drawer.answer) return null;
        return window.buildDealHistory(this.drawer.answer, { todayIso: this.todayIso, currencies: this.currencies, weighted: this.state.reading === 'weighted' });
      },
      dealLinePoints() { return this.dealModel ? this.dealModel.line.points.map(p => p.x + ',' + p.y).join(' ') : ''; },

      // ── POT details drawer ──
      // The whole POT at the date of the loaded selection: always the unfiltered deals, so the page filters never reach it.
      // Null while closed, while the POTs belong to another selection and while a load is running.
      potDrawerModel() {
        if (!this.potDrawer.open || !this.clientsPots || this.clientsKey !== this.clientsKeyNow || !this.nowDeals || this.loading) return null;
        return window.potDetails({
          potId: this.potDrawer.potId, deals: this.nowDeals.deals, pots: this.clientsPots.pots, clientGroups: this.clientsPots.clientGroups,
          stageSince: this.clientsPots.stageSince, projects: this.clientsPots.projects || [], currencies: this.currencies,
          weights: this.clWeights,
        });
      },
      // Only a target above zero is a target: a zero or missing one is drawn as no target, never as "Over target".
      potHasTarget() { const m = this.potDrawerModel; return !!m && m.target > 0; },

      // ── Take snapshot ──
      todayDayText() { return this.todayIso ? window.formatDayText(this.todayIso) : ''; },
      // The last day of the current month: when the first month-end snapshot is taken automatically.
      monthEndText() {
        if (!this.todayIso) return '';
        const [y, m] = this.todayIso.split('-').map(Number);
        return window.formatDayText(new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10));
      },

      failedErrorText() {
        const e = this.failedMonthEnd ? String(this.failedMonthEnd.error || '') : '';
        return e.length > FAILED_ERROR_MAX ? e.slice(0, FAILED_ERROR_MAX - 1) + '…' : e;
      },
    },

    async created() {
      // Module-level state that is not reactive: the request counter, the caches, the last URL asked for.
      this._counter = window.createRequestCounter();
      this._clientsCounter = window.createRequestCounter();   // the POT reads of the Clients tab, apart from load()'s
      this._phasingCounter = window.createRequestCounter();   // the Phasing reads (tab and, later, the Forecast), apart from load()'s
      this._phasingToken = 0;            // the token of the latest Phasing selection: a read writes the cache only while it is current
      this._snapshotCache = new Map();   // year -> { snapshots, failedMonthEnd }
      this._readingCache = new Map();    // `${year}|${asOf}` -> { reading, deals }
      this._historyCache = new Map();    // costGridId -> deal history (filled by the drawer)
      this._yearGrids = new Map();       // year -> the answer of the year-grid route (Movements over the year)
      this._yearToken = 0;               // counts year-grid requests: only the latest answer is shown
      this._dealToken = 0;              // counts drawer requests: only the latest answer is shown
      this._drawerOrigin = null;         // the deal name button that opened the drawer
      this._userReading = null;         // the Total / Weighted choice made on this page
      this._lastUrl = window.parseReportingUrl(window.location.search);

      if (typeof window.matchMedia === 'function') {
        this._phoneQuery = window.matchMedia(PHONE_QUERY);
        this.phone = this._phoneQuery.matches;
        this._onPhoneChange = e => {
          this.phone = e.matches;
          if (!e.matches) return;
          this.hoverDetail = null; this.svpHover = null;
          if (this.pinnedDetail) this.$nextTick(() => this.focusSheet());   // the region has become the sheet
        };
        this._phoneQuery.addEventListener('change', this._onPhoneChange);
      }

      const user = await initNav('pipelinereporting', { breadcrumbs: [
        { label: 'Home', href: '/pipeline.html' },
        { label: 'Pipeline reporting' },
      ]});
      if (!user) return;
      if (!['admin', 'sysadmin'].includes(user.role)) { window.location.href = '/pipeline.html'; return; }

      this._onDocClick = e => {
        if (this.openMenu && !(e.target.closest && e.target.closest('.pr-menu'))) this.openMenu = null;
        this.onPhDocClick(e);
      };
      this._onKeydown = e => {
        if (e.key !== 'Escape') return;
        if (this.openMenu) { e.preventDefault(); this.closeMenu(true); return; }
        this.onEscape(e);
      };
      document.addEventListener('click', this._onDocClick);
      document.addEventListener('keydown', this._onKeydown);

      await this.load(this._lastUrl);
    },

    beforeUnmount() {
      document.removeEventListener('click', this._onDocClick);
      document.removeEventListener('keydown', this._onKeydown);
      if (this._phoneQuery) this._phoneQuery.removeEventListener('change', this._onPhoneChange);
      document.body.classList.remove('pr-sheet-open');
      if (this._chartObserver) this._chartObserver.disconnect();
      if (this._phObserver) this._phObserver.disconnect();
    },

    // The page behind the bottom sheet does not scroll while it is open.
    watch: {
      sheetOpen(open) { document.body.classList.toggle('pr-sheet-open', open); },
      phSheet(open) { document.body.classList.toggle('pr-sheet-open', !!open); },
      // A phone that grows wide closes its sheet and draws the chart: its Forecast readings are read now.
      // A screen that narrows to a phone needs only the As of reading: a Forecast read that failed on the wide screen
      // must not keep its error over the bars, nor one still running fail over them later, so the selection is asked
      // again (the As of reading is usually cached; the reads still running become stale).
      phone(now) {
        if (now) {
          if (this.state.tab === 'phasing' && !this.loading && (this.phasing.error || this.phasing.loading)) this.ensurePhasing();
          return;
        }
        this.phSheet = null;
        if (this.state.tab === 'phasing' && !this.loading) this.ensurePhasing();
      },
      // a pinned item that is no longer drawn (its snapshot option or view went away) is dropped, not kept hidden
      detailModel(model) { if (!model && this.pinnedDetail && this.series && !this.loading) this.pinnedDetail = null; },
    },

    // The chart is drawn 1 unit = 1 px: its card is observed once rendered (it appears with the first reading).
    updated() { this.observeChart(); this.observePhChart(); },

    methods: {
      // The Phasing tab's Forecast card, observed like the Evolution card; a hidden tab measures 0 and keeps the last width.
      observePhChart() {
        const card = this.$refs.phForecastCard || null;
        if (card === this._observedPhCard) return;
        this._observedPhCard = card;
        if (typeof ResizeObserver === 'undefined') return;
        if (!this._phObserver) {
          this._phObserver = new ResizeObserver((entries) => {
            const e = entries[entries.length - 1];
            this.phChartWidth = window.nextChartWidth(this.phChartWidth, Math.round(e.contentRect.width));
          });
        } else {
          this._phObserver.disconnect();
        }
        if (card) this._phObserver.observe(card);
      },
      observeChart() {
        const card = this.$refs.evoCard || null;
        if (card === this._observedCard) return;
        this._observedCard = card;
        if (typeof ResizeObserver === 'undefined') return;
        if (!this._chartObserver) {
          this._chartObserver = new ResizeObserver((entries) => {
            const e = entries[entries.length - 1];
            this.chartWidth = window.nextChartWidth(this.chartWidth, Math.round(e.contentRect.width));
          });
        } else {
          this._chartObserver.disconnect();
        }
        if (card) this._chartObserver.observe(card);
      },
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

      // The target history of a year, from the memory cache or `Api.pipelineYears.targets`. A year the list does
      // not know has no history.
      async getTargets(year, years) {
        if (this.targets[year]) return this.targets[year];
        const py = years.find(y => y.year === year);
        return py ? Api.pipelineYears.targets(py.id) : [];
      },

      // After a write (Take snapshot, Retry): the snapshot lists of every year (snapshots are global), the live
      // readings and the drawer's histories are stale; a snapshot's own readings never change and stay cached.
      invalidateAfterWrite() {
        this._snapshotCache.clear();
        for (const key of [...this._readingCache.keys()]) if (key.endsWith('|today')) this._readingCache.delete(key);
        this._historyCache.clear();
        this._yearGrids.clear();
        this._yearGen = (this._yearGen || 0) + 1;
        this.targets = {};
      },

      // The URL of the current selection with its Compare spelled out, so a reload keeps it.
      currentUrl() {
        const s = this.state;
        const e = s.evo || {};
        return {
          year: s.year, asOf: s.asOf === 'today' ? null : s.asOf, compare: s.compare, reading: s.reading,
          tab: s.tab === 'snapshots' || s.tab === 'clients' || s.tab === 'phasing' ? s.tab : null, cview: s.cview === 'owner' ? 'owner' : null,
          phk: s.phk === 'project' ? 'project' : null, amt: s.amt === 'orig' ? 'orig' : null,
          phc: s.phc === 'svp' ? 'svp' : null, phm: s.phm === 'monthly' ? 'monthly' : null,
          evo: e.view === 'lines' || e.view === 'table' ? e.view : null,
          mix: e.mix ? '1' : null, ondemand: e.onRequest ? '1' : null, lost: e.lost ? '1' : null,
          mov: s.mov === 'year' ? 'year' : null,
        };
      },

      // Drops what a write made stale and loads the current selection again, keeping the chosen Compare.
      reloadAfterWrite() {
        this.invalidateAfterWrite();
        return this.load(this.currentUrl());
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
        this.closePotDetails(false);   // a reload of the same selection would otherwise leave the drawer open over new figures
        this.now = this.then = this.nowDeals = this.thenDeals = this.todayReading = null;
        this.expanded = {};
        this.clExpanded = {};
        this.clientsPots = null;   // read again below once this selection is in, if the Clients tab is open
        this.clientsError = null;
        this._clientsCounter.next();   // an answer still on its way belongs to the selection being left
        this._phasingToken = this._phasingCounter.next();   // the same for the Phasing reads; its cache belongs to the selection too
        this.phasing = { cache: {}, loading: false, error: null };
        this.svp = { loading: false, error: null };
        this.phUndatedOpen = false;
        this.clientsLoading = false;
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
          // the tab and the Clients view are the user's current ones: selectTab/setClView keep `_lastUrl` up to date
          const keep = this._lastUrl || url;
          const state = window.resolveReportingState({
            url: { ...url, tab: keep.tab, cview: keep.cview, phk: keep.phk, amt: keep.amt, phc: keep.phc, phm: keep.phm, year, reading: this._userReading || url.reading },
            years: yearNumbers, snapshots: snapRes.snapshots, storedYear: stored, currentYear: this.currentYear,
          });
          this.years = years;
          this.currencies = currencies;
          this.snapshots = snapRes.snapshots;
          this.failedMonthEnd = snapRes.failedMonthEnd;
          this.state = state;
          this.ready = true;
          this.syncUrl();

          // the live reading is the chart's Today column: when As of is Today it is `now`, otherwise it loads here
          const [nowR, thenR, targetList, todayR] = await Promise.all([
            this.getReading(state.year, state.asOf),
            state.compare ? this.getReading(state.year, state.compare) : null,
            this.getTargets(state.year, years),
            state.asOf === 'today' ? null : this.getReading(state.year, 'today'),
          ]);
          if (!latest()) return;
          this.targets = { ...this.targets, [state.year]: targetList };
          this.now = nowR.reading;
          this.nowDeals = nowR.deals;
          this.then = thenR ? thenR.reading : null;
          this.thenDeals = thenR ? thenR.deals : null;
          this.todayReading = todayR ? todayR.reading : nowR.reading;
          if (this.todayReading.asOf) this.todayIso = this.todayReading.asOf;
          // an upcoming year has nothing to compare: the Compare reading is discarded (the compare state and the URL stay)
          if (this.upcoming) { this.then = null; this.thenDeals = null; }
          this.loading = false;
          this.pruneClientFilters();
          // the grid of Over the year is asked apart from the Overview: its failure never hides the figures above
          if (state.mov === 'year') this.loadYearGrid(state.year);
          // the POTs of the Clients tab are asked apart too: their failure never hides the Overview figures
          if (this.state.tab === 'clients') this.loadClients();   // the tab as it is now: it may have been opened during this load
          if (this.state.tab === 'phasing') this.ensurePhasing();   // the same for Phasing (it also asks for the POTs it needs)
        } catch (e) {
          if (!latest()) return;
          this.error = e;
          this.loading = false;
        }
      },

      // The first load of a deep link retries that link; later the current selection, so the tab chosen since is kept.
      retry() { return this.load(this.ready ? this.currentUrl() : this._lastUrl); },

      // Every selection keeps the tab it was made on and clears the status line and the Retry message.
      selectYear(year) {
        this.closeMenu(true);
        this.statusMessage = ''; this.retryMessage = '';
        this.pinnedDetail = null; this.hoverDetail = null; this.svpHover = null;
        this.closePotDetails(false);
        this.phSheet = null;
        if (year === this.state.year) return;
        window.storePipelineYear(year);
        this.targets = {};   // a reload asks the server again, so a Master Data edit made elsewhere shows
        this.snapshots = [];
        this.failedMonthEnd = null;
        this.state = { ...this.state, year, asOf: 'today', compare: null };
        this.clientFilters = { stages: [], ownerId: null, currency: null };   // the filters belong to the year
        this.phFilter = { stages: [], clientId: '', potId: '' };
        this.clExpanded = {};
        return this.load({ ...this.currentUrl(), year, asOf: null, compare: null });
      },
      selectAsOf(asOf) {
        this.closeMenu(true);
        this.pinnedDetail = null;   // selectEvo pins its own detail after this call
        this.statusMessage = ''; this.retryMessage = '';
        this.closePotDetails(false);
        this.phSheet = null;
        if (asOf === this.state.asOf) return;
        this.phFilter = { stages: [], clientId: '', potId: '' };   // the clients and POTs offered belong to the date
        this.state = { ...this.state, asOf, compare: null };
        return this.load({ ...this.currentUrl(), asOf: asOf === 'today' ? null : asOf, compare: null });
      },
      selectCompare(compare) {
        this.closeMenu(true);
        this.statusMessage = ''; this.retryMessage = '';
        if (compare === this.state.compare) return;
        this.state = { ...this.state, compare };
        return this.load({ ...this.currentUrl(), compare });
      },

      // ── tabs (WAI-ARIA tabs, manual activation) ──
      // Changes the tab and the URL; Clients reads the POTs of the selection when it does not have them yet, Phasing its readings.
      selectTab(tab) {
        if (!TAB_SELECTABLE.includes(tab) || tab === this.state.tab) return;
        this.phSheet = null; this.svpHover = null;
        this.state = { ...this.state, tab };
        // Before the first load succeeds, Retry reloads `_lastUrl`: it keeps the tab picked meanwhile.
        if (this._lastUrl) this._lastUrl = { ...this._lastUrl, tab };
        this.syncUrl();
        // While load() runs it reads the POTs itself at its end.
        if (tab === 'clients' && !this.loading
          && (!this.clientsPots || this.clientsKey !== this.clientsKeyNow || this.clientsError)) this.loadClients();
        if (tab === 'phasing' && !this.loading) this.ensurePhasing();
      },

      // ── Phasing tab ──
      // The reading of the selected kind, and the POTs the rows need, are asked once per selection (the cache key is
      // `year|asOf|kind`). Of overlapping calls only the latest one writes, so a slow answer of a selection left
      // meanwhile (another As of, Proposal | Project) shows neither its figures nor its failure.
      async ensurePhasing() {
        if (this.loading) return;   // load() calls it again once its deals are in
        const token = this._phasingToken = this._phasingCounter.next();
        const latest = () => this._phasingCounter.isLatest(token);
        if (this.phNoRecording) {   // nothing to read, and no clients to join it with
          this.phasing = { ...this.phasing, loading: false, error: null };
          return;
        }
        if ((!this.clientsPots || this.clientsKey !== this.clientsKeyNow || this.clientsError) && !this.clientsLoading) this.loadClients();
        // The As of reading and the Forecast's month-end readings of the same kind: all in, or an error, never a part.
        const ids = [this.state.asOf, ...this.phForecastSnapshots.map(s => s.id)];
        const kind = this.phKind;
        if (ids.every(id => this.phasing.cache[this.state.year + '|' + id + '|' + kind])) {
          this.phasing = { ...this.phasing, loading: false, error: null };
          this.ensureSvp();
          return;
        }
        this.phasing = { ...this.phasing, loading: true, error: null };
        try {
          await Promise.all(ids.map(id => this.readPhasing(id, kind)));
          if (!latest()) return;
          this.phasing = { ...this.phasing, loading: false };
          this.ensureSvp();
        } catch (e) {
          if (!latest()) return;
          this.phasing = { ...this.phasing, loading: false, error: e || new Error('The phasing could not be loaded.') };
        }
      },
      retryPhasing() { return this.ensurePhasing(); },
      // Sold vs planned needs the As of readings of both kinds: the kind of the table is ensurePhasing's, the other one is
      // read here and only when missing. Its failure stays in the card (`svp.error`); the rest of the tab is unchanged.
      // A read is written to the cache only while its selection is current (readPhasing); the answer is used the same way.
      async ensureSvp() {
        if (this.loading || this.phone || this.state.phc !== 'svp' || this.phNoRecording || !this.phReading) return;
        const year = this.state.year;
        const asOf = this.state.asOf;
        const missing = ['proposal', 'project'].filter(k => !this.phasing.cache[year + '|' + asOf + '|' + k]);
        const seq = this._svpSeq = (this._svpSeq || 0) + 1;
        if (!missing.length) {
          this.svp = { loading: false, error: null };
          return;
        }
        const token = this._phasingToken;
        this.svp = { loading: true, error: null };
        try {
          await Promise.all(missing.map(k => this.readPhasing(asOf, k)));
          if (seq !== this._svpSeq) return;
          this.svp = { loading: false, error: null };
        } catch (e) {
          if (seq !== this._svpSeq) return;
          this.svp = { loading: false, error: token === this._phasingToken ? (e || new Error('The phasing could not be loaded.')) : null };
        }
      },
      retrySvp() { return this.ensureSvp(); },
      // Forecast evolution | Sold vs planned and Cumulative | Monthly: the state and the URL; Sold vs planned reads what is missing.
      selectPhasingChart(phc) {
        if (!['forecast', 'svp'].includes(phc) || phc === this.state.phc) return;
        this.svpHover = null;
        this.state = { ...this.state, phc };
        if (this._lastUrl) this._lastUrl = { ...this._lastUrl, phc: phc === 'svp' ? 'svp' : null };
        this.syncUrl();
        this.ensureSvp();
      },
      selectSvpMode(phm) {
        if (!['cumulative', 'monthly'].includes(phm) || phm === this.state.phm) return;
        this.state = { ...this.state, phm };
        if (this._lastUrl) this._lastUrl = { ...this._lastUrl, phm: phm === 'monthly' ? 'monthly' : null };
        this.syncUrl();
      },
      // The phased rows of one reading (any kind) joined with the deals and POTs of this selection.
      svpRowsOf(reading) {
        if (!reading || !this.nowDeals || !this.clientsPots) return [];
        return window.phasingRows({
          reading, deals: this.nowDeals.deals, pots: this.clientsPots.pots, clientGroups: this.clientsPots.clientGroups,
        }).filter(r => r.phased !== false);
      },
      // One reading of the year of the page, from the cache or one request; the cache is written only while the
      // selection that asked is still the current one. Returns the answer either way: the caller checks it is current.
      async readPhasing(asOf, kind) {
        const year = this.state.year;
        const key = year + '|' + asOf + '|' + kind;
        const cached = this.phasing.cache[key];
        if (cached) return cached;
        const token = this._phasingToken;
        // one request per reading and selection at a time: a second caller (a double click) waits for the first
        const pending = this._phasingPending = this._phasingPending || {};
        const pk = token + '|' + key;
        if (!pending[pk]) {
          const request = Api.pipelineReporting.phasing(year, asOf, kind);
          const done = () => { delete pending[pk]; };
          pending[pk] = request;
          Promise.resolve(request).then(done, done);
        }
        const answer = await pending[pk];
        if (this._phasingCounter.isLatest(token)) this.phasing = { ...this.phasing, cache: { ...this.phasing.cache, [key]: answer } };
        return answer;
      },
      // Proposal | Project and All in EUR | Original currency: the state and the URL; only a kind not read yet asks the server.
      selectPhasingKind(kind) {
        if (!['proposal', 'project'].includes(kind) || kind === this.state.phk) return;
        this.closeMenu(false);
        this.closePhUndated(false);
        this.state = { ...this.state, phk: kind };
        if (this._lastUrl) this._lastUrl = { ...this._lastUrl, phk: kind === 'project' ? 'project' : null };
        this.syncUrl();
        this.ensurePhasing();
      },
      selectPhasingAmounts(amt) {
        if (!['eur', 'orig'].includes(amt) || amt === this.state.amt) return;
        this.state = { ...this.state, amt };
        if (this._lastUrl) this._lastUrl = { ...this._lastUrl, amt: amt === 'orig' ? 'orig' : null };
        this.syncUrl();
      },
      // The filters of the Phasing tab: local to the page, never in the URL.
      togglePhStage(stage) {
        if (!PH_STAGES.includes(stage)) return;
        const on = this.phFilter.stages;
        this.phFilter = { ...this.phFilter, stages: on.includes(stage) ? on.filter(s => s !== stage) : PH_STAGES.filter(s => s === stage || on.includes(s)) };
      },
      setPhClient(id) { this.phFilter = { ...this.phFilter, clientId: id || '' }; this.closeMenu(true); },
      setPhPot(id) { this.phFilter = { ...this.phFilter, potId: id || '' }; this.closeMenu(true); },
      clearPhFilters() { this.phFilter = { stages: [], clientId: '', potId: '' }; },
      // Cells: the row's amount of the month in the chosen mode, as a whole number without the symbol; the full amount is the title.
      // In Weighted a cell is the weighted amount (phWeights) and its title gives both amounts.
      phAmount(r, month) { return window.phasingCell(r, month, this.state.amt === 'orig' ? 'orig' : 'eur', this.phWeights).amount; },
      phRealAmount(r, month) { return window.phasingCell(r, month, this.state.amt === 'orig' ? 'orig' : 'eur', null).amount; },
      phCurrency(r) { return this.state.amt === 'orig' ? (r.currency || 'EUR') : 'EUR'; },
      phText(v, code) {
        return Math.abs(v) < 0.5 ? '—' : window.formatMoney(v, code, this.currencies, { rounded: true, symbol: false });
      },
      phTitle(v, code, real) {
        if (this.phWeights && real !== undefined) {
          return Math.abs(real) < 0.5 ? null
            : window.formatMoney(v, code, this.currencies) + ' weighted · ' + window.formatMoney(real, code, this.currencies) + ' real';
        }
        return Math.abs(v) < 0.5 ? null : window.formatMoney(v, code, this.currencies);
      },
      phCell(r, month) { return this.phText(this.phAmount(r, month), this.phCurrency(r)); },
      phCellTitle(r, month) { return this.phTitle(this.phAmount(r, month), this.phCurrency(r), this.phRealAmount(r, month)); },
      phRowSum(r) {
        let total = 0;
        for (const m of this.phMonths) total += this.phAmount(r, m);
        return total;
      },
      phRowRealSum(r) {
        let total = 0;
        for (const m of this.phMonths) total += this.phRealAmount(r, m);
        return total;
      },
      phRowTotal(r) { return this.phText(this.phRowSum(r), this.phCurrency(r)); },
      phRowTotalTitle(r) { return this.phTitle(this.phRowSum(r), this.phCurrency(r), this.phRowRealSum(r)); },
      // A Total row (js/lib/pipeline-phasing.js, phasingTotalsByCurrency): `key` is a month or 'total'.
      phTotalValue(t, key) { return key === 'total' ? t.total : t.months[key] || 0; },
      phTotalRealValue(t, key) {
        const real = this.phTotalsReal.find(x => x.currency === t.currency);
        return real ? this.phTotalValue(real, key) : 0;
      },
      phTotalCell(t, key) { return this.phText(this.phTotalValue(t, key), t.currency); },
      phTotalTitle(t, key) { return this.phTitle(this.phTotalValue(t, key), t.currency, this.phTotalRealValue(t, key)); },
      phTotalLabel(t) {
        return this.state.amt === 'orig' ? t.currency + ' · ' + t.count + (t.count === 1 ? ' row' : ' rows') : 'all in EUR · rows shown';
      },
      phMonthLabel(month) {
        const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return names[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(2, 4);
      },
      phMonthClass(month) {
        const now = this.phAsOfMonth;
        return now && month < now ? 'is-past' : now && month === now ? 'is-current' : '';
      },
      phFee(d) { return window.formatMoney(d.feeEur, 'EUR', this.currencies, { rounded: true }); },
      // The name links to the proposal's cost grid version or to the project's reporting, in a new tab.
      phLink(r) {
        return r.kind === 'project'
          ? '/portfolio.html?projectId=' + encodeURIComponent(r.entityId)
          : '/costgrid.html?cgId=' + encodeURIComponent(r.costGridId) + '&verId=' + encodeURIComponent(r.entityId);
      },
      phUndatedLink(d) { return '/costgrid.html?cgId=' + encodeURIComponent(d.costGridId) + '&verId=' + encodeURIComponent(d.versionId); },
      // The "deals without dates" popover: Esc and a click outside close it, the button gets the focus back.
      togglePhUndated() {
        if (this.phUndatedOpen) { this.closePhUndated(true); return; }
        this.closeMenu(false);
        this.phUndatedOpen = true;
      },
      closePhUndated(focus) {
        if (!this.phUndatedOpen) return;
        this.phUndatedOpen = false;
        if (!focus) return;
        this.$nextTick(() => {
          const el = this.$refs.phUndatedBtn;
          if (el && el.isConnected && el.focus) el.focus();
        });
      },
      onPhDocClick(e) {
        if (!this.phUndatedOpen) return;
        if (!(e.target && e.target.closest && e.target.closest('.pr-ph-undated'))) this.closePhUndated(false);
      },

      // ── Phasing tab on a phone: the bars and the bottom sheets (Filters, undated list, a month) ──
      phMonthLong(month) {
        const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        return names[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
      },
      // The bar's amount in EUR, compact; "—" for a month with nothing.
      phBarText(b) {
        return Math.abs(b.amountEur) < 0.5 ? '—' : window.formatMoneyCompact(b.amountEur, 'EUR', this.currencies);
      },
      phBarWidth(b) {
        const max = this.phBarMax;
        return (max > 0 ? Math.max(0, Math.min(100, (b.amountEur / max) * 100)) : 0) + '%';
      },
      phBarLabel(b) {
        return this.phMonthLong(b.month) + ': ' + (Math.abs(b.amountEur) < 0.5 ? 'nothing phased' : window.formatMoney(b.amountEur, 'EUR', this.currencies, { rounded: true }));
      },
      // A row of the month sheet: its EUR amount in that month, whole units with the symbol.
      phSheetAmount(r) { return window.formatMoney(r.amountEur, 'EUR', this.currencies, { rounded: true }); },
      // The month sheet's amount in Weighted: both amounts in the title.
      phSheetRowTitle(r) {
        return this.phWeights
          ? window.formatMoney(r.amountEur, 'EUR', this.currencies) + ' weighted · ' + window.formatMoney(r.realEur, 'EUR', this.currencies) + ' real'
          : null;
      },
      // `which` is 'filters', 'undated' or { month }; the opener gets the focus back when the sheet closes.
      openPhSheet(which, ev) {
        this.closeMenu(false);
        this._phSheetOrigin = ev && ev.currentTarget ? ev.currentTarget : null;
        this.phSheet = which;
        this.$nextTick(() => {
          const btn = this.$refs.phSheetClose;
          if (btn && btn.focus) btn.focus();
        });
      },
      closePhSheet(focus = true) {
        if (!this.phSheet) return;
        this.phSheet = null;
        const el = this._phSheetOrigin;
        this._phSheetOrigin = null;
        if (!focus) return;
        this.$nextTick(() => { if (el && el.isConnected && el.focus) el.focus(); });
      },
      // Tab wraps inside the sheet (the page behind it is not reachable).
      onPhSheetKeydown(e) {
        if (e.key !== 'Tab') return;
        const items = [...e.currentTarget.querySelectorAll('button, a[href]')].filter(x => !x.disabled);
        if (!items.length) { e.preventDefault(); return; }
        const first = items[0];
        const last = items[items.length - 1];
        const inside = e.currentTarget.contains(document.activeElement);
        if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
      },
      // The phone's Proposal phasing ▾ menu: the focus returns to its button, then the kind changes (a kind not read yet is read).
      pickPhKind(kind) {
        this.closeMenu(true);
        this.selectPhasingKind(kind);
      },

      // ── Clients tab ──
      // The POTs of the selected year and As of; the deals are the page's own `nowDeals`. Of overlapping calls only the
      // latest one writes, and a failed read shows a banner with Retry and no figures.
      async loadClients() {
        const token = this._clientsCounter.next();
        const latest = () => this._clientsCounter.isLatest(token);
        const { year, asOf } = this.state;
        const key = year + '|' + asOf;
        this.clientsLoading = true;
        this.clientsError = null;
        try {
          const answer = await Api.pipelineReporting.pots(year, asOf);
          if (!latest()) return;
          this.clientsPots = answer;
          this.clientsKey = key;
          this.clientsLoading = false;
        } catch (e) {
          if (!latest()) return;
          this.clientsPots = null;
          this.clientsError = e || new Error('The clients could not be loaded.');
          this.clientsLoading = false;
        }
      },
      // The opened rows of the Clients table, by key: 'pot:<potId>', 'nopot', 'nopot:<clientId>' (see clientKey).
      isClOpen(key) { return !!this.clExpanded[key]; },
      toggleClRow(key) { this.clExpanded = { ...this.clExpanded, [key]: !this.clExpanded[key] }; },
      // A phone card: one open at a time, a second tap closes it.
      toggleClCard(key) { this.clExpanded = this.clExpanded[key] ? {} : { [key]: true }; },
      // The row action (POT details) does not touch clExpanded: the button sits outside the row toggle.
      projectStatusClass(status) {
        const map = { 'Not started yet': 'is-not-started', Started: 'is-started', 'Started At Risk': 'is-at-risk', 'Put on hold': 'is-on-hold', Completed: 'is-completed' };
        return map[status] || 'is-not-started';
      },
      // "Owner · N days in stage" of a phone card: the part after the owner.
      phoneDays(p) { return p.daysText === '—' ? 'Days in stage not recorded' : p.daysText + ' in stage'; },
      // POT details drawer: opened from the row button; the Deal history drawer closes first (one drawer at a time).
      openPotDetails(potId, ev) {
        this.closeMenu(false);
        if (this.drawer.open) {
          this._dealToken++;
          this.drawer = { open: false, loading: false, error: '', costGridId: null, answer: null };
        }
        this._potOrigin = ev && ev.currentTarget ? ev.currentTarget : null;
        this.potDrawer = { open: true, potId };
        this.$nextTick(() => this.focusPotDrawer());
      },
      // `focus`: the focus goes back to the POT details button; a selection change closes it without, the control used keeps it.
      closePotDetails(focus) {
        if (!this.potDrawer.open) return;
        this.potDrawer = { open: false, potId: null };
        if (!focus) return;
        this.$nextTick(() => {
          const el = this._potOrigin;
          if (el && el.isConnected && el.focus) el.focus();
        });
      },
      focusPotDrawer() {
        const btn = [this.$refs.potClose, this.$refs.potBack].find(b => b && getComputedStyle(b).display !== 'none');
        if (btn) btn.focus();
      },
      onPotKeydown(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closePotDetails(true); return; }
        this.onDrawerKeydown(e, true);
      },
      // By client | By owner: the view and the URL (cview=owner only for By owner).
      setClView(view) {
        if (!['pot', 'owner'].includes(view) || view === this.state.cview) return;
        this.state = { ...this.state, cview: view };
        if (this._lastUrl) this._lastUrl = { ...this._lastUrl, cview: view === 'owner' ? 'owner' : null };
        this.syncUrl();
      },
      // The filters of the Clients tab: local to the page, never in the URL, reset by a year change.
      toggleClStage(stage) {
        const on = this.clientFilters.stages;
        const stages = on.includes(stage) ? on.filter(s => s !== stage) : [...on, stage];
        this.clientFilters = { ...this.clientFilters, stages };
      },
      clearClStages() { this.clientFilters = { ...this.clientFilters, stages: [] }; },
      setClOwner(id) {
        this.clientFilters = { ...this.clientFilters, ownerId: id || null };
        this.closeMenu(true);
      },
      setClCurrency(code) {
        this.clientFilters = { ...this.clientFilters, currency: code || null };
        this.closeMenu(true);
      },
      // After a new selection's deals are in, a filter value the menus no longer offer is dropped, so the labels and
      // the applied filter agree; the values still offered stay.
      pruneClientFilters() {
        const o = this.clientOptions;
        const f = this.clientFilters;
        const stages = f.stages.filter(s => o.stages.includes(s));
        const ownerId = f.ownerId && o.owners.some(x => x.id === f.ownerId) ? f.ownerId : null;
        const currency = f.currency && o.currencies.includes(f.currency) ? f.currency : null;
        if (stages.length === f.stages.length && ownerId === f.ownerId && currency === f.currency) return;
        this.clientFilters = { stages, ownerId, currency };
      },
      clearClFilters() { this.clientFilters = { stages: [], ownerId: null, currency: null }; },
      clientKey(c) { return 'nopot:' + (c.clientId || 'none'); },
      // The id of the detail row a toggle controls (aria-controls).
      clId(key) { return 'pr-cl-d-' + String(key).replace(/[^A-Za-z0-9_-]/g, '-'); },
      // The achievement bar: the widths of the Committed and Anticipated parts against the POT target, in %, never past 100 together.
      // The Total column: in Weighted the weighted total of the row (the column is then titled "Weighted"), else the real total.
      clTot(o) { return this.clWeights && o.weightedText !== undefined ? o.weightedText : o.totalText; },
      achBar(r) {
        if (!(r.target > 0)) return { c: 0, a: 0 };
        const c = Math.min(100, Math.round(r.committed / r.target * 1000) / 10);
        const a = Math.min(100 - c, Math.round(r.anticipated / r.target * 1000) / 10);
        return { c, a };
      },
      // ←/→ move the focus between the four tabs (wrapping), Home/End go to the first/last; Enter and Space
      // activate through the button's own click.
      onTabKeydown(e) {
        const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
        if (!keys.includes(e.key)) return;
        e.preventDefault();
        const tabs = [...e.currentTarget.querySelectorAll('[role="tab"]')];
        const at = Math.max(0, tabs.indexOf(document.activeElement));
        const last = TAB_ORDER.length - 1;
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? last
          : e.key === 'ArrowRight' ? (at + 1) % TAB_ORDER.length : (at + last) % TAB_ORDER.length;
        if (tabs[next]) tabs[next].focus();
      },

      // ── failed month-end Retry ──
      async retryMonthEnd() {
        if (this.retrying) return;
        this.retrying = true;
        this.retryMessage = '';
        const asOfText = this.failedDayText;
        try {
          const out = await window.apiSave('POST', '/pipeline-snapshots/retry');
          if (out.kind === 'ok') {
            await this.reloadAfterWrite();
            this.statusMessage = 'Month-end snapshot of ' + asOfText + ' taken.';
          } else if (out.kind === 'error' && out.status === 409 && out.data && out.data.code === 'SNAPSHOT_EXISTS') {
            await this.reloadAfterWrite();
            this.statusMessage = 'The ' + asOfText + ' month-end snapshot already exists.';
          } else if (out.kind === 'error' && out.status === 409 && out.data && out.data.code === 'SNAPSHOT_BUSY') {
            this.retryMessage = out.message;
          } else {
            // the attempt may have failed again: the reloaded list carries the new error
            this.retryMessage = out.message;
            await this.reloadAfterWrite();
          }
        } finally {
          this.retrying = false;
        }
      },

      // ── Evolution card: view, options, selection ──
      // These change what is shown, not what is loaded: the URL is rewritten and nothing is requested.
      setEvo(patch) {
        this.state = { ...this.state, evo: { ...this.state.evo, ...patch } };
        this.syncUrl();
      },
      setEvoView(view) {
        if (!['stacked', 'lines', 'table'].includes(view)) return;
        this.setEvo({ view });
      },
      setEvoMix(on) { this.setEvo({ mix: !!on }); },
      setEvoOnRequest(on) { this.setEvo({ onRequest: !!on }); },
      setEvoLost(on) { this.setEvo({ lost: !!on }); },
      // A click, Enter or Space on a month, an on-request snapshot or a table row: As of, and the detail to pin.
      selectEvo(id) {
        const loaded = this.selectAsOf(id);
        this.pinnedDetail = id;
        this.hoverDetail = null;
        // the page redraws once the selection is loaded: the sheet takes the focus then
        if (this.phone) return Promise.resolve(loaded).then(() => this.$nextTick(() => this.focusSheet()));
        return loaded;
      },
      // The series month or on-request snapshot with this id (a month's snapshotId, 'today' included).
      findEvoItem(id) {
        if (id === 'today' && this.series && this.series.baseline) return this.series.baseline;
        for (const m of this.series ? this.series.months : []) {
          if (m.snapshotId === id) return m;
          const o = m.onRequest.find(x => x.id === id);
          if (o) return o;
        }
        return null;
      },
      // ── column detail: popover on hover or focus, pinned region after a click, bottom sheet on a phone ──
      showHover(id, ev) {
        const card = this.$refs.evoCard;
        if (this.phone || !id || !card || !ev || !ev.currentTarget) return;
        const s = ev.currentTarget.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        const w = Math.min(POPOVER_WIDTH, c.width - 2 * POPOVER_MARGIN);
        const left = Math.max(POPOVER_MARGIN, Math.min(s.left - c.left + s.width / 2 - w / 2, c.width - w - POPOVER_MARGIN));
        const top = Math.max(POPOVER_MARGIN, Math.min(s.top - c.top + 28, c.height - POPOVER_HEIGHT - POPOVER_MARGIN));
        this.hoverDetail = { id, left, top };
        // the estimate above is only a first guess: once shown, clamp again by the popover's real height
        this.$nextTick(() => {
          const pop = document.getElementById('pr-evo-pop');
          const h = pop ? pop.offsetHeight : 0;
          if (!(h > 0) || !this.hoverDetail || this.hoverDetail.id !== id) return;
          const clamped = Math.max(POPOVER_MARGIN, Math.min(top, c.height - h - POPOVER_MARGIN));
          if (clamped !== this.hoverDetail.top) this.hoverDetail = { id, left, top: clamped };
        });
      },
      hideHover() { this.hoverDetail = null; },
      // Sold vs planned: the tooltip of a month area, placed under the area inside the card (as showHover does for the Evolution).
      showSvpHover(m, ev) {
        const card = this.$refs.phForecastCard;
        if (this.phone || !m || !card || !ev || !ev.currentTarget) return;
        const s = ev.currentTarget.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        const w = Math.min(SVP_POPOVER_WIDTH, c.width - 2 * POPOVER_MARGIN);
        const left = Math.max(POPOVER_MARGIN, Math.min(s.left - c.left + s.width / 2 - w / 2, c.width - w - POPOVER_MARGIN));
        const top = Math.max(POPOVER_MARGIN, Math.min(s.top - c.top + s.height * 0.45, c.height - SVP_POPOVER_HEIGHT - POPOVER_MARGIN));
        this.svpHover = { month: m.month, left, top };
        this.$nextTick(() => {
          const pop = document.getElementById('pr-svp-pop');
          const h = pop ? pop.offsetHeight : 0;
          if (!(h > 0) || !this.svpHover || this.svpHover.month !== m.month) return;
          const clamped = Math.max(POPOVER_MARGIN, Math.min(top, c.height - h - POPOVER_MARGIN));
          if (clamped !== this.svpHover.top) this.svpHover = { month: m.month, left, top: clamped };
        });
      },
      hideSvpHover() { this.svpHover = null; },
      svpDescribedBy(month) { return this.svpHover && this.svpHover.month === month ? 'pr-svp-pop' : null; },
      describedBy(id) { return this.hoverDetail && this.hoverDetail.id === id ? 'pr-evo-pop' : null; },
      closeDetail() {
        const id = this.pinnedDetail;
        this.pinnedDetail = null;
        this.$nextTick(() => {
          const el = id && this.$el && this.$el.querySelector ? this.$el.querySelector('[data-evo-id="' + id + '"]') : null;
          if (el && el.focus) el.focus();
        });
      },
      focusSheet() {
        const btn = this.$refs.detailClose;
        if (btn && btn.focus) btn.focus();
      },
      // Esc: the popover first; on a phone the sheet too (a pinned region on a wide screen is closed by its ✕)
      onEscape(e) {
        if (this.phSheet) { e.preventDefault(); this.closePhSheet(); return; }
        if (this.phUndatedOpen) { e.preventDefault(); this.closePhUndated(true); return; }
        // A drawer closes on Esc even when the focus has left it (a click on plain text puts it on the body).
        if (this.potDrawer.open) { e.preventDefault(); this.closePotDetails(true); return; }
        if (this.drawer.open) { e.preventDefault(); this.closeDeal(); return; }
        if (this.hoverDetail) { this.hideHover(); return; }
        if (this.svpHover) { this.hideSvpHover(); return; }
        if (this.phone && this.pinnedDetail) { e.preventDefault(); this.closeDetail(); }
      },
      // The sheet has one control: Tab stays on it.
      onSheetKeydown(e) {
        if (this.phone && e.key === 'Tab') e.preventDefault();
      },
      // The axis text of a Lines band: the Baseline (with its day under it), or the series month it stands on.
      lineBandLabel(h) { return h.month === 0 ? 'Baseline' : this.series.months[h.month - 1].label; },
      lineBandSub(h) { return h.month === 0 && this.series.baseline ? this.shortDay(this.series.baseline.asOf) : ''; },
      stackTop(c) { return c.segments.length ? c.segments[c.segments.length - 1].y : this.box.bottom; },
      shortDay(iso) { return window.formatDayText(iso).replace(/, \d{4}$/, ''); },
      // The accessible name of an on-request snapshot: its day and label, from the series.
      onRequestLabel(id) {
        let item = null;
        for (const m of this.series ? this.series.months : []) item = item || m.onRequest.find(o => o.id === id) || null;
        if (!item) return 'On request snapshot. View this snapshot';
        return 'On request ' + this.shortDay(item.asOf) + (item.label ? ' · ' + item.label : '') + '. View this snapshot';
      },
      // The accessible name of a table row: its day, then each column, then the action.
      rowLabel(r) {
        const cols = this.evoRows.columns;
        const head = (r.kind === 'onRequest' ? 'On request ' : '') + r.dateText + (r.label ? ' · ' + r.label : '');
        return head + ': ' + cols.map((c, i) => c + ' ' + r.cells[i]).join(', ') + '. ' + (r.kind === 'today' || r.kind === 'baseline' ? 'View today' : 'View this snapshot');
      },

      // ── Take snapshot (Spec 6): the modal, its focus and the outcomes of the POST ──
      openSnapshotModal(origin) {
        if (this.readOnly || this.controlsDisabled || this.snapModal.open) return;
        this._modalOrigin = origin || null;
        this.snapModal = { open: true, label: '', sending: false, error: '', unknown: false };
        this.$nextTick(() => { const f = this.$refs.snapLabel; if (f) f.focus(); });
      },
      closeSnapshotModal() {
        if (this.snapModal.sending) return;
        this.snapModal = { open: false, label: '', sending: false, error: '', unknown: false };
        this.$nextTick(() => {
          // the origin may be gone (Take first snapshot leaves once a snapshot exists): the head button is the fallback
          let el = this._modalOrigin;
          if (!el || !el.isConnected || el.disabled) el = this.$refs.takeBtn;
          if (el && el.focus) el.focus();
        });
      },
      onModalKeydown(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeSnapshotModal(); return; }
        if (e.key !== 'Tab') return;
        // keep Tab inside the dialog
        const items = [...e.currentTarget.querySelectorAll('input, button, [href]')].filter(x => !x.disabled);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      },
      async submitSnapshot() {
        const m = this.snapModal;
        if (m.sending) return;
        m.sending = true;
        m.error = '';
        m.unknown = false;
        let out;
        try {
          out = await window.apiSave('POST', '/pipeline-snapshots', { label: m.label });
        } finally {
          m.sending = false;
        }
        if (out.kind === 'ok') {
          const day = out.data && out.data.asOf ? window.formatDayText(out.data.asOf) : this.todayDayText;
          this.closeSnapshotModal();
          await this.reloadAfterWrite();
          this.statusMessage = 'Snapshot of ' + day + ' taken.';
        } else if (out.kind === 'unknown') {
          m.unknown = true;
          m.error = out.message;
        } else if (out.kind === 'error' && out.status === 429) {
          m.error = 'You have taken several snapshots in a short time. Try again in a few minutes.';
        } else {
          m.error = out.message;   // rule refusals and any other error carry the server's message
        }
      },
      reloadPage() { window.location.reload(); },

      // ── Movements: Between dates | Over the year ──
      // Changes what the card shows and the URL; the year grid is asked only when Over the year opens.
      setMovView(view) {
        if (!['between', 'year'].includes(view) || view === this.state.mov) return;
        this.state = { ...this.state, mov: view };
        if (this._lastUrl) this._lastUrl = { ...this._lastUrl, mov: view === 'year' ? 'year' : null };
        this.syncUrl();
        if (view === 'year') return this.loadYearGrid(this.state.year);
      },
      // The grid of `year`, from the per-year cache or one request. A failed request is not cached, so Retry asks again;
      // only the latest call writes, so a slower answer of a year left meanwhile is dropped.
      async loadYearGrid(year) {
        const token = this._yearToken = (this._yearToken || 0) + 1;
        const cache = this._yearGrids || (this._yearGrids = new Map());
        if (this.yearGrid.year !== year) this.gridClient = null;   // a client of the year left may not be in this one
        if (cache.has(year)) {
          this.yearGrid = { year, loading: false, error: null, data: cache.get(year) };
          this.dropGoneGridClient();
          return;
        }
        this.yearGrid = { year, loading: true, error: null, data: null };
        const gen = this._yearGen || 0;
        try {
          const data = await Api.pipelineReporting.yearGrid(year);
          // an answer asked before a write (Take snapshot, Retry) is stale: neither cached nor drawn
          if (gen !== (this._yearGen || 0)) return;
          cache.set(year, data);
          if (token !== this._yearToken) return;
          this.yearGrid = { year, loading: false, error: null, data };
          this.dropGoneGridClient();
        } catch (e) {
          if (token !== this._yearToken) return;
          this.yearGrid = { year, loading: false, error: e || new Error('The year grid could not be loaded.'), data: null };
        }
      },
      retryYearGrid() { return this.loadYearGrid(this.state.year); },
      // The Client filter is dropped when the loaded grid no longer has that client, so the menu never reads "All clients" under a filter.
      dropGoneGridClient() {
        if (this.gridClient == null || !this.gridModel) return;
        if (!this.gridModel.clients.some(c => c.id === this.gridClient)) this.gridClient = null;
      },
      // Sort and filters of the year grid: local to the page, never in the URL.
      setGridSort(key) {
        if (GRID_SORTS.some(o => o.key === key)) this.gridSort = key;
        this.closeMenu(true);
      },
      selectGridClient(id) {
        this.gridClient = id == null ? null : id;
        this.closeMenu(true);
      },
      // Ticked = included. Every box ticked is stored as [] (the default); none ticked as the no-match marker.
      gridStageOn(key) { return this.gridStages.length === 0 || this.gridStages.includes(key); },
      toggleGridStage(key) {
        const keys = GRID_STAGES.map(s => s.key);
        const on = new Set(this.gridStages.length === 0 ? keys : this.gridStages.filter(k => keys.includes(k)));
        if (on.has(key)) on.delete(key); else on.add(key);
        this.gridStages = on.size === keys.length ? [] : on.size === 0 ? [GRID_NO_STAGE] : keys.filter(k => on.has(k));
      },
      clearGridFilters() {
        this.gridStages = [];
        this.gridClient = null;
      },
      // A click on a grid row outside its button: the drawer opens as from the button, which gets the focus back on close.
      openGridRow(costGridId, ev) {
        const row = ev && ev.currentTarget;
        const origin = (row && row.querySelector && row.querySelector('.pr-yg-open')) || row || null;
        return this.openDeal(costGridId, { currentTarget: origin });
      },

      // ── Deal history drawer (Spec 5.2): opened from a deal name in Movements ──
      async openDeal(costGridId, ev) {
        this.closePotDetails(false);
        this._drawerOrigin = (ev && ev.currentTarget) || null;
        this.drawer = { open: true, loading: false, error: '', costGridId, answer: null };
        this.$nextTick(() => this.focusDrawer());
        await this.loadDeal(costGridId);
      },
      // The answer comes from the per-deal cache or one request; only the latest call (and an open drawer) writes.
      async loadDeal(costGridId) {
        const token = ++this._dealToken;
        const cached = this._historyCache.get(costGridId);
        if (cached) {
          this.drawer = { ...this.drawer, loading: false, error: '', answer: cached };
          return;
        }
        this.drawer = { ...this.drawer, loading: true, error: '', answer: null };
        try {
          const answer = await Api.pipelineReporting.dealHistory(costGridId);
          if (token !== this._dealToken) return;
          this._historyCache.set(costGridId, answer);
          this.drawer = { ...this.drawer, loading: false, answer };
        } catch (e) {
          if (token !== this._dealToken) return;
          this.drawer = { ...this.drawer, loading: false, error: (e && e.message) || 'The deal history could not be loaded.' };
        }
      },
      retryDeal() { return this.loadDeal(this.drawer.costGridId); },
      closeDeal() {
        if (!this.drawer.open) return;
        this._dealToken++;
        this.drawer = { open: false, loading: false, error: '', costGridId: null, answer: null };
        this.$nextTick(() => {
          const el = this._drawerOrigin;
          if (el && el.isConnected && el.focus) el.focus();
        });
      },
      // The first visible close control: the X on desktop, the back arrow on a phone.
      focusDrawer() {
        const btn = [this.$refs.drawerClose, this.$refs.drawerBack].find(b => b && getComputedStyle(b).display !== 'none');
        if (btn) btn.focus();
      },
      onDrawerKeydown(e, trapOnly) {
        if (!trapOnly && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeDeal(); return; }
        if (e.key !== 'Tab') return;
        const items = [...e.currentTarget.querySelectorAll('button, a[href]')]
          .filter(x => !x.disabled && getComputedStyle(x).display !== 'none');
        if (!items.length) { e.preventDefault(); return; }
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || !e.currentTarget.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !e.currentTarget.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
      },
      // Text anchor of a date label under the fee line, so the end labels stay inside the box.
      anchorOf(x) { return x < 40 ? 'start' : x > 480 ? 'end' : 'middle'; },

      // ── Snapshots tab / Target history helpers ──
      dayText(iso) { return window.formatDayText(iso); },
      kindPill(r) { return r.kind === 'on_request' ? 'On request' : 'Month-end'; },
      kindClass(r) { return r.kind === 'on_request' ? 'is-on-request' : 'is-month-end'; },
      enteredText(rev) {
        const day = new Date(rev.enteredAt).toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
        return 'Entered ' + window.formatDayText(day) + (rev.enteredBy && rev.enteredBy.name ? ' by ' + rev.enteredBy.name : '');
      },
      previousTarget(rev) { return rev.change === null || rev.change === undefined ? null : rev.amount - rev.change; },
      backToToday() { return this.selectAsOf('today'); },
      // Total / Weighted changes what is shown, not what is loaded: no request.
      // On the Snapshots tab the switch is disabled: the table shows both, and the choice stays as it was.
      setReading(reading) {
        if (this.state.tab === 'snapshots') return;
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
      toggleMenu(name, ev) {
        if (this.openMenu === name) { this.closeMenu(true); return; }
        this.openMenu = name;
        this.$nextTick(() => {
          // Only one .pr-listbox exists at a time, so a document-wide query finds the open menu.
          const box = document.querySelector('.pr-listbox');
          const target = box && (box.querySelector('.pr-option.is-selected') || box.querySelector('.pr-option'));
          if (target) target.focus({ preventScroll: true });
        });
      },
      closeMenu(focusButton) {
        const name = this.openMenu;
        this.openMenu = null;
        if (focusButton && name) {
          this.$nextTick(() => {
            const refs = { year: 'yearBtn', compare: 'compareBtn', gsort: 'gsortBtn', gclient: 'gclientBtn', clstage: 'clStageBtn', clowner: 'clOwnerBtn', clcur: 'clCurBtn', phclient: 'phClientBtn', phpot: 'phPotBtn', phkind: 'phKindBtn' };
            const btn = this.$refs[refs[name] || 'asOfBtn'];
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

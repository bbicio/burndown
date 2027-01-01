import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rawReadFileSync } from '../../scripts/lib/page-source.setup.mjs';

const read = f => readFileSync(join(process.cwd(), f), 'utf8');
const served = rawReadFileSync(join(process.cwd(), 'program.html'), 'utf8');
const html = read('program.html');
const js = read('js/pages/program.js');
const timeline = html.slice(html.indexOf('<div class="pg-timeline">'), html.indexOf('<div class="pg-timeline-legend">'));
const legend = html.slice(html.indexOf('<div class="pg-timeline-legend">'), html.indexOf('</template>', html.indexOf('<div class="pg-timeline-legend">')));

describe('program.html Timeline with the Smartsheet readings', () => {
  it('loads the timeline modules before the page script, with the bumped versions', () => {
    const sv = served.indexOf('src="js/lib/schedule-view.js?v=1"');
    const pt = served.indexOf('src="js/lib/program-timeline.js?v=2"');
    const page = served.indexOf('src="js/pages/program.js?v=5"');
    expect(sv).toBeGreaterThan(-1);
    expect(pt).toBeGreaterThan(-1);
    expect(page).toBeGreaterThan(Math.max(sv, pt));
    expect(served).toContain('css/portfolio.css?v=11');
  });
  it('draws rows from timelineBarsData with the source label, phases and milestones', () => {
    expect(timeline).toContain('v-for="bar in timelineBarsData"');
    expect(timeline).toContain('{{ bar.label }}');
    expect(timeline).toMatch(/v-for="[^"]+ in bar\.phases"/);
    expect(timeline).toMatch(/v-for="[^"]+ in bar\.milestones"/);
    expect(timeline).toContain('timelineAxisData.months');
  });
  it('never renders HTML from the sheet', () => {
    expect(timeline).not.toContain('v-html');
    expect(html).not.toMatch(/class="pr-sched-tip"[^]*?v-html/);
  });
  it('adds Phase and Milestone to the legend only when a bar draws them', () => {
    expect(legend).toMatch(/v-if="timelineHasPhases"[^>]*>[^]*?Phase/);
    expect(legend).toMatch(/v-if="timelineHasMilestones"[^>]*>[^]*?Milestone/);
    expect(js).toContain('timelineHasPhases()');
    expect(js).toContain('timelineHasMilestones()');
  });
  it('says the readings are loading before saying the program has no dated projects', () => {
    const loading = html.indexOf('Loading the Smartsheet readings');
    const empty = html.indexOf(`v-else-if="layout === 'timeline'" class="pg-empty-chart">No dated projects in this program`);
    expect(loading).toBeGreaterThan(-1);
    expect(loading).toBeLessThan(empty);
    expect(html).toMatch(/v-else-if="layout === 'timeline' && schedulesPending"/);
    expect(js).toContain('schedulesPending()');
  });
  it('enables the Timeline button with at least one project, not with the PDash range', () => {
    const btn = html.match(/<button[^>]*pg-view-btn-timeline[^>]*>/)[0];
    expect(btn).toContain('children.length');
    expect(btn).not.toContain('rangeData');
  });
  it('shows the tooltip with the Schedule card classes', () => {
    expect(html).toContain('class="pr-sched-tip"');
  });
});

describe('js/pages/program.js reads the saved readings only', () => {
  it('reads each project with apiFetch on the schedule route, in the background', () => {
    expect(js).toMatch(/apiFetch\(`[^`]*\/smartsheet\/schedule`, \{ background: true \}\)/);
  });
  it('never writes and never refreshes', () => {
    expect(js).not.toContain('apiSave');
    expect(js).not.toContain('/refresh');
  });
  it('builds the bars from scheduleTimelineBars on the joined axis', () => {
    expect(js).toContain('scheduleTimelineBars(');
    expect(js).toContain('timelineAxis(');
    expect(js).toContain('dayLeftPct(');
  });
});

import { run, isMain, stripCssComments } from './ratchet.mjs';

const TIER = /(?:^|[-_])(?:tier(?:lbl|label|chip|badge|pill)?|risk-?(?:pill|chip|badge)|sev(?:erity)?-?(?:chip|badge|pill))(?:$|[-_])/;
const TABS = /(?:^|[-_])(?:tabs?|tablist)(?:$|[-_])/;
const SECTION = /(?:^|[-_])(?:sec|section|rail|panel|col|left)[-_]+(?:head|header|hd|title|label|lbl|kicker)$/;
const TABLIST_JSX = /\brole=["'{`]+tablist\b/g;

function definedClasses(css) {
  const out = new Set();
  for (const [, selector] of stripCssComments(css).matchAll(/([^{}]+)\{/g)) {
    if (selector.trim().startsWith('@')) continue;
    for (const [, name] of selector.matchAll(/\.(-?[a-zA-Z_][\w-]*)/g)) if (!name.startsWith('gp-')) out.add(name);
  }
  return [...out];
}

export function countBlocks(text, file = '') {
  if (!file.endsWith('.css')) return { tabs: (text.match(TABLIST_JSX) || []).length };
  const names = definedClasses(text);
  return {
    tierChip: names.filter((n) => TIER.test(n) && !n.includes('source-tier')).length,
    tabs: names.filter((n) => TABS.test(n)).length,
    sectionHeader: names.filter((n) => SECTION.test(n)).length,
  };
}

export const skipSharedUi = (rel) => rel.startsWith('shared/ui/');

if (isMain(import.meta.url)) {
  process.exitCode = run({
    name: 'shared_blocks',
    title: 'hand-made shared blocks',
    count: countBlocks,
    skip: skipSharedUi,
    note: 'Per-file count of hand-made tier chips / tab lists / section headers outside shared/ui (see quality/check_shared_blocks.mjs). Counts may only fall; lower them with --lower after moving to the shared block.',
    advice: 'use TierChip, PhoneTabs or SectionHeader from shared/ui (or extend them) instead of a new class',
  });
}

'use strict';

const ENTITY_TITLE_PREFIX = /^(the\s+)?(president|vice[- ]president|prime minister|pm|mr|mrs|ms|dr|sir|king|queen|general|senator|governor|secretary|foreign minister|defense minister|defence minister|minister|chancellor|ambassador|pope)\s+/i;
const ENTITY_ORG_SUFFIX = /\s+(administration|government|govt|regime|cabinet|ministry|authorities|officials?)$/i;
const ACTOR_ALIASES = {
  'donald trump': 'trump', 'donald j trump': 'trump',
  'joe biden': 'biden', 'joseph biden': 'biden',
  'vladimir putin': 'putin',
  'volodymyr zelensky': 'zelensky', 'volodymyr zelenskyy': 'zelensky', 'zelenskyy': 'zelensky',
  'benjamin netanyahu': 'netanyahu',
  'narendra modi': 'modi',
  'emmanuel macron': 'macron',
  'keir starmer': 'starmer',
  'recep tayyip erdogan': 'erdogan', 'tayyip erdogan': 'erdogan',
  'ali khamenei': 'khamenei', 'ayatollah ali khamenei': 'khamenei',
  'masoud pezeshkian': 'pezeshkian',
  'giorgia meloni': 'meloni',
  'viktor orban': 'orban',
  'luiz inacio lula da silva': 'lula', 'lula da silva': 'lula',
  'javier milei': 'milei',
  'nicolas maduro': 'maduro',
  'ursula von der leyen': 'von der leyen',
  'antonio guterres': 'guterres',
};
function normalizeEntity(s) {
  let e = String(s || '').toLowerCase().trim();
  e = e.replace(/^the\s+/, '');
  e = e.replace(ENTITY_ORG_SUFFIX, '');
  e = e.replace(ENTITY_TITLE_PREFIX, '');
  e = e.trim();
  return ACTOR_ALIASES[e] || e;
}

module.exports = { normalizeEntity };

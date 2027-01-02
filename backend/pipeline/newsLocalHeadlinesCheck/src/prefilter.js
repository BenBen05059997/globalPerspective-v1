'use strict';

const ISSUE_SHELL_PATTERNS = [
  /^\s*روزنامه\s+\S+.*شماره\s*[\d۰-۹]+/u,
  /^\s*صفحه\s+اول\s+روزنامه/u,
  /^\s*(?:جريدة|صحيفة)\s+\S+.*العدد\s*[\d٠-٩]+/u,
  /^\s*(?:front\s+page|e-?paper|print\s+edition|édition\s+du|portada\s+del)\b.*(?:\d{1,2}\s+\w+|\d{4})/i,
];

const BROADCAST_SHELL_PATTERNS = [
  /^\s*(?:24h\s+pujadas|jt\s+de\s+\d{1,2}h|le\s+\d{1,2}h\d{0,2}|journal\s+de\s+\d{1,2}h)\s+(?:du\s+)?(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/i,
  /^\s*(?:full\s+episode|broadcast\s+of|newshour\s+full\s+episode)\b.*(?:\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})/i,
];

const BARE_DATE_ONLY_PATTERNS = [
  /^\s*(?:آخر|أول|بداية|نهاية)?\s*(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|كانون\s+الثاني|شباط|آذار|نيسان|أيار|حزيران|تموز|آب|أيلول|تشرين\s+الأول|تشرين\s+الثاني|كانون\s+الأول)\s*[\d٠-٩]*\s*$/u,
  /^\s*(?:january|february|march|april|may|june|july|august|september|october|november|december)\s*\d{0,2},?\s*\d{0,4}\s*$/i,
  /^\s*\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\s*$/,
];

function prefilterItem(entry) {
  const item = entry && entry.item ? entry.item : entry;
  const headline = typeof item?.headline === 'string' ? item.headline.trim() : '';
  if (!headline) return { pass: false, reason: 'empty_headline' };

  for (const re of ISSUE_SHELL_PATTERNS) {
    if (re.test(headline)) return { pass: false, reason: 'issue_header_shell' };
  }
  for (const re of BROADCAST_SHELL_PATTERNS) {
    if (re.test(headline)) return { pass: false, reason: 'broadcast_programme_shell' };
  }
  for (const re of BARE_DATE_ONLY_PATTERNS) {
    if (re.test(headline)) return { pass: false, reason: 'bare_date_shell' };
  }
  return { pass: true, reason: null };
}

module.exports = { prefilterItem };

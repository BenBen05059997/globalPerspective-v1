export function buildDeadlines(forecast) {
  if (!forecast?.scenarios?.length) return [];
  const out = [];
  for (const scenario of forecast.scenarios) {
    for (const trig of scenario.triggers || []) {
      if (!trig.deadline) continue;
      out.push({
        id: trig.id || `${scenario.label}-${trig.deadline}`,
        label: trig.text,
        deadline: trig.deadline,
        verdict: trig.verdict || null,
        scenarioLabel: scenario.label,
        ...(trig.question === true ? { question: true, qid: trig.qid, p: trig.p, source: trig.source, scoring: trig.scoring, state: trig.state } : {}),
      });
    }
  }
  return out.sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
}

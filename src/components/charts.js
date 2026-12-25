export function charts(entries, esc) {
  const fuel = entries.filter(e => e.values?.autoFuel !== '' && e.values?.autoFuel != null && Number.isFinite(Number(e.values.autoFuel)));
  const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const byTeam = new Map(), byMatch = new Map();
  for (const entry of fuel) {
    const value = Number(entry.values.autoFuel);
    if (!byTeam.has(entry.team)) byTeam.set(entry.team, []);
    if (!byMatch.has(entry.match)) byMatch.set(entry.match, []);
    byTeam.get(entry.team).push(value);
    byMatch.get(entry.match).push(value);
  }
  const teams = [...byTeam].map(([team, values]) => [team, average(values)]).sort((a, b) => String(a[0]).localeCompare(String(b[0]), undefined, { numeric: true }));
  const matches = [...byMatch].map(([match, values]) => [match, average(values)]).sort((a, b) => Number(a[0]) - Number(b[0]));
  const maxTeam = Math.max(1, ...teams.map(([, value]) => value));
  const red = entries.filter(e => e.values?.alliance === 'Red').length;
  const blue = entries.filter(e => e.values?.alliance === 'Blue').length;
  const allianceTotal = red + blue;
  const maxMatch = Math.max(1, ...matches.map(([, value]) => value));
  const points = matches.map(([, value], i) => `${matches.length === 1 ? 50 : i * 100 / (matches.length - 1)},${100 - Math.max(0, value) * 100 / maxMatch}`).join(' ');
  return `<section aria-label="Charts"><h2>Charts</h2><div class="grid">
    <div class="panel"><h3>Average auto fuel by team</h3>${teams.length ? teams.map(([team, value]) => `<div>Team ${esc(team)}: ${value.toFixed(1)}<div class="chart-bar" style="width:${Math.max(0, value) * 100 / maxTeam}%"></div></div>`).join('') : '<p>No auto fuel data.</p>'}</div>
    <div class="panel"><h3>Alliance entries</h3>${allianceTotal ? `<div class="chart-pie" role="img" aria-label="Red ${red}, Blue ${blue}" style="background:conic-gradient(#d62828 0 ${red * 100 / allianceTotal}%,#1d5fd1 0)"></div><p>Red: ${red} &middot; Blue: ${blue}</p>` : '<p>No alliance data.</p>'}</div>
    <div class="panel full"><h3>Average auto fuel by match</h3>${matches.length ? `<svg class="chart-line" viewBox="-2 -2 104 104" role="img" aria-label="Average auto fuel by match"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>${matches.map(([, value], i) => `<circle cx="${matches.length === 1 ? 50 : i * 100 / (matches.length - 1)}" cy="${100 - Math.max(0, value) * 100 / maxMatch}" r="2"/>`).join('')}</svg><p>${matches.map(([match, value]) => `Match ${esc(match)}: ${value.toFixed(1)}`).join(' &middot; ')}</p>` : '<p>No auto fuel data.</p>'}</div>
  </div></section>`;
}

import { TYPES } from '../forms/definitions.js';

export function teamMatches(team, query) {
  const terms = query.split(/[ ,]+/).filter(Boolean);
  return !terms.length || terms.some(term => String(team).startsWith(term));
}

export function formKind(entry, defaultForm) {
  if (entry.formKind === 'default' || entry.formKind === 'custom') return entry.formKind;
  return JSON.stringify(entry.form) === JSON.stringify(defaultForm) ? 'default' : 'unknown';
}

export function parseBackup(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error('Invalid backup: expected a list of teams.');
  const teams = new Set();
  for (const group of data) {
    if (!group || typeof group.team !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(group.team) ||
        teams.has(group.team) || !Array.isArray(group.entries)) {
      throw new Error('Invalid backup: each team must have a unique ID and entries list.');
    }
    teams.add(group.team);
    const ids = new Set();
    for (const entry of group.entries) {
      if (!entry || typeof entry.id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(entry.id) ||
          ids.has(entry.id) || !Array.isArray(entry.form) || !entry.values ||
          typeof entry.values !== 'object' || Array.isArray(entry.values) ||
          !/^\d+$/.test(String(entry.team)) || !/^\d+$/.test(String(entry.match)) ||
          entry.form.some(f => !f || typeof f.id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(f.id) ||
            !Object.hasOwn(TYPES, f.type) || typeof f.label !== 'string' ||
            (f.options !== undefined && (!Array.isArray(f.options) || f.options.some(option => typeof option !== 'string'))))) {
        throw new Error('Invalid backup: an entry is missing required data or has a duplicate ID.');
      }
      ids.add(entry.id);
    }
  }
  return data;
}

export function mergeBackup(existing, incoming) {
  const ids = new Set(existing.map(entry => entry.id));
  const added = incoming.filter(entry => !ids.has(entry.id)).map(entry => ({ ...entry, synced: false }));
  return { entries: [...existing, ...added], added: added.length };
}


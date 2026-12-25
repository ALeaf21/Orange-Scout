import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamMatches, formKind, parseBackup, mergeBackup } from '../src/components/data.js';
import { charts } from '../src/components/charts.js';
import { fields } from '../src/forms/render.js';
import { addEvent, eventForSubmission, eventName, usableEvents } from '../src/components/events.js';

const form = [{ id: 'autoFuel', type: 'counter', label: 'Auto fuel', options: [] }];
const entry = { id: 'abc', team: '222', match: '1', form, values: { autoFuel: '4', alliance: 'Red' }, synced: true };

test('team filters match prefixes and multiple terms', () => {
  assert.equal(teamMatches('222', '2'), true);
  assert.equal(teamMatches('2323', '2'), true);
  assert.equal(teamMatches('2323', '23, 45'), true);
  assert.equal(teamMatches('2323', '32'), false);
  assert.equal(teamMatches('222', ''), true);
});

test('form classification preserves explicit kinds and leaves unknown older forms separate', () => {
  assert.equal(formKind({ ...entry, formKind: 'custom' }, form), 'custom');
  assert.equal(formKind(entry, form), 'default');
  assert.equal(formKind({ ...entry, form: [] }, form), 'unknown');
});

test('backup validation rejects malformed and unsafe fields', () => {
  assert.deepEqual(parseBackup(JSON.stringify([{ team: 'team1', entries: [entry] }])), [{ team: 'team1', entries: [entry] }]);
  assert.throws(() => parseBackup('{}'), /expected a list/);
  assert.throws(() => parseBackup(JSON.stringify([{ team: 'team1', entries: [entry, entry] }])), /duplicate ID/);
  assert.throws(() => parseBackup(JSON.stringify([{ team: 'team1', entries: [{ ...entry, form: [{ ...form[0], id: 'x" autofocus' }] }] }])), /Invalid backup/);
});

test('backup merge retains existing entries and marks new entries unsubmitted', () => {
  const result = mergeBackup([entry], [entry, { ...entry, id: 'def' }]);
  assert.equal(result.added, 1);
  assert.equal(result.entries[0], entry);
  assert.equal(result.entries[1].synced, false);
});

test('charts use entry values and handle empty data', () => {
  const escape = value => String(value);
  const output = charts([entry, { ...entry, match: '2', team: '2323', values: { autoFuel: '6', alliance: 'Blue' } }], escape);
  assert.match(output, /Team 222: 4\.0/);
  assert.match(output, /Red: 1/);
  assert.match(output, /Match 2: 6\.0/);
  assert.match(charts([], escape), /No auto fuel data/);
});

test('form rendering marks required questions and escapes labels', () => {
  const output = fields([{ ...form[0], required: true, label: '<Fuel>' }], {});
  assert.match(output, /&\#60;Fuel&\#62; \*/);
  assert.doesNotMatch(output, /<Fuel>/);
});

test('events enforce the ten-event limit and reject duplicate names', () => {
  const events = addEvent({}, 'one', ' Regional ');
  assert.equal(events.one.name, 'Regional');
  assert.throws(() => addEvent(events, 'two', 'regional'), /already has that name/);
  const full = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`e${i}`, { name: `Event ${i}`, state: 'ready' }]));
  assert.throws(() => addEvent(full, 'new', 'New'), /at most 10/);
});

test('deleted and deleting events become unassigned on submission', () => {
  const team = { events: { a: { name: 'Regional', state: 'ready' }, b: { name: 'Old', state: 'deleting' } } };
  assert.equal(eventForSubmission(team, 'a'), 'a');
  assert.equal(eventForSubmission(team, 'b'), null);
  assert.equal(eventForSubmission(team, 'missing'), null);
  assert.equal(eventName(team, null), 'Unassigned');
  assert.deepEqual(usableEvents(team).map(([id]) => id), ['a']);
});

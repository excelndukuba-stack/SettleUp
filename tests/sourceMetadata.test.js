import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatSourcePageDate,
  isGovernmentDomain,
  prioritizeOfficialSources,
} from '../server/sourceMetadata.js';

test('formats a provider page timestamp as its calendar date', () => {
  assert.equal(formatSourcePageDate('2025-03-15T23:30:00-05:00'), '2025-03-15');
});

test('omits missing or invalid provider dates', () => {
  assert.equal(formatSourcePageDate(''), '');
  assert.equal(formatSourcePageDate(undefined), '');
  assert.equal(formatSourcePageDate('not a date'), '');
  assert.equal(formatSourcePageDate('2025-02-31T10:00:00Z'), '');
  assert.equal(formatSourcePageDate('2025-03-15Tinvalid'), '');
});

test('recognizes official government suffixes without accepting lookalike domains', () => {
  assert.equal(isGovernmentDomain('www.city.gov'), true);
  assert.equal(isGovernmentDomain('services.gov.uk'), true);
  assert.equal(isGovernmentDomain('example.gov.com'), false);
  assert.equal(isGovernmentDomain('examplegovernment.com'), false);
});

test('prioritizes government domains while preserving peer order', () => {
  const sources = [
    { domain: 'first.org', isGovernmentSource: false },
    { domain: 'city.gov', isGovernmentSource: true },
    { domain: 'second.org', isGovernmentSource: false },
  ];

  assert.deepEqual(
    prioritizeOfficialSources(sources).map((source) => source.domain),
    ['city.gov', 'first.org', 'second.org'],
  );
  assert.deepEqual(sources.map((source) => source.domain), ['first.org', 'city.gov', 'second.org']);
});

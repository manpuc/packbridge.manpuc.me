import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from '../i18n/config';
import { DEFAULT_BEDROCK_VERSION_ID, DEFAULT_JAVA_VERSION_ID } from '../pack/versions';
import {
  getAllVersionPages, getRelatedVersionPages, getVersionPageHref,
} from './version-pages';
import { getVersionPageCopy } from './version-pages-i18n';

const pages = getAllVersionPages();

describe('version conversion pages', () => {
  it('has one URL per directed pair of converter IDs', () => {
    expect(pages).toHaveLength(43);
    expect(new Set(pages.map(p => getVersionPageHref('ja', p))).size).toBe(43);
    expect(new Set(pages.map(p => [p.direction, p.from.id, p.to.id].join('/'))).size).toBe(43);
    expect(pages.filter(p => p.direction === 'java-to-bedrock')).toHaveLength(12);
    expect(pages.filter(p => p.direction === 'bedrock-to-java')).toHaveLength(12);
    expect(pages.filter(p => p.direction === 'java-to-java')).toHaveLength(12);
    expect(pages.filter(p => p.direction === 'bedrock-to-bedrock')).toHaveLength(7);
    expect(new Set(pages.map(p => [...p.notes].sort().join('/'))).size).toBe(43);
  });

  it('keeps published slugs separate from display labels and converter IDs', () => {
    for (const [java, bedrock, jId, bId] of [
      ['26.4', '26.7', '26.4.0', '1.26.70'],
      ['26.3', '26.6', '26.3.0', '1.26.60'],
      ['1.21.4', '1.21.5', '1.21.4', '1.21.50'],
      ['1.20.4', '1.20.8', '1.20.3', '1.20.80'],
      ['1.16.5', '1.16.2', '1.16.2', '1.16.0'],
    ]) {
      const pair = pages.find(p => p.direction === 'java-to-bedrock' && p.pairSlug === `${java}-to-${bedrock}`)!;
      expect([pair.from.id, pair.to.id]).toEqual([jId, bId]);
      expect(getRelatedVersionPages(pair).reversePair?.pairSlug).toBe(`${bedrock}-to-${java}`);
    }
    expect(pages.find(p => p.pairSlug === '1.21.5-to-26.7')?.from.label).toBe('1.21.50');
    expect(pages.find(p => p.pairSlug === '26.7-to-1.21.50')?.to.id).toBe('1.21.50');
  });

  it('features the default pair and the previous pair without retargeting fixed URLs', () => {
    expect(pages.slice(0, 4).map(p => [p.from.id, p.to.id])).toEqual([
      [DEFAULT_JAVA_VERSION_ID, DEFAULT_BEDROCK_VERSION_ID],
      [DEFAULT_BEDROCK_VERSION_ID, DEFAULT_JAVA_VERSION_ID],
      ['26.3.0', '1.26.60'], ['1.26.60', '26.3.0'],
    ]);
  });

  it('distinguishes updates from downgrades inside the same edition', () => {
    const updates = pages.filter(p => p.kind === 'update');
    const downgrades = pages.filter(p => p.kind === 'downgrade');
    expect(updates).toHaveLength(10);
    expect(downgrades).toHaveLength(9);
    for (const p of updates) expect(p.to.label).toBe(p.to.edition === 'java' ? '26.4' : '26.7');
    for (const p of downgrades) expect(p.from.label).toBe(p.from.edition === 'java' ? '26.4' : '26.7');
  });

  it('links back by ID even when reverse URLs have different spelling', () => {
    for (const p of pages) {
      const { reversePair, sameDirectionPairs } = getRelatedVersionPages(p);
      if (p.from.id === '1.16.0' && p.direction === 'bedrock-to-bedrock') {
        expect(reversePair).toBeUndefined();
      } else {
        expect(reversePair?.from).toEqual(p.to);
        expect(reversePair?.to).toEqual(p.from);
      }
      expect(sameDirectionPairs).toHaveLength(2);
      expect(sameDirectionPairs.every(other => other.direction === p.direction && other !== p && other !== reversePair)).toBe(true);
    }
  });

  it.each(SUPPORTED_LANGUAGES)('renders specific, nontechnical copy in %s', lang => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const p of pages) {
      const c = getVersionPageCopy(lang, p);
      for (const field of [c.title, c.h1, c.metaDescription]) {
        expect(field).toContain(p.from.label);
        expect(field).toContain(p.to.label);
      }
      expect(c.notes.length).toBeGreaterThanOrEqual(2);
      expect(c.notes.length).toBeLessThanOrEqual(3);
      for (const line of [c.title, c.h1, c.metaDescription, c.lead, c.notesHeading, ...c.notes]) {
        expect(line.trim()).not.toBe('');
        expect(line).not.toMatch(/[{}]|undefined|pack_format|min_engine_version|\.zip|\.mcpack|最新版|\blatest\b/i);
      }
      titles.add(c.title);
      descriptions.add(c.metaDescription);
    }
    expect(titles.size).toBe(pages.length);
    expect(descriptions.size).toBe(pages.length);
  });
});

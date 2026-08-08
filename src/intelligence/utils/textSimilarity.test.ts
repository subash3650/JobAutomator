import { describe, expect, it } from 'vitest';
import {
  levenshteinDistance,
  normalizedLevenshtein,
  jaroWinkler,
  cosineSimilarity,
  fuzzyMatch,
  substringMatch,
  exactMatch,
  bestTextMatch,
  normalizeText,
  extractKeywords
} from '@/src/intelligence/utils/textSimilarity';

describe('levenshteinDistance', () => {
  it('returns 0 for identical strings', () => {
    expect(levenshteinDistance('submit', 'submit')).toBe(0);
  });

  it('returns length of other string for empty input', () => {
    expect(levenshteinDistance('', 'submit')).toBe(6);
    expect(levenshteinDistance('submit', '')).toBe(6);
  });

  it('computes edit distance', () => {
    expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
    expect(levenshteinDistance('apply', 'appl')).toBe(1);
  });
});

describe('normalizedLevenshtein', () => {
  it('returns 1 for identical strings', () => {
    expect(normalizedLevenshtein('next', 'next')).toBe(1);
  });

  it('returns 1 for both empty strings', () => {
    expect(normalizedLevenshtein('', '')).toBe(1);
  });

  it('scales between 0 and 1', () => {
    expect(normalizedLevenshtein('abc', 'xyz')).toBe(0);
    expect(normalizedLevenshtein('abcde', 'abxde')).toBe(0.8);
    expect(normalizedLevenshtein('next', 'next step')).toBeGreaterThan(0);
    expect(normalizedLevenshtein('next', 'next step')).toBeLessThan(1);
  });
});

describe('jaroWinkler', () => {
  it('returns 1 for identical strings', () => {
    expect(jaroWinkler('submit', 'submit')).toBe(1);
  });

  it('returns 0 for empty input', () => {
    expect(jaroWinkler('', 'submit')).toBe(0);
  });

  it('scores similar strings above dissimilar ones', () => {
    const similar = jaroWinkler('apply', 'aplpy');
    const different = jaroWinkler('apply', 'banana');
    expect(similar).toBeGreaterThan(different);
  });
});

describe('cosineSimilarity', () => {
  it('returns 1 for identical text', () => {
    expect(cosineSimilarity('submit application', 'submit application')).toBeCloseTo(1);
  });

  it('returns 0 for no shared tokens', () => {
    expect(cosineSimilarity('next step', 'submit resume')).toBe(0);
  });

  it('returns 0 when either input is empty', () => {
    expect(cosineSimilarity('', 'submit')).toBe(0);
  });
});

describe('exactMatch', () => {
  it('matches an exact pattern case-insensitively', () => {
    const result = exactMatch('Submit Application', ['submit application']);
    expect(result.matched).toBe(true);
    expect(result.score).toBe(1);
  });

  it('does not match partial text', () => {
    expect(exactMatch('Submit', ['submit application']).matched).toBe(false);
  });
});

describe('substringMatch', () => {
  it('matches when text contains the pattern', () => {
    const result = substringMatch('Continue to next step', ['next step']);
    expect(result.matched).toBe(true);
    expect(result.score).toBeGreaterThan(0);
  });

  it('matches when pattern contains the text', () => {
    expect(substringMatch('next', ['next step']).matched).toBe(true);
  });

  it('returns not matched for unrelated text', () => {
    expect(substringMatch('hello world', ['submit']).matched).toBe(false);
  });
});

describe('bestTextMatch', () => {
  const patterns = ['submit application', 'apply now', 'next step'];

  it('returns matched for a close fuzzy candidate', () => {
    const result = bestTextMatch('submitt applicatn', patterns);
    expect(result.matched).toBe(true);
    expect(result.score).toBeGreaterThan(0.6);
  });

  it('returns the highest-scoring pattern', () => {
    const result = bestTextMatch('apply now please', patterns);
    expect(result.pattern).toBe('apply now');
  });

  it('returns not matched for unrelated text', () => {
    expect(bestTextMatch('google maps', patterns).matched).toBe(false);
  });

  it('returns not matched for empty text or empty patterns', () => {
    expect(bestTextMatch('', patterns).matched).toBe(false);
    expect(bestTextMatch('submit', []).matched).toBe(false);
  });
});

describe('normalizeText', () => {
  it('lowercases and trims', () => {
    expect(normalizeText('  Submit Application  ')).toBe('submit application');
  });

  it('normalizes separators to spaces', () => {
    expect(normalizeText('upload_resume.pdf')).toBe('upload resume pdf');
  });

  it('strips optional/required markers', () => {
    expect(normalizeText('Email (required)')).toBe('email');
  });
});

describe('extractKeywords', () => {
  it('extracts meaningful words', () => {
    const keywords = extractKeywords('Upload your resume here');
    expect(keywords).toContain('upload');
    expect(keywords).toContain('resume');
  });

  it('filters stopwords and short words', () => {
    const keywords = extractKeywords('the and your resume');
    expect(keywords).toEqual(['resume']);
  });
});

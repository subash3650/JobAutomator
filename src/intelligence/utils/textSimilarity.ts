export function levenshteinDistance(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const cols = b.length + 1;
  let prevRow = new Array<number>(cols);
  let currRow = new Array<number>(cols);

  for (let j = 0; j < cols; j++) prevRow[j] = j;

  for (let i = 1; i <= a.length; i++) {
    currRow[0] = i;
    const aChar = a[i - 1];
    for (let j = 1; j < cols; j++) {
      const bChar = b[j - 1];
      const cost = aChar === bChar ? 0 : 1;
      const del = (prevRow[j] ?? 0) + 1;
      const ins = (currRow[j - 1] ?? 0) + 1;
      const sub = (prevRow[j - 1] ?? 0) + cost;
      currRow[j] = Math.min(del, ins, sub);
    }
    const temp = prevRow;
    prevRow = currRow;
    currRow = temp;
  }

  return prevRow[cols - 1] ?? 0;
}

export function normalizedLevenshtein(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshteinDistance(a, b) / maxLen;
}

export function jaroWinkler(a: string, b: string): number {
  const aLen = a.length;
  const bLen = b.length;

  if (aLen === 0 || bLen === 0) return 0;

  const matchDistance = Math.floor(Math.max(aLen, bLen) / 2) - 1;
  const aMatches = new Array(aLen).fill(false);
  const bMatches = new Array(bLen).fill(false);

  let matches = 0;
  let transpositions = 0;

  for (let i = 0; i < aLen; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, bLen);

    for (let j = start; j < end; j++) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let k = 0;
  for (let i = 0; i < aLen; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / aLen + matches / bLen + (matches - transpositions / 2) / matches) / 3;

  let prefix = 0;
  for (let i = 0; i < Math.min(aLen, bLen, 4); i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }

  return jaro + 0.1 * prefix * (1 - jaro);
}

export function cosineSimilarity(a: string, b: string): number {
  const vecA = tokenize(a);
  const vecB = tokenize(b);

  const keys = new Set([...vecA.keys(), ...vecB.keys()]);
  let dotProduct = 0;
  let magA = 0;
  let magB = 0;

  for (const key of keys) {
    const va = vecA.get(key) || 0;
    const vb = vecB.get(key) || 0;
    dotProduct += va * vb;
    magA += va * va;
    magB += vb * vb;
  }

  if (magA === 0 || magB === 0) return 0;
  return dotProduct / (Math.sqrt(magA) * Math.sqrt(magB));
}

function tokenize(text: string): Map<string, number> {
  const tokens = text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 0);
  
  const map = new Map<string, number>();
  for (const token of tokens) {
    map.set(token, (map.get(token) || 0) + 1);
  }
  return map;
}

export function fuzzyMatch(text: string, patterns: string[]): { matched: boolean; score: number; pattern: string } {
  let bestScore = 0;
  let bestPattern = '';

  for (const pattern of patterns) {
    const score = Math.max(
      normalizedLevenshtein(text.toLowerCase(), pattern.toLowerCase()),
      jaroWinkler(text.toLowerCase(), pattern.toLowerCase()),
      cosineSimilarity(text, pattern)
    );

    if (score > bestScore) {
      bestScore = score;
      bestPattern = pattern;
    }
  }

  return {
    matched: bestScore > 0.6,
    score: bestScore,
    pattern: bestPattern
  };
}

export function substringMatch(text: string, patterns: string[]): { matched: boolean; score: number; pattern: string } {
  const lowerText = text.toLowerCase();
  
  for (const pattern of patterns) {
    const lowerPattern = pattern.toLowerCase();
    if (lowerText.includes(lowerPattern) || lowerPattern.includes(lowerText)) {
      const score = lowerPattern.length / Math.max(lowerText.length, lowerPattern.length);
      return { matched: true, score, pattern };
    }
  }

  return { matched: false, score: 0, pattern: '' };
}

export function exactMatch(text: string, patterns: string[]): { matched: boolean; score: number; pattern: string } {
  const lowerText = text.toLowerCase();
  
  for (const pattern of patterns) {
    if (lowerText === pattern.toLowerCase()) {
      return { matched: true, score: 1, pattern };
    }
  }

  return { matched: false, score: 0, pattern: '' };
}

export function bestTextMatch(
  text: string,
  patterns: string[],
  options: { threshold?: number; method?: 'levenshtein' | 'jaro' | 'cosine' | 'fuzzy' } = {}
): { matched: boolean; score: number; pattern: string } {
  const { threshold = 0.6, method = 'fuzzy' } = options;

  if (!text || patterns.length === 0) {
    return { matched: false, score: 0, pattern: '' };
  }

  switch (method) {
    case 'levenshtein':
      return fuzzyMatch(text, patterns);
    case 'jaro':
      let bestJaro = { matched: false, score: 0, pattern: '' };
      for (const p of patterns) {
        const score = jaroWinkler(text.toLowerCase(), p.toLowerCase());
        if (score > bestJaro.score) {
          bestJaro = { matched: score >= threshold, score, pattern: p };
        }
      }
      return bestJaro;
    case 'cosine':
      let bestCosine = { matched: false, score: 0, pattern: '' };
      for (const p of patterns) {
        const score = cosineSimilarity(text, p);
        if (score > bestCosine.score) {
          bestCosine = { matched: score >= threshold, score, pattern: p };
        }
      }
      return bestCosine;
    case 'fuzzy':
    default:
      return fuzzyMatch(text, patterns);
  }
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[_\-./\\]/g, ' ')
    .replace(/[():*#]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b(optional|required)\b/g, ' ')
    .trim();
}

export function extractKeywords(text: string): string[] {
  return normalizeText(text)
    .split(/\s+/)
    .filter(w => w.length > 2)
    .filter(w => !['the', 'and', 'for', 'with', 'this', 'that', 'your', 'you', 'are', 'can', 'will', 'not', 'have', 'has', 'been', 'from', 'they', 'their', 'what', 'when', 'where', 'which', 'who', 'how'].includes(w));
}
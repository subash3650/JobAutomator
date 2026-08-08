import { describe, expect, it } from 'vitest';
import { KnowledgeLoader } from '@/src/intelligence/utils/yamlLoader';

describe('KnowledgeLoader (bundled YAML)', () => {
  it('loads intents from the Vite ?raw bundle', async () => {
    const loader = KnowledgeLoader.getInstance();
    const knowledge = await loader.load();
    expect(knowledge.intents.length).toBeGreaterThan(0);
    const submit = knowledge.intents.find(i => i.name === 'SUBMIT_FINAL');
    expect(submit).toBeDefined();
    expect(submit?.typical_roles).toContain('button');
  });

  it('loads buttons', async () => {
    const loader = KnowledgeLoader.getInstance();
    const knowledge = await loader.load();
    expect(knowledge.buttons.length).toBeGreaterThan(0);
    expect(knowledge.buttons.some(b => b.intent === 'SUBMIT_FINAL')).toBe(true);
  });

  it('loads states', async () => {
    const loader = KnowledgeLoader.getInstance();
    const knowledge = await loader.load();
    expect(knowledge.states.length).toBeGreaterThan(0);
    expect(knowledge.states.some(s => s.name === 'SEARCH_PAGE')).toBe(true);
  });

  it('loads platform knowledge for linkedin', async () => {
    const loader = KnowledgeLoader.getInstance();
    const knowledge = await loader.load();
    const linkedin = knowledge.platforms.linkedin;
    expect(linkedin).toBeDefined();
    expect(linkedin?.platform.name).toBe('linkedin');
  });

  it('exposes getters', async () => {
    const loader = KnowledgeLoader.getInstance();
    await loader.load();
    expect(loader.getIntents().length).toBeGreaterThan(0);
    expect(loader.getPlatform('linkedin')?.base_urls).toContain('https://www.linkedin.com');
  });
});

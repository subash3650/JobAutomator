import intentsRaw from '../knowledge/intents.yaml?raw';
import buttonsRaw from '../knowledge/buttons.yaml?raw';
import statesRaw from '../knowledge/states.yaml?raw';
import selectorsRaw from '../knowledge/selectors.yaml?raw';
import linkedinRaw from '../knowledge/platforms/linkedin.yaml?raw';

export const KNOWLEDGE_BUNDLE: Record<string, string> = {
  'intents.yaml': intentsRaw,
  'buttons.yaml': buttonsRaw,
  'states.yaml': statesRaw,
  'selectors.yaml': selectorsRaw,
  'platforms/linkedin.yaml': linkedinRaw
};

export function getBundledYaml(path: string): string | undefined {
  return KNOWLEDGE_BUNDLE[path];
}

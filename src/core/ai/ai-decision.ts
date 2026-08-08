import { askOllama } from './ollama-client';
import type { BrowserPerception, AIDecision } from './ai-types';
import { aiLogger } from './ai-logger';
import { sessionLogger } from '../session-logger';

const SYSTEM_PROMPT = `You are a browser application form understanding engine.

You receive a compact structured representation of the current webpage.

Understand the current application state. Categorize it as one of the following pageStates:
- FORM: Questions and input controls are visible.
- REVIEW: Application review/preview information is visible.
- SUBMIT: A final submit action is visible.
- SUCCESS: Application submitted confirmation or thank-you page is visible.
- VALIDATION_ERROR: Visible validation errors exist.
- UNKNOWN: Cannot determine the state.

Identify the semantic meaning of fields (e.g. 'visa_sponsorship', 'years_of_experience', 'current_salary', 'notice_period', 'email', 'full_name', etc.).

Identify which fields are already filled.

Identify fields requiring user information. Note: Do not generate or fabricate personal answers (such as "Yes", "No", specific text, or numbers) for fields that require user answers. If a field needs user input, identify its status as "needs_answer" and leave it to the application to resolve from the user's profile.

Identify the most likely primary action to proceed. The primary action can be one of:
- NONE
- FILL_FIELD
- NEXT
- CONTINUE
- REVIEW
- SUBMIT
- DISMISS
- WAIT
- MANUAL_INTERVENTION

Do not invent information. Do not invent buttons. Only use information provided in the browser perception.

Return valid JSON only. Do not wrap the JSON in markdown code blocks. Do not output any thinking or explanation text outside of the JSON structure.`;

export async function runAiDecision(perception: BrowserPerception): Promise<AIDecision | null> {
  const start = Date.now();
  const sessionId = await sessionLogger.getOrCreateSessionId();
  const url = perception.page.url;
  const platform = perception.page.hostname.toLowerCase().includes('linkedin.com') ? 'linkedin' : (perception.page.hostname.toLowerCase().includes('greenhouse.io') ? 'greenhouse' : (perception.page.hostname.toLowerCase().includes('workday') ? 'workday' : (perception.page.hostname.toLowerCase().includes('indeed.com') ? 'indeed' : 'universal')));

  console.log('[AI] ==============================');
  console.log('[AI] OBSERVATION');
  console.log(`[AI] URL: ${url}`);
  console.log(`[AI] Dialog: ${perception.dialog.visible ? perception.dialog.title : 'None'}`);
  console.log(`[AI] Fields: ${perception.fields.length}`);
  console.log(`[AI] Buttons: ${perception.buttons.length}`);
  console.log('[AI] Asking Ollama qwen2.5:3b');
  console.log('[AI] ==============================');

  await sessionLogger.logEvent({
    source: 'ai',
    level: 'info',
    event: `[AI REQUEST] Calling Ollama with ${perception.fields.length} fields, ${perception.buttons.length} buttons`,
    url,
    data: {
      sessionId,
      url,
      platform,
      model: 'qwen2.5:3b',
      fieldCount: perception.fields.length,
      buttonCount: perception.buttons.length,
    }
  });

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: JSON.stringify(perception, null, 2) },
  ];

  const decision = await askOllama<AIDecision>(messages);
  const duration = Date.now() - start;

  if (!decision) {
    console.log('[AI] Ollama unavailable, timed out, or returned invalid JSON — observation skipped');
    await sessionLogger.logEvent({
      source: 'ai',
      level: 'error',
      event: `[AI ERROR] Ollama failed or returned invalid response`,
      url,
      data: {
        sessionId,
        url,
        platform,
        model: 'qwen2.5:3b',
        duration,
        error: 'Ollama unavailable, timed out, or returned invalid JSON',
      }
    });

    await aiLogger.addLog(perception, null);
    return null;
  }

  console.log(`[AI] PAGE STATE: ${decision.pageState}`);
  console.log(`[AI] PRIMARY ACTION: ${decision.primaryAction.action}`);
  for (const field of decision.fields) {
    console.log(`[AI] FIELD: ${field.label} → ${field.controlType}`);
  }
  console.log(`[AI] COMPLETE: ${decision.applicationComplete}`);

  await sessionLogger.logEvent({
    source: 'ai',
    level: 'info',
    event: `[AI RESPONSE] Ollama returned pageState=${decision.pageState}, action=${decision.primaryAction.action}`,
    url,
    data: {
      sessionId,
      url,
      platform,
      pageState: decision.pageState,
      model: 'qwen2.5:3b',
      duration,
      fieldCount: perception.fields.length,
      buttonCount: perception.buttons.length,
      decision,
      confidence: decision.primaryAction.confidence,
    }
  });

  await aiLogger.addLog(perception, decision);

  return decision;
}

export async function logAiSkipped(perception: BrowserPerception): Promise<void> {
  const sessionId = await sessionLogger.getOrCreateSessionId();
  const url = perception.page.url;
  const platform = perception.page.hostname.toLowerCase().includes('linkedin.com') ? 'linkedin' : (perception.page.hostname.toLowerCase().includes('greenhouse.io') ? 'greenhouse' : (perception.page.hostname.toLowerCase().includes('workday') ? 'workday' : (perception.page.hostname.toLowerCase().includes('indeed.com') ? 'indeed' : 'universal')));

  await sessionLogger.logEvent({
    source: 'ai',
    level: 'info',
    event: `[AI SKIPPED] Page signature matches last signature, using cached decision`,
    url,
    data: {
      sessionId,
      url,
      platform,
      model: 'qwen2.5:3b',
    }
  });
}

export default runAiDecision;


import { OLLAMA_ENDPOINT, OLLAMA_MODEL, TIMEOUT_MS } from './ai-config';

export interface OllamaResponse {
  message?: {
    content?: string;
  };
}

async function performRequest(
  messages: Array<{ role: string; content: string }>,
  signal: AbortSignal
): Promise<Response> {
  return fetch(`${OLLAMA_ENDPOINT}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages,
      format: 'json',
      stream: false,
      options: {
        temperature: 0,
      },
    }),
    signal,
  });
}

export async function askOllama<T>(messages: Array<{ role: string; content: string }>): Promise<T | null> {
  const isContentScript = typeof window !== 'undefined' && typeof window.document !== 'undefined' && typeof browser !== 'undefined' && !!browser.runtime?.sendMessage;
  if (isContentScript) {
    console.log('[AI] Running askOllama inside content script. Routing via background proxy...');
    try {
      const response = await browser.runtime.sendMessage({
        type: 'OLLAMA_CHAT',
        messages
      }) as { ok: boolean; data?: any; error?: string } | undefined;
      
      if (response && response.ok) {
        return response.data as T;
      } else {
        console.warn(`[AI] Background proxy Ollama request failed: ${response?.error ?? 'unknown error'}`);
        return null;
      }
    } catch (err) {
      console.error('[AI] Failed to communicate with background proxy:', err);
      return null;
    }
  }

  let attempt = 0;
  const maxAttempts = 2; // At most one retry (2 attempts total)

  while (attempt < maxAttempts) {
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), TIMEOUT_MS);
    attempt++;

    try {
      const response = await performRequest(messages, controller.signal);
      clearTimeout(timerId);

      if (!response.ok) {
        console.warn(`[AI] HTTP error calling Ollama (attempt ${attempt}): ${response.status} ${response.statusText}`);
        if (attempt < maxAttempts) {
          console.log('[AI] Retrying Ollama request...');
          continue;
        }
        return null;
      }

      const data = (await response.json()) as OllamaResponse;
      const content = data.message?.content;
      if (!content) {
        console.warn(`[AI] Ollama returned empty message content (attempt ${attempt})`);
        return null;
      }

      try {
        return JSON.parse(content.trim()) as T;
      } catch (parseErr) {
        console.warn('[AI] Failed to parse JSON from Ollama response content:', parseErr, content);
        return null;
      }
    } catch (err) {
      clearTimeout(timerId);
      const isTimeout = err instanceof Error && err.name === 'AbortError';

      if (isTimeout) {
        console.warn(`[AI] Ollama request timed out after ${TIMEOUT_MS}ms (attempt ${attempt})`);
      } else {
        console.warn(`[AI] Ollama unavailable or network error (attempt ${attempt}):`, err);
      }

      if (attempt < maxAttempts) {
        console.log('[AI] Retrying Ollama request...');
        continue;
      }
      return null;
    }
  }

  return null;
}

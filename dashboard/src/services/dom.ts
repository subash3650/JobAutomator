import type { ApplyCandidate } from '@/src/shared/types';
import type { AgentDebugSnapshotReply, AgentDomDiagnosticReply } from '@/src/messages/protocol';
import { AgentMsg } from '@/src/messages/protocol';
import { getAgentState, sendMessage } from '@/dashboard/src/bridge/messaging';
import type { DomSurface } from '@/dashboard/src/types';

function hashString(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export async function getDomSurface(): Promise<DomSurface | null> {
  const agent = await getAgentState();
  const state = agent.state;
  let buttons: ApplyCandidate[] = [];
  let inputs: string[] = [];
  let forms: string[] = [];
  let controls: DomSurface['controls'] = [];
  let dialogs: DomSurface['dialogs'] = [];
  let formDetails: DomSurface['formDetails'] = [];
  let domSnapshot: string | null = null;
  let modalOpen = false;

  try {
    const reply = await sendMessage<AgentDebugSnapshotReply>({ type: AgentMsg.DebugSnapshot });
    if (reply?.ok) {
      buttons = reply.buttons ?? [];
      inputs = reply.inputs ?? [];
      forms = reply.forms ?? [];
      controls = reply.controls ?? [];
      dialogs = reply.dialogs ?? [];
      formDetails = reply.formDetails ?? [];
      domSnapshot = reply.domSnapshot ?? null;
      modalOpen = reply.modalOpen ?? false;
    }
  } catch {
    /* content script not ready */
  }

  const parts: string[] = [];
  for (const b of buttons) {
    parts.push(b.text ?? '');
    parts.push(b.ariaLabel ?? '');
    parts.push(b.title ?? '');
    parts.push(b.tag ?? '');
    parts.push(b.className ?? '');
  }
  parts.push(...inputs, ...forms);

  const signature = parts.filter((p) => p.trim().length > 0).join(' | ');
  const hash = hashString(signature);

  let title: string | null = null;
  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    title = tabs[0]?.title ?? null;
  } catch {
    title = null;
  }

  return {
    url: state?.currentUrl ?? null,
    title,
    platform: agent.state?.currentUrl ? platformOf(agent.state.currentUrl) : null,
    phase: state?.phase ?? 'idle',
    state: agent.stage?.stage ?? 'unknown',
    buttons,
    inputs,
    forms,
    controls,
    dialogs,
    formDetails,
    domSnapshot,
    modalOpen,
    signature,
    hash,
    snapshotAt: Date.now(),
  };
}

export interface DomDiagnosticResult {
  ok: boolean;
  url?: string;
  cardSelectors?: Record<string, number>;
  titleSelectors?: Record<string, number>;
  companySelectors?: Record<string, number>;
  locationSelectors?: Record<string, number>;
  easyApplyBadgeSelectors?: Record<string, number>;
  totalCardsFound?: number;
  error?: string;
}

export async function getDomDiagnostic(url?: string): Promise<DomDiagnosticResult> {
  try {
    const reply = await sendMessage<AgentDomDiagnosticReply>({ type: AgentMsg.DomDiagnostic, url });
    if (!reply?.ok) return { ok: false, error: reply?.error };
    return {
      ok: true,
      url: reply.url,
      cardSelectors: reply.cardSelectors,
      titleSelectors: reply.titleSelectors,
      companySelectors: reply.companySelectors,
      locationSelectors: reply.locationSelectors,
      easyApplyBadgeSelectors: reply.easyApplyBadgeSelectors,
      totalCardsFound: reply.totalCardsFound,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function platformOf(url: string): string | null {
  try {
    const host = new URL(url).hostname;
    if (host.includes('linkedin')) return 'linkedin';
    if (host.includes('greenhouse')) return 'greenhouse';
    if (host.includes('lever')) return 'lever';
    if (host.includes('ashby')) return 'ashby';
    if (host.includes('workday')) return 'workday';
  } catch {
    return null;
  }
  return 'universal';
}

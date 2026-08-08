import { useEffect, useState } from 'react';
import { AgentMsg } from '@/src/messages/protocol';
import type { AgentStateReply, CommandReply } from '@/src/messages/protocol';
import type { AgentPhase, BrowserState } from '@/src/shared/types';

const AGENT_PHASE_LABELS: Record<string, string> = {
  idle: 'Idle',
  starting: 'Starting',
  searching: 'Searching',
  collecting: 'Collecting jobs',
  deciding: 'Deciding',
  navigating: 'Navigating',
  applying: 'Applying',
  reviewing: 'Reviewing',
  submitted: 'Submitted',
  done: 'Done',
  error: 'Error',
  paused: 'Paused',
};

function openDashboard() {
  void browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') });
}

async function sendCommand(type: string): Promise<string | null> {
  try {
    const reply = (await browser.runtime.sendMessage({ type })) as CommandReply;
    return reply?.ok === false ? reply.error ?? 'Command failed' : null;
  } catch (error) {
    return String(error);
  }
}

function App() {
  const [agent, setAgent] = useState<BrowserState | undefined>(undefined);
  const [phase, setPhase] = useState<AgentPhase>('idle');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = () => {
    void (async () => {
      try {
        const reply = (await browser.runtime.sendMessage({ type: AgentMsg.GetState })) as AgentStateReply;
        if (reply?.ok) {
          setAgent(reply.state ?? undefined);
          setPhase(reply.state?.phase ?? 'idle');
        }
      } catch {
        /* background unavailable */
      }
    })();
  };

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, []);

  const run = async (type: string): Promise<void> => {
    setBusy(true);
    setNotice(null);
    setNotice(await sendCommand(type));
    setBusy(false);
    refresh();
  };

  const agentActive = !!agent && (agent.active || (agent.phase && agent.phase !== 'idle'));

  return (
    <div className="popup">
      <header className="header">
        <h1>AI Job Hunter</h1>
      </header>

      <button className="dashboard" onClick={openDashboard} disabled={busy}>
        Open Dashboard
      </button>

      <div className="status">
        <span className="dot" />
        {phase !== 'idle' ? AGENT_PHASE_LABELS[phase] ?? phase : 'Agent idle'}
      </div>

      {notice && <div className="notice">{notice}</div>}

      <div className="actions">
        <button
          className="primary"
          onClick={() => void run(AgentMsg.Start)}
          disabled={busy || agentActive}
        >
          Start Agent
        </button>
        <button
          onClick={() => void run(AgentMsg.Stop)}
          disabled={busy || !agentActive}
        >
          Stop Agent
        </button>
      </div>
    </div>
  );
}

export default App;

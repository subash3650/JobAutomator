import { useState } from 'react';
import { ProfileTab } from './components/ProfileTab';
import { TemplatesTab } from './components/TemplatesTab';
import { ResumeTab } from './components/ResumeTab';
import { ConfigTab } from './components/ConfigTab';
import { AgentTab } from './components/AgentTab';
import { TrackerTab } from './components/TrackerTab';
import { LogsTab } from './components/LogsTab';
import { UnknownFieldsTab } from './components/UnknownFieldsTab';
import { DebugTab } from './components/DebugTab';

type TabId = 'profile' | 'templates' | 'resume' | 'config' | 'agent' | 'tracker' | 'logs' | 'unknown' | 'debug';

const TABS: { id: TabId; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'templates', label: 'Templates' },
  { id: 'resume', label: 'Resume' },
  { id: 'config', label: 'Config' },
  { id: 'agent', label: 'Agent' },
  { id: 'tracker', label: 'Tracker' },
  { id: 'debug', label: 'Debug' },
  { id: 'unknown', label: 'Unknown Fields' },
  { id: 'logs', label: 'Logs' },
];

function App() {
  const [tab, setTab] = useState<TabId>('profile');

  return (
    <div className="options">
      <header className="topbar">
        <h1>AI Job Hunter</h1>
        <nav>
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'profile' && <ProfileTab />}
        {tab === 'templates' && <TemplatesTab />}
        {tab === 'resume' && <ResumeTab />}
        {tab === 'config' && <ConfigTab />}
        {tab === 'agent' && <AgentTab />}
        {tab === 'tracker' && <TrackerTab />}
        {tab === 'debug' && <DebugTab />}
        {tab === 'unknown' && <UnknownFieldsTab />}
        {tab === 'logs' && <LogsTab />}
      </main>
    </div>
  );
}

export default App;

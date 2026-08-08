import { Route, Routes } from 'react-router-dom';
import { AppShell } from '@/dashboard/src/layouts/AppShell';
import { TooltipProvider } from '@/dashboard/src/components/ui/tooltip';
import OverviewPage from '@/dashboard/src/pages/OverviewPage';
import MonitorPage from '@/dashboard/src/pages/MonitorPage';
import LiveLogsPage from '@/dashboard/src/pages/LiveLogsPage';
import EventsPage from '@/dashboard/src/pages/EventsPage';
import AiInspectorPage from '@/dashboard/src/pages/AiInspectorPage';
import DomInspectorPage from '@/dashboard/src/pages/DomInspectorPage';
import QueuePage from '@/dashboard/src/pages/QueuePage';
import TimelinePage from '@/dashboard/src/pages/TimelinePage';
import ReplayPage from '@/dashboard/src/pages/ReplayPage';
import RuntimeStatePage from '@/dashboard/src/pages/RuntimeStatePage';
import SettingsPage from '@/dashboard/src/pages/SettingsPage';
import DevToolsPage from '@/dashboard/src/pages/DevToolsPage';

export default function App() {
  return (
    <TooltipProvider delayDuration={200}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/monitor" element={<MonitorPage />} />
          <Route path="/logs" element={<LiveLogsPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/ai" element={<AiInspectorPage />} />
          <Route path="/dom" element={<DomInspectorPage />} />
          <Route path="/queue" element={<QueuePage />} />
          <Route path="/timeline" element={<TimelinePage />} />
          <Route path="/replay" element={<ReplayPage />} />
          <Route path="/runtime" element={<RuntimeStatePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/devtools" element={<DevToolsPage />} />
          <Route path="*" element={<OverviewPage />} />
        </Route>
      </Routes>
    </TooltipProvider>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  BrainCircuit,
  Gauge,
  History,
  LayoutDashboard,
  ListOrdered,
  Route,
  ScanSearch,
  Settings,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import { cn } from '@/dashboard/src/lib/utils';
import { ScrollArea } from '@/dashboard/src/components/ui/scroll-area';
import { Separator } from '@/dashboard/src/components/ui/separator';

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/monitor', label: 'Runtime Monitor', icon: Gauge },
  { to: '/logs', label: 'Live Logs', icon: Terminal },
  { to: '/events', label: 'Live Events', icon: Zap },
  { to: '/ai', label: 'AI Inspector', icon: BrainCircuit },
  { to: '/dom', label: 'DOM Inspector', icon: ScanSearch },
  { to: '/queue', label: 'Queue', icon: ListOrdered },
  { to: '/timeline', label: 'Timeline', icon: Route },
  { to: '/replay', label: 'Replay', icon: History },
  { to: '/runtime', label: 'Runtime State', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/devtools', label: 'Dev Tools', icon: Wrench },
];

export function AppShell() {
  const location = useLocation();
  const [connected, setConnected] = useState(true);

  useEffect(() => {
    const onDisconnect = (): void => setConnected(false);
    window.addEventListener('offline', onDisconnect);
    window.addEventListener('online', () => setConnected(true));
    return () => {
      window.removeEventListener('offline', onDisconnect);
      window.removeEventListener('online', onDisconnect);
    };
  }, []);

  const current = NAV.find((item) => (item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)));

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center gap-3 border-b px-4">
        <div className="flex items-center gap-2">
          <div className="flex h-5 w-5 items-center justify-center rounded bg-ai/20 text-ai">
            <BrainCircuit className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold">AI Job Hunter — Developer Dashboard</span>
        </div>
        <span className="text-xs text-muted-foreground">/ {current?.label ?? location.pathname}</span>
        <div className="ml-auto flex items-center gap-2">
          <span
            className={cn(
              'h-2 w-2 rounded-full',
              connected ? 'bg-success' : 'bg-warning',
            )}
          />
          <span className="text-[11px] text-muted-foreground">{connected ? 'extension connected' : 'extension context lost'}</span>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <ScrollArea className="h-full">
            <div className="min-h-full pb-8">
              <Outlet />
            </div>
          </ScrollArea>
        </main>
      </div>
    </div>
  );
}

function Sidebar() {
  return (
    <aside className="flex w-52 shrink-0 flex-col border-r bg-card/30">
      <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Inspector</div>
      <nav className="flex flex-1 flex-col gap-0.5 px-2">
        {NAV.map((item) => (
          <SidebarLink key={item.to} {...item} />
        ))}
      </nav>
      <div className="p-3">
        <Separator className="mb-3" />
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Live telemetry from the running extension. The agent keeps full control of automation.
        </p>
      </div>
    </aside>
  );
}

function SidebarLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof LayoutDashboard }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors',
          isActive
            ? 'bg-accent text-accent-foreground'
            : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </NavLink>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="px-5">{children}</div>;
}

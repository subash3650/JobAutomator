import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import {
  loadAgentConfig,
  loadConfig,
  loadFeatureFlags,
  loadProfile,
  loadResumeMeta,
  loadTemplates,
  saveAgentConfig,
  saveConfig,
  saveFeatureFlags,
  saveProfile,
} from '@/dashboard/src/services/config';
import { PageHeader } from '@/dashboard/src/components/PageHeader';
import { Badge } from '@/dashboard/src/components/ui/badge';
import { Button } from '@/dashboard/src/components/ui/button';
import { Card } from '@/dashboard/src/components/ui/card';
import { Input } from '@/dashboard/src/components/ui/input';
import { Label } from '@/dashboard/src/components/ui/label';
import { Switch } from '@/dashboard/src/components/ui/switch';
import { Separator } from '@/dashboard/src/components/ui/separator';
import type { AgentConfig, AppConfig, FeatureFlags, Profile } from '@/dashboard/src/types';

export default function SettingsPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [agentConfig, setAgentConfig] = useState<AgentConfig | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [flags, setFlags] = useState<FeatureFlags | null>(null);
  const [templateCount, setTemplateCount] = useState(0);
  const [resumeName, setResumeName] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void (async () => {
      const [p, ac, c, f, t, r] = await Promise.all([
        loadProfile(),
        loadAgentConfig(),
        loadConfig(),
        loadFeatureFlags(),
        loadTemplates(),
        loadResumeMeta(),
      ]);
      setProfile(p);
      setAgentConfig(ac);
      setAppConfig(c);
      setFlags(f);
      setTemplateCount(t ? Object.keys(t).length : 0);
      setResumeName(r?.fileName ?? null);
      setLoaded(true);
    })();
  }, []);

  const flash = (label: string): void => {
    setSaved(label);
    window.setTimeout(() => setSaved(null), 1600);
  };

  return (
    <div>
      <PageHeader title="Settings" description="Reuses the extension's existing storage — no duplicated logic">
        {saved ? (
          <Badge variant="success">
            <Check /> {saved} saved
          </Badge>
        ) : null}
      </PageHeader>

      {!loaded ? (
        <div className="px-5 text-sm text-muted-foreground">Loading settings…</div>
      ) : (
        <div className="grid grid-cols-2 gap-3 px-5">
          {profile ? (
            <ProfileCard
              profile={profile}
              onChange={setProfile}
              onSave={async () => {
                await saveProfile(profile);
                flash('Profile');
              }}
            />
          ) : null}

          <Card>
            <Card.Header>
              <Card.Title className="text-sm">Feature flags</Card.Title>
              <Card.Description>In-memory flags used by the extension</Card.Description>
            </Card.Header>
            <Card.Content className="space-y-3">
              {flags ? (
                <FlagRow
                  label="Intelligence Engine"
                  hint="Use the AI apply-method detection before falling back to legacy selectors"
                  checked={flags.useIntelligenceEngine}
                  onChange={(checked) => setFlags({ ...flags, useIntelligenceEngine: checked })}
                />
              ) : null}
              <Button
                size="sm"
                onClick={async () => {
                  if (flags) await saveFeatureFlags(flags);
                  flash('Flags');
                }}
              >
                Save flags
              </Button>
            </Card.Content>
          </Card>

          <AgentConfigCard
            config={agentConfig}
            onChange={setAgentConfig}
            onSave={async () => {
              if (agentConfig) await saveAgentConfig(agentConfig);
              flash('Agent config');
            }}
          />

          <Card>
            <Card.Header>
              <Card.Title className="text-sm">Application config</Card.Title>
              <Card.Description>Autofill behavior from the shared app config</Card.Description>
            </Card.Header>
            <Card.Content className="space-y-3">
              {appConfig ? (
                <>
                  <FlagRow
                    label="Auto submit"
                    checked={appConfig.autoSubmit}
                    onChange={(checked) => setAppConfig({ ...appConfig, autoSubmit: checked })}
                  />
                  <FlagRow
                    label="Pause before submit"
                    checked={appConfig.pauseBeforeSubmit}
                    onChange={(checked) => setAppConfig({ ...appConfig, pauseBeforeSubmit: checked })}
                  />
                  <FlagRow
                    label="Dry run"
                    checked={appConfig.dryRun}
                    onChange={(checked) => setAppConfig({ ...appConfig, dryRun: checked })}
                  />
                  <FlagRow
                    label="Verification mode"
                    checked={appConfig.verificationMode}
                    onChange={(checked) => setAppConfig({ ...appConfig, verificationMode: checked })}
                  />
                </>
              ) : null}
              <Button
                size="sm"
                onClick={async () => {
                  if (appConfig) await saveConfig(appConfig);
                  flash('App config');
                }}
              >
                Save app config
              </Button>
            </Card.Content>
          </Card>

          <Card>
            <Card.Header>
              <Card.Title className="text-sm">Resume & Templates</Card.Title>
            </Card.Header>
            <Card.Content className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Resume file</span>
                <Badge variant={resumeName ? 'success' : 'secondary'}>{resumeName ?? 'not set'}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Question templates</span>
                <Badge variant="info">{templateCount}</Badge>
              </div>
              <p className="pt-1 text-muted-foreground">
                Edit these from the extension's Options page — the dashboard only reflects what's stored.
              </p>
            </Card.Content>
          </Card>
        </div>
      )}
    </div>
  );
}

function ProfileCard({
  profile,
  onChange,
  onSave,
}: {
  profile: Profile;
  onChange: (profile: Profile) => void;
  onSave: () => Promise<void>;
}) {
  const set = <K extends keyof Profile>(key: K, value: Profile[K]): void => {
    onChange({ ...profile, [key]: value });
  };
  return (
    <Card>
      <Card.Header>
        <Card.Title className="text-sm">Profile</Card.Title>
        <Card.Description>Personal details used to fill application forms</Card.Description>
      </Card.Header>
      <Card.Content className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <Input value={profile.firstName} onChange={(e) => set('firstName', e.target.value)} />
          </Field>
          <Field label="Last name">
            <Input value={profile.lastName} onChange={(e) => set('lastName', e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email">
            <Input value={profile.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label="Phone">
            <Input value={profile.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
        </div>
        <Field label="Address">
          <Input value={profile.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="LinkedIn">
            <Input value={profile.linkedin} onChange={(e) => set('linkedin', e.target.value)} />
          </Field>
          <Field label="GitHub">
            <Input value={profile.github} onChange={(e) => set('github', e.target.value)} />
          </Field>
          <Field label="Portfolio">
            <Input value={profile.portfolio} onChange={(e) => set('portfolio', e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Notice period">
            <Input value={profile.noticePeriod} onChange={(e) => set('noticePeriod', e.target.value)} />
          </Field>
          <Field label="Salary">
            <Input value={profile.salary} onChange={(e) => set('salary', e.target.value)} />
          </Field>
          <Field label="Work authorization">
            <Input value={profile.workAuthorization} onChange={(e) => set('workAuthorization', e.target.value)} />
          </Field>
        </div>
        <Button size="sm" onClick={() => void onSave()}>
          Save profile
        </Button>
      </Card.Content>
    </Card>
  );
}

function AgentConfigCard({
  config,
  onChange,
  onSave,
}: {
  config: AgentConfig | null;
  onChange: (config: AgentConfig) => void;
  onSave: () => Promise<void>;
}) {
  if (!config) return <Card><Card.Content className="text-sm text-muted-foreground">No agent config</Card.Content></Card>;
  const behavior = config.behavior;
  const setBehavior = (patch: Partial<AgentConfig['behavior']>): void => {
    onChange({ ...config, behavior: { ...behavior, ...patch } });
  };

  const [keywordsText, setKeywordsText] = useState(() => config.search.keywords.join(', '));
  const [locationsText, setLocationsText] = useState(() => config.search.locations.join(', '));

  const parsedKeywords = keywordsText.split(',').map((s) => s.trim()).filter(Boolean);
  const configKeywords = config.search.keywords;
  const isKeywordsMatch = parsedKeywords.length === configKeywords.length && parsedKeywords.every((v, i) => v === configKeywords[i]);

  useEffect(() => {
    if (!isKeywordsMatch) {
      setKeywordsText(config.search.keywords.join(', '));
    }
  }, [config.search.keywords]);

  const parsedLocations = locationsText.split(',').map((s) => s.trim()).filter(Boolean);
  const configLocations = config.search.locations;
  const isLocationsMatch = parsedLocations.length === configLocations.length && parsedLocations.every((v, i) => v === configLocations[i]);

  useEffect(() => {
    if (!isLocationsMatch) {
      setLocationsText(config.search.locations.join(', '));
    }
  }, [config.search.locations]);

  const handleKeywordsChange = (val: string) => {
    setKeywordsText(val);
    const parsed = val.split(',').map((s) => s.trim()).filter(Boolean);
    onChange({ ...config, search: { ...config.search, keywords: parsed } });
  };

  const handleLocationsChange = (val: string) => {
    setLocationsText(val);
    const parsed = val.split(',').map((s) => s.trim()).filter(Boolean);
    onChange({ ...config, search: { ...config.search, locations: parsed } });
  };

  return (
    <Card>
      <Card.Header>
        <Card.Title className="text-sm">Agent config</Card.Title>
        <Card.Description>Search, behavior and retry policy for the runtime</Card.Description>
      </Card.Header>
      <Card.Content className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Keywords (comma separated)">
            <Input value={keywordsText} onChange={(e) => handleKeywordsChange(e.target.value)} />
          </Field>
          <Field label="Locations (comma separated)">
            <Input value={locationsText} onChange={(e) => handleLocationsChange(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Max jobs to collect">
            <Input type="number" value={String(config.search.maxJobsToCollect)} onChange={(e) => onChange({ ...config, search: { ...config.search, maxJobsToCollect: Number(e.target.value) || 0 } })} />
          </Field>
          <Field label="Retry max attempts">
            <Input type="number" value={String(behavior.retryPolicy.maxAttempts)} onChange={(e) => setBehavior({ retryPolicy: { ...behavior.retryPolicy, maxAttempts: Number(e.target.value) || 0 } })} />
          </Field>
        </div>
        <Separator />
        <div className="space-y-2">
          <FlagRow label="Enable LinkedIn" checked={behavior.enableLinkedIn} onChange={(v) => setBehavior({ enableLinkedIn: v })} />
          <FlagRow label="Enable Easy Apply" checked={behavior.enableEasyApply} onChange={(v) => setBehavior({ enableEasyApply: v })} />
          <FlagRow label="Enable External apply" checked={behavior.enableExternalApply} onChange={(v) => setBehavior({ enableExternalApply: v })} />
          <FlagRow label="Auto submit Easy Apply" checked={behavior.autoSubmitEasyApply} onChange={(v) => setBehavior({ autoSubmitEasyApply: v })} />
          <FlagRow label="Pause at review" checked={behavior.pauseAtReview} onChange={(v) => setBehavior({ pauseAtReview: v })} />
          <FlagRow label="Collect screenshots" checked={behavior.collectScreenshots} onChange={(v) => setBehavior({ collectScreenshots: v })} />
          <FlagRow label="Easy Apply only" checked={config.search.easyApplyOnly} onChange={(v) => onChange({ ...config, search: { ...config.search, easyApplyOnly: v } })} />
        </div>
        <Button size="sm" onClick={() => void onSave()}>
          Save agent config
        </Button>
      </Card.Content>
    </Card>
  );
}

function FlagRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs text-foreground">{label}</div>
        {hint ? <div className="text-[11px] text-muted-foreground">{hint}</div> : null}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

import { useEffect, useState } from 'react';
import type { ExperienceEntry, EducationEntry, Profile } from '@/src/shared/types';
import { loadProfile, saveProfile } from '@/src/storage';
import { DEFAULT_PROFILE } from '@/src/shared/constants';
import { profileSchema } from '@/src/shared/schemas';
import { DownloadButton, ImportButton, Section, StatusLine, TextField } from './ui';

function blankExperience(): ExperienceEntry {
  return { title: '', company: '', location: '', startDate: '', endDate: '', current: false, description: '' };
}

function blankEducation(): EducationEntry {
  return { school: '', degree: '', field: '', startDate: '', endDate: '' };
}

export function ProfileTab() {
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [status, setStatus] = useState('');
  const [tone, setTone] = useState<'ok' | 'err' | 'info'>('info');

  useEffect(() => {
    void loadProfile().then(setProfile);
  }, []);

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setProfile((p) => ({ ...p, [key]: value }));
  };

  const setExperience = (index: number, patch: Partial<ExperienceEntry>) => {
    setProfile((p) => ({
      ...p,
      experience: p.experience.map((e, i) => (i === index ? { ...e, ...patch } : e)),
    }));
  };

  const setEducation = (index: number, patch: Partial<EducationEntry>) => {
    setProfile((p) => ({
      ...p,
      education: p.education.map((e, i) => (i === index ? { ...e, ...patch } : e)),
    }));
  };

  const importJson = (file: File) => {
    void file.text().then((text) => {
      try {
        const data = JSON.parse(text);
        const parsed = profileSchema.parse(data);
        setProfile(parsed);
        setStatus('Profile loaded from file');
        setTone('ok');
      } catch (e) {
        setStatus(`Invalid profile.json: ${e instanceof Error ? e.message : String(e)}`);
        setTone('err');
      }
    });
  };

  const save = () => {
    try {
      profileSchema.parse(profile);
      void saveProfile(profile).then(() => {
        setStatus('Profile saved');
        setTone('ok');
      });
    } catch (e) {
      setStatus(`Validation error: ${e instanceof Error ? e.message : String(e)}`);
      setTone('err');
    }
  };

  return (
    <Section
      title="Profile"
      action={
        <>
          <ImportButton accept=".json,application/json" label="Import profile.json" onFile={importJson} />
          <DownloadButton
            label="Export JSON"
            content={JSON.stringify(profile, null, 2)}
            mime="application/json"
            fileName="profile.json"
          />
        </>
      }
    >
      <div className="grid">
        <TextField label="First Name" value={profile.firstName} onChange={(v) => set('firstName', v)} />
        <TextField label="Last Name" value={profile.lastName} onChange={(v) => set('lastName', v)} />
        <TextField label="Email" type="email" value={profile.email} onChange={(v) => set('email', v)} />
        <TextField label="Phone" value={profile.phone} onChange={(v) => set('phone', v)} />
        <TextField label="Address" value={profile.address} onChange={(v) => set('address', v)} />
        <TextField label="LinkedIn URL" value={profile.linkedin} onChange={(v) => set('linkedin', v)} />
        <TextField label="GitHub URL" value={profile.github} onChange={(v) => set('github', v)} />
        <TextField label="Portfolio URL" value={profile.portfolio} onChange={(v) => set('portfolio', v)} />
        <TextField label="Notice Period" value={profile.noticePeriod} onChange={(v) => set('noticePeriod', v)} />
        <TextField label="Salary Expectation" value={profile.salary} onChange={(v) => set('salary', v)} />
        <TextField label="Work Authorization" value={profile.workAuthorization} onChange={(v) => set('workAuthorization', v)} />
      </div>

      <label className="field">
        <span>Skills (one per line)</span>
        <textarea
          rows={5}
          value={profile.skills.join('\n')}
          onChange={(e) => set('skills', e.target.value.split('\n').map((s) => s.trim()).filter(Boolean))}
        />
      </label>

      <h3>Experience</h3>
      {profile.experience.map((exp, i) => (
        <fieldset key={i} className="block">
          <div className="grid">
            <TextField label="Title" value={exp.title} onChange={(v) => setExperience(i, { title: v })} />
            <TextField label="Company" value={exp.company} onChange={(v) => setExperience(i, { company: v })} />
            <TextField label="Location" value={exp.location ?? ''} onChange={(v) => setExperience(i, { location: v })} />
            <TextField label="Start" value={exp.startDate} onChange={(v) => setExperience(i, { startDate: v })} />
            <TextField label="End" value={exp.endDate ?? ''} onChange={(v) => setExperience(i, { endDate: v })} />
          </div>
          <label className="field">
            <span>Description</span>
            <textarea rows={3} value={exp.description} onChange={(e) => setExperience(i, { description: e.target.value })} />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={!!exp.current}
              onChange={(e) => setExperience(i, { current: e.target.checked, endDate: e.target.checked ? '' : exp.endDate })}
            />
            Current role
          </label>
          <button type="button" className="danger" onClick={() => set('experience', profile.experience.filter((_, idx) => idx !== i))}>
            Remove
          </button>
        </fieldset>
      ))}
      <button type="button" onClick={() => set('experience', [...profile.experience, blankExperience()])}>
        Add Experience
      </button>

      <h3>Education</h3>
      {profile.education.map((edu, i) => (
        <fieldset key={i} className="block">
          <div className="grid">
            <TextField label="School" value={edu.school} onChange={(v) => setEducation(i, { school: v })} />
            <TextField label="Degree" value={edu.degree} onChange={(v) => setEducation(i, { degree: v })} />
            <TextField label="Field" value={edu.field} onChange={(v) => setEducation(i, { field: v })} />
            <TextField label="Start" value={edu.startDate} onChange={(v) => setEducation(i, { startDate: v })} />
            <TextField label="End" value={edu.endDate} onChange={(v) => setEducation(i, { endDate: v })} />
          </div>
          <button type="button" className="danger" onClick={() => set('education', profile.education.filter((_, idx) => idx !== i))}>
            Remove
          </button>
        </fieldset>
      ))}
      <button type="button" onClick={() => set('education', [...profile.education, blankEducation()])}>
        Add Education
      </button>

      <div className="actions">
        <button type="button" className="primary" onClick={save}>
          Save Profile
        </button>
      </div>
      <StatusLine status={status} tone={tone} />
    </Section>
  );
}

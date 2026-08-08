import { describe, expect, it } from 'vitest';
import { AutofillEngine, classifyButton, chooseAction } from '@/src/core/autofill-engine';
import { greenhouseAdapter } from '@/src/adapters/greenhouse';
import { DEFAULT_CONFIG, DEFAULT_PROFILE, DEFAULT_TEMPLATES } from '@/src/shared/constants';
import type { AutofillProgress, Profile, ResumeFile } from '@/src/shared/types';

const FAST_CONFIG = {
  ...DEFAULT_CONFIG,
  autoSubmit: false,
  pauseBeforeSubmit: true,
  timing: { fillDelayMs: 0, nextStepDelayMs: 0, jitterMs: 0 },
};

const profile: Profile = {
  ...DEFAULT_PROFILE,
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  phone: '555-0100',
  workAuthorization: 'Authorized to work in the US without sponsorship',
};

function buildForm(): void {
  document.body.innerHTML = `
    <form id="application_form">
      <label for="fn">First Name *</label>
      <input id="fn" name="job_application[first_name]" required>
      <label for="ln">Last Name</label>
      <input id="ln" name="job_application[last_name]">
      <label for="em">Email</label>
      <input id="em" name="job_application[email]" type="email">
      <label for="ph">Phone</label>
      <input id="ph" name="job_application[phone]">
      <label for="q">Why do you want to work here?</label>
      <textarea id="q" name="job_application[answer_attributes][1][text]"></textarea>
      <label for="wa">Work authorization</label>
      <select id="wa" name="job_application[work_authorization]">
        <option>US Citizen</option>
        <option>I am authorized to work in the United States without sponsorship</option>
      </select>
      <button type="button" id="next">Next</button>
    </form>
  `;
  document.getElementById('next')!.addEventListener('click', () => {
    document.getElementById('application_form')!.innerHTML =
      '<h3>Review your application</h3><button type="button" id="submit">Submit Application</button>';
  });
}

function buildSubmitFlow(): void {
  document.body.innerHTML = `
    <form id="application_form">
      <input name="first_name">
      <button type="button" id="next">Next</button>
    </form>
  `;
  document.getElementById('next')!.addEventListener('click', () => {
    const form = document.getElementById('application_form')!;
    form.innerHTML = '<button type="button" id="submit">Submit Application</button>';
    form.querySelector('#submit')!.addEventListener('click', () => {
      form.innerHTML = '<p>Thanks</p>';
    });
  });
}

function makeResume(): ResumeFile {
  return { name: 'resume.pdf', mime: 'application/pdf', bytes: new Uint8Array([1, 2, 3]).buffer };
}

function buildResumeForm(): void {
  document.body.innerHTML = `
    <form id="application_form">
      <label for="fn">First Name *</label>
      <input id="fn" name="job_application[first_name]" required>
      <label for="rs">Resume</label>
      <input id="rs" name="job_application[resume]" type="file">
      <button type="button" id="next">Next</button>
    </form>
  `;
  document.getElementById('next')!.addEventListener('click', () => {
    document.getElementById('application_form')!.innerHTML =
      '<h3>Review your application</h3><button type="button" id="submit">Submit Application</button>';
  });
}

function makeEngine(
  onStatus: (p: AutofillProgress) => void,
  opts?: { dryRun?: boolean; resume?: ResumeFile | null },
): AutofillEngine {
  return new AutofillEngine({
    config: { ...FAST_CONFIG, dryRun: opts?.dryRun ?? false },
    profile,
    templates: DEFAULT_TEMPLATES,
    adapter: greenhouseAdapter,
    onStatus,
    resume: async () => opts?.resume ?? null,
  });
}

describe('classifyButton', () => {
  it('recognizes next and submit actions', () => {
    expect(classifyButton('Next')).toBe('next');
    expect(classifyButton('Continue')).toBe('next');
    expect(classifyButton('Review')).toBe('next');
    expect(classifyButton('Submit Application')).toBe('submit');
    expect(classifyButton('Apply now')).toBe('submit');
    expect(classifyButton('Cancel')).toBeNull();
  });

  it('recognizes finish, apply, save and continue', () => {
    expect(classifyButton('Finish')).toBe('submit');
    expect(classifyButton('Apply')).toBe('submit');
    expect(classifyButton('Submit')).toBe('submit');
    expect(classifyButton('Save and Continue')).toBe('next');
    expect(classifyButton('Continue to next step')).toBe('next');
    expect(classifyButton('Back')).toBeNull();
  });
});

describe('chooseAction', () => {
  it('prefers submit over next', () => {
    document.body.innerHTML =
      '<button type="button">Next</button><button type="button">Submit Application</button>';
    const action = chooseAction(document);
    expect(action?.kind).toBe('submit');
  });

  it('respects skip selectors', () => {
    document.body.innerHTML =
      '<button type="button" id="cancel">Cancel</button><button type="button">Next</button>';
    const action = chooseAction(document, { skipButtonSelectors: ['#cancel'] });
    expect(action?.kind).toBe('next');
  });

  it('falls back to the owner document when the button is outside the scope', () => {
    document.body.innerHTML =
      '<form id="f"><input name="a"></form><button type="button" id="out">Submit Application</button>';
    const action = chooseAction(document.getElementById('f')!);
    expect(action?.kind).toBe('submit');
    expect(action?.el).toBe(document.getElementById('out'));
  });

  it('treats a generic primary submit button as submit', () => {
    document.body.innerHTML = '<button type="submit">Go</button>';
    const action = chooseAction(document);
    expect(action?.kind).toBe('submit');
  });
});

describe('AutofillEngine', () => {
  it('fills the form and pauses at review', async () => {
    buildForm();
    const statuses: AutofillProgress[] = [];
    const engine = makeEngine((p) => statuses.push(p));
    await engine.start();

    const fields = engine.getFields();
    const firstName = fields.find((f) => f.type === 'firstName');
    expect(firstName?.status).toBe('filled');
    expect(firstName?.filledValue).toBe('Jane');
    expect(fields.find((f) => f.type === 'email')?.filledValue).toBe('jane@example.com');
    expect(fields.find((f) => f.type === 'workAuthorization')?.filledValue).toBe(profile.workAuthorization);
    expect(fields.find((f) => f.type === 'question')?.filledValue).toContain('excited');
    expect(engine.getStatus()).toBe('review');
    expect(statuses.some((s) => s.status === 'review')).toBe(true);
    expect(engine.getReport()?.step).toBeGreaterThanOrEqual(1);
  });

  it('submits when autoSubmit is enabled', async () => {
    buildSubmitFlow();
    const config = { ...FAST_CONFIG, autoSubmit: true, pauseBeforeSubmit: false };
    const engine = new AutofillEngine({
      config,
      profile,
      templates: DEFAULT_TEMPLATES,
      adapter: greenhouseAdapter,
      onStatus: () => {},
    });
    await engine.start();
    expect(engine.getStatus()).toBe('done');
    expect(document.getElementById('application_form')?.innerHTML).toContain('Thanks');
  });

  it('reports an error when no form exists', async () => {
    document.body.innerHTML = '<div>nothing here</div>';
    const engine = makeEngine(() => {});
    await engine.start();
    expect(engine.getStatus()).toBe('error');
  });

  it('uploads the resume file when provided', async () => {
    buildResumeForm();
    const resumeInput = document.getElementById('rs') as HTMLInputElement;
    const engine = makeEngine(() => {}, { resume: makeResume() });
    await engine.start();
    expect(resumeInput.files?.length).toBe(1);
    expect(resumeInput.files?.[0]?.name).toBe('resume.pdf');
    expect(engine.getStatus()).toBe('review');
  });

  it('emits live progress details during filling', async () => {
    buildForm();
    const statuses: AutofillProgress[] = [];
    const engine = makeEngine((p) => statuses.push(p), { resume: makeResume() });
    await engine.start();
    const progress = [...statuses].reverse().find((s) => s.status === 'filling');
    expect(progress).toBeTruthy();
    expect(progress?.fieldsTotal).toBeGreaterThan(0);
    expect(progress?.fieldsFilled).toBe(progress?.fieldsTotal);
    expect(progress?.resumeUploaded).toBe(false);
    expect(progress?.platform).toBe('greenhouse');
    const final = statuses[statuses.length - 1];
    expect(final?.report?.step).toBeGreaterThanOrEqual(1);
  });

  it('dry run fills nothing and stops before clicking', async () => {
    buildForm();
    const engine = makeEngine(() => {}, { dryRun: true });
    await engine.start();
    expect(engine.getStatus()).toBe('review');
    const firstName = document.getElementById('fn') as HTMLInputElement | null;
    expect(firstName?.value).toBe('');
    const progress = engine.getProgress();
    expect(progress?.dryRun).toBe(true);
    expect(progress?.dryRunSummary?.known).toBeGreaterThan(0);
    expect(document.getElementById('application_form')?.innerHTML).toContain('Next');
  });

  it('pauses at review instead of aborting when a step throws', async () => {
    buildForm();
    document.getElementById('ln')!.closest = () => {
      throw new Error('closest boom');
    };
    const engine = makeEngine(() => {});
    await engine.start();
    expect(engine.getStatus()).toBe('review');
    const runReport = engine.getProgress().runReport;
    expect(runReport?.stoppedAt).toBe('review');
    expect(runReport?.warnings.some((w) => w.includes('Step 1 failed'))).toBe(true);
  });

  it('marks a failing field as error and continues with the rest', async () => {
    buildForm();
    const email = document.getElementById('em') as HTMLInputElement;
    email.dispatchEvent = () => {
      throw new Error('dispatch boom');
    };
    const engine = makeEngine(() => {});
    await engine.start();
    expect(engine.getStatus()).toBe('review');
    const fields = engine.getFields();
    expect(fields.find((f) => f.type === 'email')?.status).toBe('error');
    expect(fields.find((f) => f.type === 'firstName')?.status).toBe('filled');
    expect(engine.getReport()?.errors).toBeGreaterThanOrEqual(1);
  });

  it('emits a run report when the run finishes', async () => {
    buildForm();
    const engine = makeEngine(() => {});
    await engine.start();
    const report = engine.getProgress().runReport;
    expect(report).toBeTruthy();
    expect(report?.platform).toBe('greenhouse');
    expect(report?.stoppedAt).toBe('review');
    expect(report?.success).toBe(false);
    expect(report?.fieldsFound).toBeGreaterThan(0);
    expect(report?.fieldsFilled).toBeGreaterThan(0);
    expect(report?.navigationSteps.length).toBeGreaterThan(0);
    expect(report?.durationMs).toBeGreaterThanOrEqual(0);
    expect(report?.resumeUpload).toBe('none');
  });

  it('reports success when submitted', async () => {
    buildSubmitFlow();
    const config = { ...FAST_CONFIG, autoSubmit: true, pauseBeforeSubmit: false };
    const engine = new AutofillEngine({
      config,
      profile,
      templates: DEFAULT_TEMPLATES,
      adapter: greenhouseAdapter,
      onStatus: () => {},
    });
    await engine.start();
    const report = engine.getProgress().runReport;
    expect(report?.success).toBe(true);
    expect(report?.stoppedAt).toBe('done');
  });

  it('reports uploaded resume in the run report', async () => {
    buildResumeForm();
    const engine = makeEngine(() => {}, { resume: makeResume() });
    await engine.start();
    expect(engine.getProgress().runReport?.resumeUpload).toBe('uploaded');
  });

  it('reports manual resume when the form has no upload input', async () => {
    buildForm();
    const engine = makeEngine(() => {}, { resume: makeResume() });
    await engine.start();
    expect(engine.getProgress().runReport?.resumeUpload).toBe('manual');
  });
});

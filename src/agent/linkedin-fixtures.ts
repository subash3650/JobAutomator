export type FixtureExpected = 'easy-apply' | 'external' | 'none';

export interface DetectorFixture {
  name: string;
  expected: FixtureExpected;
  url: string;
  html: string;
}

export const EASY_APPLY_MODERN_FIXTURE = `
<div class="jobs-search__job-details--container">
  <div class="jobs-unified-top-card__content--two-pane">
    <div class="job-details-actions">
      <button class="jobs-apply-button jobs-apply-button--green artdeco-button artdeco-button--3"
              aria-label="Easy Apply to Senior Software Engineer">Easy Apply</button>
      <button aria-label="Save">Save</button>
    </div>
  </div>
</div>`;

export const EASY_APPLY_PLAIN_BUTTON_FIXTURE = `
<div class="jobs-search__job-details--container">
  <div class="job-details-actions">
    <button class="jobs-apply-button jobs-apply-button--green artdeco-button" aria-label="Apply">Apply</button>
    <button aria-label="Share">Share</button>
  </div>
</div>`;

export const EASY_APPLY_ROLE_BUTTON_FIXTURE = `
<div class="jobs-search__job-details--container">
  <div class="job-details-actions">
    <div class="jobs-apply-button" role="button" tabindex="0" aria-label="Easy Apply to Backend Engineer">Easy Apply</div>
  </div>
</div>`;

export const EASY_APPLY_DATA_TEST_FIXTURE = `
<div class="jobs-search__job-details--container">
  <div class="job-details-actions">
    <button data-test-easy-apply-button>Easy Apply</button>
  </div>
</div>`;

export const EXTERNAL_APPLY_MODERN_FIXTURE = `
<div class="jobs-search__job-details--container">
  <div class="job-details-actions">
    <a class="jobs-apply-button jobs-apply-button--external artdeco-button"
       href="https://boards.greenhouse.io/acme/jobs/42">Apply</a>
  </div>
</div>`;

export const EXTERNAL_APPLY_DATA_TEST_FIXTURE = `
<div class="jobs-search__job-details--container">
  <div class="job-details-actions">
    <a data-test-external-apply-button href="https://jobs.lever.co/acme/apply/7">Apply</a>
  </div>
</div>`;

export const NO_APPLY_FIXTURE = `
<div class="jobs-search__job-details--container">
  <div class="job-details-actions">
    <button aria-label="Save">Save</button>
    <button aria-label="Share">Share</button>
  </div>
</div>`;

export const CLOSED_JOB_FIXTURE = `
<div class="jobs-unified-top-card jobs-unified-top-card--closed">
  <h1 class="jobs-unified-top-card__job-title">Backend Engineer</h1>
  <div class="jobs-unified-top-card__company-name">Acme</div>
  <p>This position has been closed.</p>
</div>`;

export const DETECTOR_FIXTURES: DetectorFixture[] = [
  {
    name: 'modern-easy-apply',
    expected: 'easy-apply',
    url: 'https://www.linkedin.com/jobs/view/1',
    html: EASY_APPLY_MODERN_FIXTURE,
  },
  {
    name: 'plain-apply-button',
    expected: 'easy-apply',
    url: 'https://www.linkedin.com/jobs/view/2',
    html: EASY_APPLY_PLAIN_BUTTON_FIXTURE,
  },
  {
    name: 'role-button-easy-apply',
    expected: 'easy-apply',
    url: 'https://www.linkedin.com/jobs/view/3',
    html: EASY_APPLY_ROLE_BUTTON_FIXTURE,
  },
  {
    name: 'easy-apply-data-test',
    expected: 'easy-apply',
    url: 'https://www.linkedin.com/jobs/view/4',
    html: EASY_APPLY_DATA_TEST_FIXTURE,
  },
  {
    name: 'modern-external-apply',
    expected: 'external',
    url: 'https://www.linkedin.com/jobs/view/5',
    html: EXTERNAL_APPLY_MODERN_FIXTURE,
  },
  {
    name: 'external-apply-data-test',
    expected: 'external',
    url: 'https://www.linkedin.com/jobs/view/6',
    html: EXTERNAL_APPLY_DATA_TEST_FIXTURE,
  },
  {
    name: 'no-apply-method',
    expected: 'none',
    url: 'https://www.linkedin.com/jobs/view/7',
    html: NO_APPLY_FIXTURE,
  },
  {
    name: 'closed-job',
    expected: 'none',
    url: 'https://www.linkedin.com/jobs/view/8',
    html: CLOSED_JOB_FIXTURE,
  },
];

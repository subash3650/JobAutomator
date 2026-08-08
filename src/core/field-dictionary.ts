import type { DictionaryEntry, FieldType } from '@/src/shared/types';

export const BASE_FIELD_DICTIONARY: DictionaryEntry[] = [
  {
    type: 'firstName',
    aliases: ['first name', 'given name', 'first name of applicant', 'applicant first name', 'legal first name', 'firstname', 'first'],
  },
  {
    type: 'lastName',
    aliases: ['last name', 'family name', 'surname', 'applicant last name', 'legal last name', 'lastname', 'last'],
  },
  {
    type: 'fullName',
    aliases: ['full name', 'your name', 'applicant name', 'candidate name', 'name'],
  },
  {
    type: 'email',
    aliases: ['email', 'email address', 'e-mail address', 'e-mail', 'contact email', 'primary email', 'applicant email', 'your email'],
  },
  {
    type: 'phone',
    aliases: ['phone', 'phone number', 'mobile', 'mobile number', 'contact number', 'telephone', 'telephone number', 'cell phone', 'primary phone'],
  },
  {
    type: 'address',
    aliases: ['address', 'street address', 'current address', 'home address', 'mailing address', 'primary address'],
  },
  { type: 'city', aliases: ['city', 'town', 'city / town'] },
  { type: 'state', aliases: ['state', 'province', 'region', 'state / province'] },
  { type: 'zip', aliases: ['zip', 'zip code', 'postal code', 'postcode', 'zip/postal code'] },
  {
    type: 'linkedin',
    aliases: ['linkedin', 'linkedin url', 'linkedin profile', 'linkedin profile url', 'linkedin link', 'linkedin url (optional)'],
  },
  { type: 'github', aliases: ['github', 'github url', 'github profile', 'github profile url', 'github link'] },
  {
    type: 'portfolio',
    aliases: ['portfolio', 'portfolio url', 'website', 'personal website', 'personal site', 'website url', 'blog url', 'personal website url'],
  },
  { type: 'resume', aliases: ['resume', 'cv', 'curriculum vitae', 'upload resume', 'attach resume', 'upload cv', 'resume/cv', 'your resume'] },
  { type: 'coverLetter', aliases: ['cover letter', 'cover letter text', 'cover note'] },
  { type: 'skills', aliases: ['skills', 'technical skills', 'skillset', 'skill set', 'relevant skills'] },
  { type: 'company', aliases: ['current company', 'current employer', 'company name', 'employer'] },
  {
    type: 'title',
    aliases: ['current job title', 'current title', 'job title', 'position title', 'most recent title', 'job title at company'],
  },
  { type: 'education', aliases: ['education', 'highest education', 'highest level of education', 'education level', 'degree', 'school'] },
  { type: 'noticePeriod', aliases: ['notice period', 'how much notice', 'notice required', 'notice', 'length of notice period'] },
  {
    type: 'salary',
    aliases: ['salary expectation', 'salary expectations', 'desired salary', 'expected salary', 'compensation expectation', 'annual salary expectation', 'salary'],
  },
  {
    type: 'workAuthorization',
    aliases: [
      'work authorization',
      'authorization to work',
      'right to work',
      'work eligibility',
      'eligible to work',
      'legally authorized',
      'visa status',
      'work status',
      'sponsorship',
    ],
  },
  { type: 'gender', aliases: ['gender', 'gender identity', 'sex'] },
  { type: 'pronouns', aliases: ['pronouns', 'preferred pronouns', 'pronoun'] },
  {
    type: 'eeo',
    aliases: ['race', 'ethnicity', 'race/ethnicity', 'veteran status', 'veteran', 'disability status', 'disability', 'sexual orientation', 'veteran status self-identification'],
  },
  {
    type: 'consent',
    aliases: ['consent', 'i agree', 'i acknowledge', 'agree to', 'privacy policy', 'terms of service', 'terms and conditions', 'authorize', 'authorization', 'opt in', 'accept', 'signature'],
  },
];

export function mergeFieldDictionaries(
  base: DictionaryEntry[] = BASE_FIELD_DICTIONARY,
  hints: DictionaryEntry[] = [],
): DictionaryEntry[] {
  const merged = new Map<FieldType, DictionaryEntry>();
  for (const entry of base) {
    merged.set(entry.type, { type: entry.type, aliases: [...entry.aliases] });
  }
  for (const entry of hints) {
    const existing = merged.get(entry.type);
    if (existing) {
      existing.aliases = [...existing.aliases, ...entry.aliases];
    } else {
      merged.set(entry.type, { type: entry.type, aliases: [...entry.aliases] });
    }
  }
  return [...merged.values()];
}

export function applyFieldOverrides(dictionary: DictionaryEntry[], overrides: Record<string, FieldType>): DictionaryEntry[] {
  const entries = [...dictionary];
  for (const [label, type] of Object.entries(overrides)) {
    if (!label) continue;
    const existing = entries.find((e) => e.type === type);
    if (existing) {
      existing.aliases = [...existing.aliases, label];
    } else {
      entries.push({ type, aliases: [label] });
    }
  }
  return entries;
}

import { useState, useCallback } from 'react';
import { resumeWithAnswers } from '@/dashboard/src/bridge/messaging';
import { Card } from '@/dashboard/src/components/ui/card';
import type { PendingAction, PendingField } from '@/src/shared/types';

interface PendingPanelProps {
  jobTitle: string;
  company: string;
  action: PendingAction;
}

function FieldInput({ field, value, onChange }: { field: PendingField; value: string; onChange: (v: string) => void }) {
  const controlType = field.controlType || 'text';

  // Textarea
  if (controlType === 'textarea') {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Type your answer..."
        rows={4}
        style={{
          width: '100%',
          padding: '8px 12px',
          border: '1px solid var(--border, #333)',
          borderRadius: '6px',
          background: 'var(--card, #1a1a2e)',
          color: 'var(--foreground, #eee)',
          fontSize: '14px',
          fontFamily: 'inherit',
          resize: 'vertical',
        }}
      />
    );
  }

  // Combobox or Custom Select
  if (controlType === 'combobox' || controlType === 'custom-select') {
    const opts = field.options || [];
    const listId = `datalist-${field.label.replace(/[^a-zA-Z0-9]/g, '-')}`;
    return (
      <div>
        <input
          type="text"
          list={listId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type or select an option..."
          style={{
            width: '100%',
            padding: '8px 12px',
            border: '1px solid var(--border, #333)',
            borderRadius: '6px',
            background: 'var(--card, #1a1a2e)',
            color: 'var(--foreground, #eee)',
            fontSize: '14px',
          }}
        />
        {opts.length > 0 && (
          <datalist id={listId}>
            {opts.map((opt) => (
              <option key={opt} value={opt} />
            ))}
          </datalist>
        )}
      </div>
    );
  }

  // Select / Multiselect
  if (controlType === 'select' || controlType === 'multiselect') {
    const opts = field.options || [];
    if (opts.length === 0) {
      return (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type your answer..."
          style={{
            width: '100%',
            padding: '8px 12px',
            border: '1px solid var(--border, #333)',
            borderRadius: '6px',
            background: 'var(--card, #1a1a2e)',
            color: 'var(--foreground, #eee)',
            fontSize: '14px',
          }}
        />
      );
    }
    return (
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: '100%',
          padding: '8px 12px',
          border: '1px solid var(--border, #333)',
          borderRadius: '6px',
          background: 'var(--card, #1a1a2e)',
          color: 'var(--foreground, #eee)',
          fontSize: '14px',
        }}
      >
        <option value="">Select an option...</option>
        {opts.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
      </select>
    );
  }

  // Radio button group
  if (controlType === 'radio') {
    const opts = field.options && field.options.length > 0 ? field.options : ['Yes', 'No'];
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {opts.map((opt) => (
          <label
            key={opt}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              fontSize: '14px',
              color: 'var(--foreground, #eee)',
            }}
          >
            <input
              type="radio"
              name={field.label}
              value={opt}
              checked={value === opt}
              onChange={() => onChange(opt)}
              style={{ accentColor: 'var(--primary, #6366f1)' }}
            />
            {opt}
          </label>
        ))}
      </div>
    );
  }

  // Checkbox
  if (controlType === 'checkbox') {
    return (
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          cursor: 'pointer',
          fontSize: '14px',
          color: 'var(--foreground, #eee)',
        }}
      >
        <input
          type="checkbox"
          checked={value === 'true' || value === 'Yes'}
          onChange={(e) => onChange(e.target.checked ? 'true' : 'false')}
          style={{ accentColor: 'var(--primary, #6366f1)' }}
        />
        Enable / Confirm
      </label>
    );
  }

  // Default input (text, number, date, email, tel, etc.)
  const inputType = ['number', 'date', 'email', 'tel'].includes(controlType) ? controlType : 'text';
  return (
    <input
      type={inputType}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Type your answer..."
      style={{
        width: '100%',
        padding: '8px 12px',
        border: '1px solid var(--border, #333)',
        borderRadius: '6px',
        background: 'var(--card, #1a1a2e)',
        color: 'var(--foreground, #eee)',
        fontSize: '14px',
      }}
    />
  );
}

const REASON_LABELS: Record<string, string> = {
  UNKNOWN_FIELD: 'Unknown Questions',
  VALIDATION: 'Form Validation Error',
  UPLOAD_REQUIRED: 'Upload Required',
  MANUAL_STEP: 'Manual Step Required',
  CAPTCHA: 'Captcha Detected',
  STUCK_LOOP: 'Stuck on Same Page',
};

export function PendingPanel({ jobTitle, company, action }: PendingPanelProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const f of action.fields) init[f.label] = true;
    return init;
  });
  const [submitting, setSubmitting] = useState(false);

  const updateAnswer = useCallback((label: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [label]: value }));
  }, []);

  const toggleRemember = useCallback((label: string) => {
    setRemember((prev) => ({ ...prev, [label]: !prev[label] }));
  }, []);

  const handleSubmit = useCallback(async () => {
    setSubmitting(true);
    try {
      await resumeWithAnswers(answers, remember);
    } catch (err) {
      console.error('Resume failed:', err);
    } finally {
      setSubmitting(false);
    }
  }, [answers, remember]);

  const hasFields = action.fields.length > 0;
  const allAnswered = hasFields && action.fields.every((f) => answers[f.label]?.trim());

  return (
    <Card style={{
      padding: '20px',
      border: '2px solid #f59e0b',
      background: 'var(--card, #1a1a2e)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
        <span style={{ fontSize: '20px' }}>⚠️</span>
        <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#f59e0b' }}>
          Application Paused
        </h3>
      </div>

      <p style={{ margin: '4px 0 12px', fontSize: '13px', color: 'var(--muted-foreground, #888)' }}>
        {jobTitle} @ {company} — {REASON_LABELS[action.reason] ?? action.reason}
      </p>

      {hasFields ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {action.fields.map((field) => (
            <div key={field.label}>
              <label style={{
                display: 'block',
                fontSize: '13px',
                fontWeight: 500,
                marginBottom: '6px',
                color: 'var(--foreground, #eee)',
              }}>
                {field.label}
              </label>

              <FieldInput
                field={field}
                value={answers[field.label] ?? ''}
                onChange={(v) => updateAnswer(field.label, v)}
              />

              <label style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                marginTop: '6px',
                fontSize: '12px',
                color: 'var(--muted-foreground, #888)',
                cursor: 'pointer',
              }}>
                <input
                  type="checkbox"
                  checked={remember[field.label] ?? true}
                  onChange={() => toggleRemember(field.label)}
                  style={{ accentColor: '#6366f1' }}
                />
                Remember this answer forever
              </label>
            </div>
          ))}
        </div>
      ) : (
        <p style={{ fontSize: '13px', color: 'var(--muted-foreground, #888)' }}>
          Please check the application page and resolve the issue manually, then click continue.
        </p>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={submitting || (hasFields && !allAnswered)}
        style={{
          marginTop: '16px',
          width: '100%',
          padding: '10px',
          borderRadius: '8px',
          border: 'none',
          background: submitting || (hasFields && !allAnswered)
            ? 'var(--muted, #333)'
            : '#6366f1',
          color: '#fff',
          fontSize: '14px',
          fontWeight: 600,
          cursor: submitting || (hasFields && !allAnswered) ? 'not-allowed' : 'pointer',
        }}
      >
        {submitting ? 'Resuming...' : 'Save & Continue'}
      </button>
    </Card>
  );
}

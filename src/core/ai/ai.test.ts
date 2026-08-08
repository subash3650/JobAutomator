import { describe, it, expect, vi, beforeEach } from 'vitest';
import { captureBrowserPerception, getPageSignature, elementMap } from './browser-perception';
import { askOllama } from './ollama-client';
import { runAiDecision } from './ai-decision';

describe('AI Phase 1 Tests', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  describe('Browser Perception Extraction', () => {
    it('should extract correct page info, fields, buttons, validation errors, and dialogs', () => {
      // 1. Setup Dialog/Modal
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      dialog.innerHTML = '<h2>Application Modal</h2><p>Please review your details</p>';
      document.body.appendChild(dialog);

      // 2. Setup Form Fields
      const form = document.createElement('form');
      
      // Text field with label for
      const label = document.createElement('label');
      label.setAttribute('for', 'salary-input');
      label.textContent = 'Desired Salary';
      const input = document.createElement('input');
      input.id = 'salary-input';
      input.type = 'number';
      input.required = true;
      input.value = '100000';
      form.appendChild(label);
      form.appendChild(input);

      // Radio group
      const fieldset = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = 'Require Sponsorship';
      fieldset.appendChild(legend);
      
      const r1 = document.createElement('input');
      r1.type = 'radio';
      r1.name = 'sponsorship';
      r1.id = 'sp-yes';
      r1.value = 'Yes';
      const rl1 = document.createElement('label');
      rl1.setAttribute('for', 'sp-yes');
      rl1.textContent = 'Yes';
      
      const r2 = document.createElement('input');
      r2.type = 'radio';
      r2.name = 'sponsorship';
      r2.id = 'sp-no';
      r2.value = 'No';
      r2.checked = true;
      const rl2 = document.createElement('label');
      rl2.setAttribute('for', 'sp-no');
      rl2.textContent = 'No';

      fieldset.appendChild(r1);
      fieldset.appendChild(rl1);
      fieldset.appendChild(r2);
      fieldset.appendChild(rl2);
      form.appendChild(fieldset);

      // Validation error
      const errorDiv = document.createElement('div');
      errorDiv.className = 'error-message';
      errorDiv.setAttribute('role', 'alert');
      errorDiv.textContent = 'Desired Salary is required';
      form.appendChild(errorDiv);

      // Buttons
      const nextBtn = document.createElement('button');
      nextBtn.textContent = 'Next';
      nextBtn.type = 'submit';
      form.appendChild(nextBtn);

      document.body.appendChild(form);

      // Run perception extraction
      const perception = captureBrowserPerception(document.body);

      // Assert page info
      expect(perception.page).toBeDefined();
      expect(perception.page.title).toBe(document.title);

      // Assert Dialog
      expect(perception.dialog.visible).toBe(true);
      expect(perception.dialog.title).toBe('Application Modal');

      // Assert Fields
      expect(perception.fields).toHaveLength(2); // salary-input + sponsorship radio group
      
      const salaryField = perception.fields.find(f => f.label.includes('Salary'));
      expect(salaryField).toBeDefined();
      expect(salaryField!.controlType).toBe('number');
      expect(salaryField!.required).toBe(true);
      expect(salaryField!.filled).toBe(true);

      const radioGroupField = perception.fields.find(f => f.label.includes('Sponsorship'));
      expect(radioGroupField).toBeDefined();
      expect(radioGroupField!.controlType).toBe('radio');
      expect(radioGroupField!.options).toEqual(['Yes', 'No']);
      expect(radioGroupField!.filled).toBe(true);

      // Assert buttons
      expect(perception.buttons).toHaveLength(1);
      const firstButton = perception.buttons[0];
      expect(firstButton).toBeDefined();
      expect(firstButton!.text).toBe('Next');

      // Assert validation errors
      expect(perception.validationErrors).toHaveLength(1);
      const firstError = perception.validationErrors[0];
      expect(firstError).toBeDefined();
      expect(firstError!.text).toBe('Desired Salary is required');

      // Assert element mapping
      expect(elementMap.size).toBe(3);
    });
  });

  describe('Page Signature', () => {
    it('should generate same signature for identical page state, and different for modified state', () => {
      const p1 = {
        page: { url: 'http://test.com', hostname: 'test.com', title: 'Test' },
        dialog: { visible: false, title: '' },
        fields: [{ id: 'f0', label: 'Age', controlType: 'number', required: true, disabled: false, filled: false }],
        buttons: [{ id: 'b0', text: 'Next', disabled: false }],
        validationErrors: []
      };

      const sig1 = getPageSignature(p1);

      const p2 = { ...p1 };
      expect(getPageSignature(p2)).toBe(sig1);

      // Modify field status
      const p3 = {
        ...p1,
        fields: [{ id: 'f0', label: 'Age', controlType: 'number', required: true, disabled: false, filled: true }]
      };
      expect(getPageSignature(p3)).not.toBe(sig1);
    });
  });

  describe('Ollama Client & Error Handling', () => {
    it('should successfully make a request and return parsed response', async () => {
      const mockDecision = {
        pageState: 'FORM',
        fields: [{ id: 'ai-field-0', label: 'Desired Salary', semanticType: 'salary', controlType: 'number', status: 'filled', confidence: 0.95 }],
        primaryAction: { elementId: 'ai-button-0', action: 'NEXT', confidence: 0.9 },
        validationErrors: [],
        needsUserInput: false,
        applicationComplete: false,
        reasoning: ['Field is filled']
      };

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          message: {
            content: JSON.stringify(mockDecision)
          }
        })
      } as Response);

      const messages = [{ role: 'user', content: 'test prompt' }];
      const result = await askOllama<any>(messages);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(result).toEqual(mockDecision);
    });

    it('should retry once and return response on second attempt if first attempt fails', async () => {
      const mockDecision = { pageState: 'FORM' };

      // First attempt fails, second succeeds
      const fetchSpy = vi.spyOn(globalThis, 'fetch')
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            message: { content: JSON.stringify(mockDecision) }
          })
        } as Response);

      const result = await askOllama<any>([]);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(result).toEqual({ pageState: 'FORM' });
    });

    it('should return null and log warnings if Ollama returns malformed JSON', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          message: { content: 'invalid json content {' }
        })
      } as Response);

      const result = await askOllama<any>([]);
      expect(result).toBeNull();
    });

    it('should return null and handle timeout aborts gracefully', async () => {
      const err = new Error('The user aborted a request.');
      err.name = 'AbortError';
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(err);

      const result = await askOllama<any>([]);
      expect(result).toBeNull();
    });

    it('should return null and handle offline/unavailable Ollama service gracefully', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Failed to fetch'));

      const result = await askOllama<any>([]);
      expect(result).toBeNull();
    });
  });
});

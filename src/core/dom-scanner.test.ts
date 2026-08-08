import { describe, expect, it } from 'vitest';
import { findScope, scanControls, fieldFingerprint, isVisible, waitForControl } from '@/src/core/dom-scanner';

describe('dom-scanner', () => {
  it('findScope honors the container selector', () => {
    document.body.innerHTML = '<form id="application_form"><input name="first_name"></form><input name="other">';
    const scope = findScope(document, 'form#application_form');
    expect(scope).toBe(document.querySelector('form#application_form'));
  });

  it('findScope falls back to a dialog then a form', () => {
    document.body.innerHTML = '<div role="dialog"><input name="a"></div>';
    expect(findScope(document)).toBe(document.querySelector('div[role="dialog"]'));
    document.body.innerHTML = '<form><input name="a"></form>';
    expect(findScope(document)).toBe(document.querySelector('form'));
  });

  it('scanControls returns visible form controls', () => {
    document.body.innerHTML = `
      <input name="a">
      <input name="hidden" type="hidden">
      <input type="submit">
      <select name="b"></select>
      <textarea name="c"></textarea>
      <span>not a control</span>
    `;
    const controls = scanControls(document);
    const names = controls.map((el) => el.getAttribute('name'));
    expect(names).toEqual(['a', 'b', 'c']);
  });

  it('isVisible treats elements as visible when layout is unavailable', () => {
    document.body.innerHTML = '<input id="x" style="display:none"><input id="y">';
    expect(isVisible(document.getElementById('x')!)).toBe(false);
    expect(isVisible(document.getElementById('y')!)).toBe(true);
  });

  it('fieldFingerprint is stable and order independent', () => {
    document.body.innerHTML = '<input name="a"><input name="b">';
    const controls = scanControls(document);
    const reversed = [...controls].reverse();
    expect(fieldFingerprint(controls)).toBe(fieldFingerprint(reversed));
  });

  it('isVisible skips layout when the document has no layout', () => {
    document.body.innerHTML = '<input id="y">';
    const el = document.getElementById('y')!;
    let calls = 0;
    el.getBoundingClientRect = () => {
      calls += 1;
      return { width: 0, height: 0 } as DOMRect;
    };
    expect(isVisible(el)).toBe(true);
    expect(calls).toBe(0);
  });

  it('waitForControl resolves when controls appear', async () => {
    document.body.innerHTML = '<div id="host"></div>';
    const promise = waitForControl(document, '#host', 2000);
    document.getElementById('host')!.innerHTML = '<input name="a">';
    const result = await promise;
    expect(result).toBe(document.getElementById('host'));
  });

  it('waitForControl returns null on timeout', async () => {
    document.body.innerHTML = '<div id="host"></div>';
    const result = await waitForControl(document, '#host', 50);
    expect(result).toBeNull();
  });
});

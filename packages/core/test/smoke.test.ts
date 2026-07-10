import { describe, expect, it } from 'vitest';
import { VERSION } from '../src/index';

describe('smoke', () => {
  it('exports version', () => {
    expect(VERSION).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { BANK_CAP, bankDeposit, bankWithdraw, type Bank } from '../src/bank';
import type { ItemId } from '../src/items';

describe('bank', () => {
  it('deposits stack', () => {
    const bank: Bank = {};
    bankDeposit(bank, 'greenoak_timber');
    bankDeposit(bank, 'greenoak_timber');
    expect(bank.greenoak_timber).toBe(2);
  });

  it('refuses a NEW item id at the distinct-id cap, still stacks existing', () => {
    const bank: Bank = {};
    for (let i = 0; i < BANK_CAP; i++) {
      expect(bankDeposit(bank, `stub_${i}` as ItemId)).toBe(true);
    }
    expect(bankDeposit(bank, 'river_dace')).toBe(false);
    expect(bankDeposit(bank, 'stub_0' as ItemId)).toBe(true);
    expect(bank['stub_0' as ItemId]).toBe(2);
  });

  it('withdraw clamps to available and deletes the key at zero', () => {
    const bank: Bank = { silver_perch: 3 };
    expect(bankWithdraw(bank, 'silver_perch', 2)).toBe(2);
    expect(bank.silver_perch).toBe(1);
    expect(bankWithdraw(bank, 'silver_perch', 10)).toBe(1);
    expect('silver_perch' in bank).toBe(false);
    expect(bankWithdraw(bank, 'silver_perch', 1)).toBe(0);
    expect(bankWithdraw(bank, 'duskfin_trout', 5)).toBe(0);
  });
});

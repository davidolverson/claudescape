import { describe, expect, it } from 'vitest';
import { deserialize, serialize } from '../src/serialize';
import { createInitialState, tick } from '../src/tick';

describe('serialization', () => {
  it('round-trips a live state exactly', () => {
    let s = createInitialState(99);
    s = tick(s, [{ type: 'moveTo', tile: { x: s.player.tile.x + 2, y: s.player.tile.y } }]);
    const back = deserialize(serialize(s));
    expect(back).toEqual(s);
  });

  it('rejects a tampered schema version', () => {
    const s = createInitialState(99);
    const json = serialize(s).replace('"schemaVersion":2', '"schemaVersion":1');
    expect(deserialize(json)).toBeNull();
  });

  it('rejects garbage', () => {
    expect(deserialize('not json at all')).toBeNull();
    expect(deserialize('42')).toBeNull();
    expect(deserialize('{"schemaVersion":2}')).toBeNull();
  });
});

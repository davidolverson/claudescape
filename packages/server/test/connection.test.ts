import { describe, expect, it, vi } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RoomManager } from '../src/rooms';
import { Connection, type Socket } from '../src/connection';

function fakeSocket() {
  const sent: string[] = [];
  const sock: Socket = { send: (d) => sent.push(d), close: vi.fn(), on: () => {} };
  return { sock, sent };
}

describe('Connection', () => {
  it('handshakes: sends hello then a snapshot', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx-')) });
    const { sock, sent } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw(JSON.stringify({ t: 'hello', protocol: 1 }));
    const msgs = sent.map((s) => JSON.parse(s));
    expect(msgs[0].t).toBe('hello');
    expect(msgs[1].t).toBe('snapshot');
    expect(cx.room).not.toBeNull();
  });

  it('routes a cmd into the room buffer', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx2-')) });
    const { sock } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw(JSON.stringify({ t: 'hello', protocol: 1 }));
    await cx.handleRaw(JSON.stringify({ t: 'cmd', cmd: { type: 'openBank' } }));
    manager.tickAll();
    expect(cx.room!.state.player.action?.type).toBe('bank');
  });

  it('sends an error frame on garbage without throwing', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx3-')) });
    const { sock, sent } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw('{ broken');
    expect(JSON.parse(sent[sent.length - 1]!).t).toBe('error');
  });

  it('rejects a second hello and does not orphan a room', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx5-')) });
    const { sock, sent } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw(JSON.stringify({ t: 'hello', protocol: 1 }));
    const firstRoom = cx.room;
    await cx.handleRaw(JSON.stringify({ t: 'hello', protocol: 1, sessionId: 'aaaaaaaa' }));
    expect(cx.room).toBe(firstRoom); // still the original room
    expect(manager.liveCount).toBe(1); // no orphaned second room
    expect(JSON.parse(sent[sent.length - 1]!).t).toBe('error');
  });

  it('closes on protocol mismatch', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx4-')) });
    const { sock } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw(JSON.stringify({ t: 'hello', protocol: 999 }));
    expect(sock.close).toHaveBeenCalled();
  });
});

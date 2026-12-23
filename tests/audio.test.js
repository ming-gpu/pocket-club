const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const AudioFx = require('../audio.js');
const Pool = require('../physics.js');

function rig({ state = 'running', load = async (url) => url } = {}) {
  const started = [];
  const gains = [];
  let finishResume;
  const context = {
    state,
    destination: {},
    resume: () => new Promise((resolve) => {
      finishResume = () => { context.state = 'running'; resolve(); };
    }),
    decodeAudioData: async (bytes) => ({ bytes }),
    createGain() {
      const node = { gain: { value: 1 }, connect() {} };
      gains.push(node);
      return node;
    },
    createBufferSource() {
      return {
        start() { started.push(this); },
        connect() {},
        disconnect() {},
        stop() { assert.fail('an overlapping effect must not stop another source'); },
      };
    },
  };
  return { player: AudioFx.createPlayer(context, load), started, gains, finishResume: () => finishResume() };
}
const drain = () => new Promise(setImmediate);

function playEvent(player, type, ctx) {
  const name = AudioFx.eventSound(type, ctx);
  if (name) player.play(name);
}

test('every detected ball and rail impact on a strong break starts its own voice', async () => {
  const { player, started } = rig();
  await drain();
  const balls = Pool.rack();
  Pool.strike(balls[0], Pool.openingAngle(balls), 1);
  const events = [];
  for (let frame = 0; frame < 600 && Pool.step(balls, (type, a, b, speed) => {
    if (type !== 'hit' && type !== 'rail') return;
    events.push({ type, frame });
    playEvent(player, type, { speed, now: frame * Pool.dt * 1000, lastCollisionAt: frame * Pool.dt * 1000 });
  }, false); frame++) {}
  assert.ok(events.some(({ type }) => type === 'hit'));
  assert.ok(events.some(({ type }) => type === 'rail'));
  assert.ok(new Set(events.map(({ frame }) => frame)).size < events.length, 'fixture includes simultaneous impacts');
  assert.equal(new Set(started).size, events.length, 'each impact must start a new source synchronously with a warm cache');
  assert.ok(started.every((voice) => voice.buffer === started[0].buffer), 'voices reuse the decoded quack, not the playback node');
});

test('rapid effects also overlap while audio resumes and decodes', async () => {
  let finishLoad;
  const loading = new Promise((resolve) => { finishLoad = resolve; });
  const { player, started, finishResume } = rig({ state: 'suspended', load: () => loading });
  assert.equal(player.play('collision'), false, 'do not replay pre-gesture events');
  player.unlock();
  playEvent(player, 'hit', { speed: 1 });
  playEvent(player, 'rail', { speed: 1 });
  playEvent(player, 'pot', { shooter: 'blue' });
  finishResume();
  await drain();
  assert.equal(started.length, 0, 'wait for decoding');
  finishLoad(new ArrayBuffer(8));
  await drain();
  assert.equal(new Set(started).size, 3);
});

test('mute silences active voices and discards queued effects even if immediately unmuted', async () => {
  let finishLoad;
  const loading = new Promise((resolve) => { finishLoad = resolve; });
  const { player, started, gains } = rig({ load: () => loading });
  player.play('collision');
  player.setMuted(true);
  assert.equal(gains[0].gain.value, 0);
  assert.equal(player.play('collision'), false);
  player.setMuted(false);
  finishLoad(new ArrayBuffer(8));
  await drain();
  assert.equal(started.length, 0);
  player.play('collision');
  player.setMuted(true);
  assert.equal(started.length, 1);
  assert.equal(gains[0].gain.value, 0);
});

test('all impact strengths and both players map to the requested effects', () => {
  for (const shooter of ['red', 'blue']) {
    const ctx = { shooter, speed: 1, now: 0, lastCollisionAt: 0 };
    assert.equal(AudioFx.eventSound('hit', ctx), 'collision');
    assert.equal(AudioFx.eventSound('rail', ctx), 'collision');
    assert.equal(AudioFx.eventSound('pot', ctx), 'pocket');
  }
  for (const type of ['hit', 'rail', 'pot', 'end']) {
    assert.equal(AudioFx.eventSound(type, { muted: true }), null);
  }
  assert.equal(AudioFx.eventSound('end'), 'end');
  assert.equal(AudioFx.eventSound('end', { ended: true }), null);
});

test('audio session playback is opt-in and safe when unavailable or rejected', () => {
  const session = { type: 'auto' };
  assert.equal(AudioFx.setPlayback(true, { audioSession: session }), true);
  assert.equal(session.type, 'playback');
  assert.equal(AudioFx.setPlayback(false, { audioSession: session }), true);
  assert.equal(session.type, 'auto');

  assert.equal(AudioFx.setPlayback(true, {}), false);
  assert.equal(AudioFx.setPlayback(true, null), false);

  const blockedAccess = {
    get audioSession() {
      throw new Error('blocked');
    },
  };
  assert.equal(AudioFx.setPlayback(true, blockedAccess), false);

  const rejected = {
    audioSession: {
      set type(value) {
        throw new Error(`cannot set ${value}`);
      },
    },
  };
  assert.equal(AudioFx.setPlayback(true, rejected), false);
});

test('both duck effect files cross -40 dBFS within the first millisecond', () => {
  for (const name of ['collision', 'pocket']) {
    const wav = readFileSync(join(__dirname, '..', AudioFx.FILES[name]));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    const channels = wav.readUInt16LE(22);
    const sampleRate = wav.readUInt32LE(24);
    assert.equal(wav.readUInt16LE(34), 16);
    let offset = 12;
    while (offset + 8 < wav.length && wav.toString('ascii', offset, offset + 4) !== 'data') {
      const size = wav.readUInt32LE(offset + 4);
      offset += 8 + size + size % 2;
    }
    assert.equal(wav.toString('ascii', offset, offset + 4), 'data');
    const firstMillisecond = Math.floor(sampleRate / 1000) * channels;
    const peak = Math.max(...Array.from({ length: firstMillisecond }, (_, i) =>
      Math.abs(wav.readInt16LE(offset + 8 + i * 2))));
    assert.ok(peak >= 328, `${name} doesn't start promptly`);
  }
});

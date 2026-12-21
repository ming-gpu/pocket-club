const test = require('node:test');
const assert = require('node:assert/strict');
const AudioFx = require('../audio.js');

test('the unlocked media element is reused for playback (iOS gesture safety)', async () => {
  const instances = [];
  class MockAudio {
    constructor(src) {
      this.src = src;
      this.muted = false;
      this.currentTime = 0;
      this.playCalls = 0;
      instances.push(this);
    }
    play() {
      this.playCalls++;
      if (this.onPlay) this.onPlay(this);
      return this.playPromise || Promise.resolve();
    }
    pause() {}
  }
  const player = AudioFx.createPlayer(MockAudio);
  player.unlock();
  await Promise.resolve();
  const collision = player.clip('collision');
  const before = instances.length;
  assert.equal(player.play('collision', false, 500), true);
  assert.equal(instances.length, before, 'playing should not construct a fresh locked element');
  assert.equal(collision.playCalls, 2, 'one muted gesture prime plus the actual effect');
  assert.equal(player.play('collision', true, 700), false, 'mute blocks playback');
});

test('play requested during a pending user-gesture unlock waits then starts', async () => {
  const instances = [];
  let finishPrime;
  const primePromise = new Promise((resolve) => { finishPrime = resolve; });
  class MockAudio {
    constructor(src) {
      this.src = src;
      this.muted = false;
      this.currentTime = 0;
      this.playCalls = 0;
      this.playPromise = primePromise;
      instances.push(this);
    }
    play() {
      this.playCalls++;
      if (this.onPlay) this.onPlay(this);
      return this.playPromise;
    }
    pause() {}
  }
  const player = AudioFx.createPlayer(MockAudio);
  player.unlock();
  const collision = player.clip('collision');
  assert.equal(player.play('collision', false, 500), true);
  assert.equal(collision.playCalls, 1, 'defer playback until the gesture unlock promise settles');
  finishPrime();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(collision.playCalls, 2);
  assert.equal(collision.muted, false);
});

test('event mapping uses local MP3s for collision, pocket, and game end', () => {
  assert.deepEqual(AudioFx.FILES, {
    collision: 'sounds/mac-quack.mp3',
    pocket: 'sounds/duck-toy-sound.mp3',
    end: 'sounds/puppy-bark.mp3',
  });

  assert.equal(
    AudioFx.eventSound('hit', { muted: false, shooter: 'red', speed: 400, now: 1000, lastCollisionAt: 0 }),
    'collision',
  );
  assert.equal(AudioFx.eventSound('pot', { muted: false, shooter: 'red', speed: 200, now: 1000 }), 'pocket');
  assert.equal(AudioFx.eventSound('pot', { muted: false, shooter: 'blue', speed: 200, now: 1000 }), 'pocket');
  assert.equal(AudioFx.eventSound('rail', { muted: false, speed: 200, now: 1000, lastCollisionAt: 0 }), 'collision');
  assert.equal(AudioFx.eventSound('end', { muted: false, shooter: 'red', ended: false }), 'end');
});

test('mute blocks all mapped sound effects', () => {
  const muted = { muted: true, shooter: 'red', speed: 400, now: 1000, lastCollisionAt: 0, ended: false };
  assert.equal(AudioFx.eventSound('hit', muted), null);
  assert.equal(AudioFx.eventSound('pot', muted), null);
  assert.equal(AudioFx.eventSound('end', muted), null);
});

test('collision, wall and pocket effects play for either player', () => {
  const botShot = { muted: false, shooter: 'blue', speed: 900, now: 1000, lastCollisionAt: 0, ended: false };
  assert.equal(AudioFx.eventSound('hit', botShot), 'collision');
  assert.equal(AudioFx.eventSound('pot', botShot), 'pocket');
  assert.equal(AudioFx.eventSound('rail', botShot), 'collision');

  const playerShot = { ...botShot, shooter: 'red' };
  assert.equal(AudioFx.eventSound('hit', playerShot), 'collision');
  assert.equal(AudioFx.eventSound('pot', playerShot), 'pocket');
  assert.equal(AudioFx.eventSound('rail', playerShot), 'collision');
});

test('collision playback is throttled and win/lose fires once per game end', () => {
  assert.equal(
    AudioFx.eventSound('hit', { muted: false, shooter: 'red', speed: 400, now: 1000, lastCollisionAt: 950 }),
    null,
  );
  assert.equal(
    AudioFx.eventSound('hit', { muted: false, shooter: 'red', speed: 400, now: 1050, lastCollisionAt: 950 }),
    'collision',
  );

  assert.equal(AudioFx.eventSound('end', { muted: false, shooter: 'blue', ended: false }), 'end');
  assert.equal(AudioFx.eventSound('end', { muted: false, shooter: 'blue', ended: true }), null);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const AudioFx = require('../audio.js');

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
  assert.equal(AudioFx.eventSound('end', { muted: false, shooter: 'red', ended: false }), 'end');
});

test('mute blocks all mapped sound effects', () => {
  const muted = { muted: true, shooter: 'red', speed: 400, now: 1000, lastCollisionAt: 0, ended: false };
  assert.equal(AudioFx.eventSound('hit', muted), null);
  assert.equal(AudioFx.eventSound('pot', muted), null);
  assert.equal(AudioFx.eventSound('end', muted), null);
});

test('ball collision and pocket effects are player-only', () => {
  const botShot = { muted: false, shooter: 'blue', speed: 900, now: 1000, lastCollisionAt: 0, ended: false };
  assert.equal(AudioFx.eventSound('hit', botShot), null);
  assert.equal(AudioFx.eventSound('pot', botShot), null);

  const playerShot = { ...botShot, shooter: 'red' };
  assert.equal(AudioFx.eventSound('hit', playerShot), 'collision');
  assert.equal(AudioFx.eventSound('pot', playerShot), 'pocket');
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

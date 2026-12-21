'use strict';

const GameAudio = (() => {
  const FILES = {
    collision: 'sounds/mac-quack.mp3',
    pocket: 'sounds/duck-toy-sound.mp3',
    end: 'sounds/puppy-bark.mp3',
  };
  // Collision sounds are throttled to avoid machine-gun playback on breaks.
  const THROTTLE_MS = { collision: 90, pocket: 0, end: 0 };

  function eventSound(type, ctx = {}) {
    if (ctx.muted) return null;
    if (type === 'hit') {
      if ((ctx.speed || 0) <= 55) return null;
      // Only the player's shots trigger the quack effect.
      if (ctx.shooter !== 'red') return null;
      const last = ctx.lastCollisionAt || 0;
      const now = ctx.now || 0;
      if (THROTTLE_MS.collision && now - last < THROTTLE_MS.collision) return null;
      return 'collision';
    }
    if (type === 'pot') {
      if (ctx.shooter !== 'red') return null;
      return 'pocket';
    }
    if (type === 'end') {
      if (ctx.ended) return null;
      return 'end';
    }
    return null;
  }

  return { FILES, THROTTLE_MS, eventSound };
})();

if (typeof module !== 'undefined') module.exports = GameAudio;

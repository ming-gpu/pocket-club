'use strict';

const GameAudio = (() => {
  const FILES = {
    collision: 'sounds/mac-quack-trimmed.wav',
    pocket: 'sounds/duck-toy-trimmed.wav',
    end: 'sounds/puppy-bark.mp3',
  };

  function eventSound(type, { muted, ended } = {}) {
    if (muted) return null;
    if (type === 'hit' || type === 'rail') return 'collision';
    if (type === 'pot') return 'pocket';
    if (type === 'end' && !ended) return 'end';
    return null;
  }

  async function fetchBytes(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url}: HTTP ${response.status}`);
    return response.arrayBuffer();
  }

  function createPlayer(context, load = fetchBytes) {
    const output = context.createGain();
    output.connect(context.destination);
    const collisionMix = context.createGain();
    collisionMix.gain.value = 0.12; // Leave headroom for several quacks on a break.
    collisionMix.connect(output);
    const buffers = new Map();
    const loading = new Map();
    let muted = false;
    let muteGeneration = 0;
    let resuming;

    // Fetch/decode ahead of the first shot so there is no seek or loading delay.
    for (const [name, url] of Object.entries(FILES)) {
      loading.set(name, Promise.resolve().then(() => load(url))
        .then((bytes) => context.decodeAudioData(bytes))
        .then((buffer) => { buffers.set(name, buffer); return buffer; })
        .catch((error) => { console.warn(error); return null; }));
    }

    function unlock() {
      if (context.state === 'running' || resuming) return;
      // Call resume inside the real gesture (especially on iOS).
      resuming = context.resume().then(() => true, () => false).finally(() => { resuming = null; });
    }

    function setMuted(value) {
      if (value && !muted) muteGeneration++;
      muted = !!value;
      output.gain.value = muted ? 0 : 1;
    }

    function play(name) {
      if (muted || !loading.has(name) || (context.state !== 'running' && !resuming)) return false;
      const generation = muteGeneration;
      const start = (buffer) => {
        if (!buffer || muted || generation !== muteGeneration || context.state !== 'running') return;
        // Each effect has a new one-shot source. Starting it can't seek or stop another effect.
        const voice = context.createBufferSource();
        voice.buffer = buffer;
        voice.connect(name === 'collision' ? collisionMix : output);
        voice.onended = () => voice.disconnect();
        voice.start();
      };
      if (buffers.has(name) && context.state === 'running') start(buffers.get(name));
      else Promise.all([loading.get(name), resuming]).then(([buffer]) => start(buffer));
      return true;
    }

    return { output, unlock, play, setMuted };
  }

  function setPlayback(enabled, nav = typeof navigator === 'undefined' ? null : navigator) {
    try {
      const session = nav?.audioSession;
      if (!session) return false;
      session.type = enabled ? 'playback' : 'auto';
      return true;
    } catch {
      return false;
    }
  }

  return { FILES, eventSound, createPlayer, setPlayback };
})();

if (typeof module !== 'undefined') module.exports = GameAudio;

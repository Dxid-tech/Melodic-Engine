import assert from 'node:assert/strict';
import test from 'node:test';

test('Android playback stays synchronized when system controls are disabled', async () => {
  const updates = [];
  globalThis.CapacitorCustomPlatform = { name: 'android' };
  globalThis.Capacitor = {
    PluginHeaders: [{
      name: 'MelodicAudio',
      methods: [
        { name: 'updatePlayback', rtype: 'promise' },
        { name: 'addListener', rtype: 'callback' },
      ],
    }],
    nativePromise: async (_plugin, method, data) => {
      if (method === 'updatePlayback') updates.push(data);
    },
    nativeCallback: () => 'listener',
  };
  globalThis.window = {
    location: { protocol: 'https:', hostname: 'localhost', port: '', origin: 'https://localhost' },
  };
  globalThis.document = {
    addEventListener() {},
    querySelector: () => ({}),
  };
  globalThis.localStorage = { getItem: () => null };
  globalThis.Audio = class extends EventTarget {
    currentTime = 12;
    duration = 180;
    paused = false;
  };

  const { audioEngine } = await import('./audioEngine.ts');
  audioEngine.setMediaSessionEnabled(false);
  audioEngine.audio.dispatchEvent(new Event('play'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(updates.at(-1).isPlaying, true);
  assert.equal(updates.at(-1).mediaControlsEnabled, false);

  audioEngine.setMediaSessionEnabled(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(updates.at(-1).isPlaying, true);
  assert.equal(updates.at(-1).mediaControlsEnabled, true);

  audioEngine.audio.dispatchEvent(new Event('pause'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(updates.at(-1).isPlaying, false);
});

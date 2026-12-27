import type { SoundSample } from './sound-follower';

export interface SoundCapture {
  /** How loud the computer's sound is at this moment. */
  read(): SoundSample;
  close(): void;
}

const BASS_FROM_HZ = 30;
const BASS_TO_HZ = 150;

/**
 * Listens to the sound the computer is playing. Only the loudness of the
 * moment is read: nothing is recorded, saved or sent, and nothing is played.
 */
export async function openSoundCapture(onLost: () => void): Promise<SoundCapture> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    // Chromium refuses a request without a picture. It is dropped right away.
    video: true,
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  for (const track of stream.getVideoTracks()) track.stop();
  const [track] = stream.getAudioTracks();
  if (!track) throw new Error('The capture has no sound.');

  const context = new AudioContext({ sampleRate: 48_000 });
  const close = () => {
    track.onended = null;
    track.stop();
    if (context.state !== 'closed') void context.close();
  };
  track.onended = () => {
    close();
    onLost();
  };

  try {
    const analyser = new AnalyserNode(context, { fftSize: 2048, smoothingTimeConstant: 0 });
    context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    await context.resume();
    const wave = new Float32Array(analyser.fftSize);
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    const binWidth = context.sampleRate / analyser.fftSize;
    const [from, to] = [Math.floor(BASS_FROM_HZ / binWidth), Math.ceil(BASS_TO_HZ / binWidth)];

    return {
      read() {
        analyser.getFloatTimeDomainData(wave);
        analyser.getFloatFrequencyData(spectrum);
        const power = wave.reduce((sum, value) => sum + value * value, 0) / wave.length;
        const bass = spectrum.subarray(from, to + 1).reduce((sum, decibels) => sum + 10 ** (decibels / 10), 0);
        return { loudness: 10 * Math.log10(power), bass: 10 * Math.log10(bass) };
      },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

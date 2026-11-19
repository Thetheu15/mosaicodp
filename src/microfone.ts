/**
 * Microphone adapter (Android/iOS): expo-audio AudioStream, mono, 16-bit PCM, 44.1 kHz requested. Delivers raw PCM
 * chunks (never AAC/m4a); the actual sample rate is read from the stream. Nothing is written to disk.
 */
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { useRef } from 'react';
import { int16ToFloat } from '../core';

export interface Microfone {
  disponivel: boolean;
  /** Starts capture; resolves with the actual sample rate. Throws if the permission is denied. */
  iniciar(): Promise<number>;
  parar(): void;
}

export type OnAmostras = (x: Float64Array, fs: number, tMs: number) => void;

export function useMicrofone(onAmostras: OnAmostras): Microfone {
  const cb = useRef(onAmostras);
  cb.current = onAmostras;
  const { stream } = useAudioStream({
    sampleRate: 44100, channels: 1, encoding: 'int16',
    onBuffer: (b) => {
      if (b.channels !== 1) return;
      cb.current(int16ToFloat(b.data), b.sampleRate, Date.now());
    },
  });
  return {
    disponivel: !!stream,
    async iniciar() {
      const p = await requestRecordingPermissionsAsync();
      if (!p.granted) throw new Error('Permissão do microfone negada.');
      await setAudioModeAsync({ allowsRecording: true });
      await stream.start();
      return stream.sampleRate;
    },
    parar() {
      if (stream.isStreaming) stream.stop();
    },
  };
}

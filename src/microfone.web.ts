/**
 * Microphone adapter (web, demonstration only): getUserMedia without echo cancellation / noise suppression / AGC,
 * AudioContext at 44.1 kHz, chunks quantised to 16-bit PCM like the native stream. expo-audio's AudioStream has no
 * web implementation in SDK 58 (the hook returns stream: null).
 */
import { useRef } from 'react';
import { floatToInt16, int16ToFloat } from '../core';
import type { Microfone, OnAmostras } from './microfone';

export type { Microfone, OnAmostras } from './microfone';

export function useMicrofone(onAmostras: OnAmostras): Microfone {
  const cb = useRef(onAmostras);
  cb.current = onAmostras;
  const estado = useRef<{ ctx: AudioContext; media: MediaStream; node: ScriptProcessorNode } | null>(null);
  const disponivel = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  return {
    disponivel,
    async iniciar() {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const ctx = new AudioContext({ sampleRate: 44100 });
      const src = ctx.createMediaStreamSource(media);
      const node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => {
        const x = e.inputBuffer.getChannelData(0);
        cb.current(int16ToFloat(floatToInt16(x)), ctx.sampleRate, Date.now());
      };
      src.connect(node);
      node.connect(ctx.destination);
      estado.current = { ctx, media, node };
      return ctx.sampleRate;
    },
    parar() {
      const s = estado.current;
      if (!s) return;
      s.node.disconnect();
      s.media.getTracks().forEach((t) => t.stop());
      void s.ctx.close();
      estado.current = null;
    },
  };
}

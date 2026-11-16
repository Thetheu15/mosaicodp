/** Web build (demo plan B only): browser localStorage. Same interface as storage.ts. Not used on the phone. */
import type { Visita } from './flow';

const PIN_KEY = 'triagempd_pin';
const VIS_KEY = 'triagempd_visitas';

function ler(): Visita[] {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(VIS_KEY) ?? '[]') as Visita[];
  } catch {
    return [];
  }
}

function gravar(vs: Visita[]): void {
  try {
    globalThis.localStorage?.setItem(VIS_KEY, JSON.stringify(vs));
  } catch {
    /* storage blocked: the demo still runs, without persistence */
  }
}

let pinMem: string | null = null;

export async function lerPin(): Promise<string | null> {
  try {
    return globalThis.localStorage?.getItem(PIN_KEY) ?? pinMem;
  } catch {
    return pinMem;
  }
}

export async function gravarPin(pin: string): Promise<void> {
  pinMem = pin;
  try {
    globalThis.localStorage?.setItem(PIN_KEY, pin);
  } catch {
    /* ignore */
  }
}

export async function listarVisitas(): Promise<Visita[]> {
  return ler().sort((a, b) => b.criadoEm - a.criadoEm);
}

export async function salvarVisita(v: Visita): Promise<void> {
  gravar([...ler().filter((x) => x.id !== v.id), v]);
}

export async function apagarVisita(id: string): Promise<void> {
  gravar(ler().filter((x) => x.id !== id));
}

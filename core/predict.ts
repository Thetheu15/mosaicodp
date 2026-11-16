/** Model entry points used by the app. Sexo: 1 = masculino, 0 = feminino. */
import { predictLinear } from './linear';
import type { Models } from './models';
import type { SpiralFeatures } from './spiral';

type Num = number | null;

/** B1: livreto 1 do UPSIT (0-10) + idade + sexo -> P(PD). */
export function predictB1(m: Models, bk1: Num, idade: Num, sexo: Num): number {
  return predictLinear(m.modelos.b1, [bk1, idade, sexo]);
}

/** B4: UPSIT completo (0-40) + idade + sexo -> P(PD). */
export function predictB4(m: Models, upsit40: Num, idade: Num, sexo: Num): number {
  return predictLinear(m.modelos.b4, [upsit40, idade, sexo]);
}

/** Espiral (P6, 5 variáveis) -> P(PD). Exploratório: não dispensa ninguém do olfato (E8). */
export function predictSpiral(m: Models, f: SpiralFeatures): number {
  const lm = m.modelos.espiral;
  return predictLinear(lm, lm.features.map((k) => f[k as keyof SpiralFeatures] as number));
}

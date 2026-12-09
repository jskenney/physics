import { describe, expect, it } from 'vitest';
import { mathml, plain } from '../src/explain/math';

describe('formulas', () => {
  it('read as one line of ordinary text', () => {
    expect(plain('W = m × g = 0.42 ~kg × 9.8 ~m/s² = 4.1 ~N')).toBe('W = m × g = 0.42 kg × 9.8 m/s² = 4.1 N');
    expect(plain('a = {ΣF}/{m} = {4.1 ~N}/{0.42 ~kg} = 9.8 ~m/s² , "down"')).toBe('a = ΣF / m = 4.1 N / 0.42 kg = 9.8 m/s², down');
    expect(plain('μ = sqrt{μ_1 × μ_2}')).toBe('μ = √(μ₁ × μ₂)');
    expect(plain('KE = ½ m v^2')).toBe('KE = ½ m v²');
    expect(plain('F = c × size × ( v_air − v )')).toBe('F = c × size × (v_air − v)');
    expect(plain('v = ( 0.3 , −0.1 ) ~m/s')).toBe('v = (0.3, −0.1) m/s');
  });

  it('are set as MathML: numbers, letters, signs, upright units, real fractions, roots, powers and subscripts', () => {
    expect(mathml('W = 4.1 ~N')).toBe('<mrow><mi>W</mi><mo>=</mo><mn>4.1</mn><mspace width="0.25em"/><mtext>N</mtext></mrow>');
    expect(mathml('a = {ΣF}/{m}')).toContain('<mfrac><mrow><mi>ΣF</mi></mrow><mrow><mi>m</mi></mrow></mfrac>');
    expect(mathml('sqrt{μ_1 × μ_2}')).toBe('<mrow><msqrt><msub><mi>μ</mi><mn>1</mn></msub><mo>×</mo><msub><mi>μ</mi><mn>2</mn></msub></msqrt></mrow>');
    expect(mathml('½ m v^2')).toBe('<mrow><mfrac><mrow><mn>1</mn></mrow><mrow><mn>2</mn></mrow></mfrac><mi>m</mi><msup><mi>v</mi><mn>2</mn></msup></mrow>');
    expect(mathml('"so" x < 1')).toContain('<mtext>so</mtext>');
    expect(mathml('x < 1')).toContain('&lt;');
  });
});

import { describe, expect, it } from 'vitest';
import { MIN_PERSONALITY_LENGTH, personalityHint } from './characterQuality';

describe('personalityHint', () => {
  it('avisa si no hay personalidad', () => {
    expect(personalityHint('')).toContain('Sin personalidad');
    expect(personalityHint('   \n ')).toContain('Sin personalidad');
  });

  it('avisa si es muy corta', () => {
    expect(personalityHint('Sabio y paciente.')).toContain('muy corta');
  });

  it('no avisa cuando alcanza el mínimo, sin contar espacios alrededor', () => {
    expect(personalityHint('a'.repeat(MIN_PERSONALITY_LENGTH))).toBeNull();
    expect(personalityHint(`  ${'a'.repeat(MIN_PERSONALITY_LENGTH - 1)}  `)).toContain('muy corta');
  });
});

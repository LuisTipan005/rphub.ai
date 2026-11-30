import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedValue } from './useDebouncedValue';

describe('useDebouncedValue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('solo entrega el valor cuando deja de cambiar', () => {
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 300), {
      initialProps: { value: '' },
    });

    rerender({ value: 'f' });
    act(() => vi.advanceTimersByTime(200));
    rerender({ value: 'fa' });
    act(() => vi.advanceTimersByTime(200));
    rerender({ value: 'faro' });
    act(() => vi.advanceTimersByTime(299));
    expect(result.current).toBe(''); // todavía tecleando: ninguna búsqueda intermedia

    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe('faro');
  });
});

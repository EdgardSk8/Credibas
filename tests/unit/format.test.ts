import { beforeEach, describe, expect, it } from 'vitest';
import { dateShort, dateTime, setDateFormatPreference } from '../../src/client/lib/format';

describe('formato de fecha del negocio', () => {
  beforeEach(() => setDateFormatPreference('dd/MM/yyyy'));

  it('muestra día/mes/año por defecto', () => {
    expect(dateShort('2026-12-31')).toBe('31/12/2026');
  });

  it('respeta mes/día/año y año-mes-día', () => {
    setDateFormatPreference('MM/dd/yyyy');
    expect(dateShort('2026-12-31')).toBe('12/31/2026');

    setDateFormatPreference('yyyy-MM-dd');
    expect(dateShort('2026-12-31')).toBe('2026-12-31');
  });

  it('aplica el orden elegido a las marcas de tiempo', () => {
    const iso = '2026-12-31T18:30:00.000Z';
    expect(dateTime(iso, 'America/Managua')).toBe('31/12/2026, 12:30 p. m.');

    setDateFormatPreference('MM/dd/yyyy');
    expect(dateTime(iso, 'America/Managua')).toBe('12/31/2026, 12:30 p. m.');
  });

  it('muestra la hora en formato de 12 horas', () => {
    expect(dateTime('2026-12-31T15:05:00.000Z', 'America/Managua')).toBe('31/12/2026, 9:05 a. m.');
    expect(dateTime('2026-12-31T06:00:00.000Z', 'America/Managua')).toBe('31/12/2026, 12:00 a. m.');
    expect(dateTime('2026-12-31T02:15:00.000Z', 'America/Managua')).toBe('30/12/2026, 8:15 p. m.');
  });

  it('vuelve al formato día/mes/año si el valor no es válido', () => {
    setDateFormatPreference('raro');
    expect(dateShort('2026-01-05')).toBe('05/01/2026');
  });
});

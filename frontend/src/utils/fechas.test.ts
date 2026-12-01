import { fmtFechaBarras, fmtFechaCorta, fmtFechaHoraLarga } from './fechas';

describe('fechas compartidas', () => {
    it('fmtFechaBarras: DD/MM/YYYY desde fecha o ISO, sin correr el día; vacío configurable', () => {
        expect(fmtFechaBarras('2026-04-28')).toBe('28/04/2026');
        expect(fmtFechaBarras('2026-04-28T03:00:00.000Z')).toBe('28/04/2026');
        expect(fmtFechaBarras(null)).toBe('');
        expect(fmtFechaBarras(undefined, 'Sin fecha')).toBe('Sin fecha');
    });
    it('fmtFechaCorta: igual que el formato con guiones que usaba Borrar asistencia', () => {
        expect(fmtFechaCorta('2026-08-26')).toBe('2026-08-26'.split('-').reverse().join('-'));
    });
    it('fmtFechaHoraLarga: devuelve el texto original si no es una fecha', () => {
        expect(fmtFechaHoraLarga('no-es-fecha')).toBe('no-es-fecha');
        expect(fmtFechaHoraLarga('2026-04-28T14:30:00')).toMatch(/28-04-2026/);
    });
});

import { readFileSync } from 'fs';
import { join } from 'path';
import { formatFechaIngreso, etiquetaAniversario, MODALES_CATALOGO } from './consultas.modelo';

describe('formatFechaIngreso', () => {
    it('pasa YYYY-MM-DD a DD/MM/YYYY', () => {
        expect(formatFechaIngreso('2026-11-25')).toBe('25/11/2026');
    });
    it('acepta el datetime ISO que a veces manda MySQL', () => {
        expect(formatFechaIngreso('2026-03-02T04:00:00.000Z')).toBe('02/03/2026');
    });
    it('sin fecha o con basura devuelve null', () => {
        expect(formatFechaIngreso(null)).toBeNull();
        expect(formatFechaIngreso(undefined)).toBeNull();
        expect(formatFechaIngreso('')).toBeNull();
        expect(formatFechaIngreso('2026-11')).toBeNull();
    });
});

describe('etiquetaAniversario', () => {
    it('YYYY-MM → MM/AAAA, con el mes a dos dígitos', () => {
        expect(etiquetaAniversario('2026-12')).toBe('12/2026');
        expect(etiquetaAniversario('2026-3')).toBe('03/2026');
    });
    it('vacío o mal formado → cadena vacía', () => {
        expect(etiquetaAniversario('')).toBe('');
        expect(etiquetaAniversario('2026-12-01')).toBe('');
        expect(etiquetaAniversario('diciembre')).toBe('');
    });
});

describe('MODALES_CATALOGO', () => {
    it('conserva títulos, botón y recarga de cada modal de catálogo', () => {
        expect(MODALES_CATALOGO).toEqual([
            { tipo: 'empresa', titulo: 'Nueva Empresa', formId: 'empresa-form', boton: 'Guardar', recargaCatalogos: true },
            { tipo: 'obra', titulo: 'Nueva Obra / Proyecto', formId: 'obra-form', boton: 'Guardar', recargaCatalogos: true },
            { tipo: 'cargo', titulo: 'Nuevo Cargo', formId: 'cargo-form', boton: 'Crear', recargaCatalogos: true },
            { tipo: 'tipodoc', titulo: 'Nuevo Tipo de Documento', formId: 'tipodoc-form', boton: 'Guardar', recargaCatalogos: false },
        ]);
    });

    // El botón de la cabecera envía el formulario por su `id`: si alguien lo renombra en Configuración,
    // «Guardar» deja de hacer algo y ni tsc ni la pantalla avisan.
    const FORMULARIO: Record<string, string> = {
        empresa: 'EmpresaForm', obra: 'ObraForm', cargo: 'CargoForm', tipodoc: 'TipoDocumentoForm',
    };
    it.each(MODALES_CATALOGO.map(m => [m.tipo, m.formId] as const))('el formulario de %s sigue teniendo id="%s"', (tipo, formId) => {
        const fuente = readFileSync(join(__dirname, '..', 'settings', `${FORMULARIO[tipo]}.tsx`), 'utf8');
        expect(fuente).toContain(`<form id="${formId}"`);
    });
});

import fs from 'fs';
import path from 'path';
import { campoDePuntero, camposDe, cambiosEntre, escribir, leer, paraPuente, pendientesDe, problemaDe, type EsquemaJson } from './reglasTextos';

// El contrato y los documentos reales de lols.cl (src/esquemas/sitio.schema.json, src/content/sitio/*.json).
const fix = (f: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '__fixtures__', f), 'utf8'));
const contrato = fix('sitio.schema.json') as { documentos: Record<string, EsquemaJson> };
const empresa = fix('empresa.json');
const inicio = fix('inicio.json');

describe('camposDe — formulario desde el contrato', () => {
    test('empresa: once campos en el orden del contrato, siete de administración', () => {
        const c = camposDe(contrato.documentos.empresa);
        expect(c.map(x => x.puntero)).toEqual(['/razonSocial', '/rut', '/fundacion', '/lema', '/directrices', '/direccion', '/telefono',
            '/soloWhatsapp', '/correo', '/horario', '/mutual']);
        expect(c.filter(x => x.admin).map(x => x.puntero)).toEqual(['/razonSocial', '/rut', '/fundacion', '/direccion', '/telefono', '/soloWhatsapp', '/correo']);
        expect(c.find(x => x.puntero === '/fundacion')).toMatchObject({ tipo: 'entero', min: 1900, max: 2100 });
        expect(c.find(x => x.puntero === '/soloWhatsapp')!.tipo).toBe('booleano');
        expect(c.find(x => x.puntero === '/lema')).toMatchObject({ tipo: 'texto', max: 80, titulo: 'Lema', obligatorio: true });
    });

    test('inicio: tuplas de manifiesto y cifras con su grupo; signos como opción', () => {
        const c = camposDe(contrato.documentos.inicio);
        expect(c).toHaveLength(1 + 6 + 12 + 4);
        expect(c.find(x => x.puntero === '/manifiesto/2/resalte')!.grupo).toBe('Línea 3 del manifiesto');
        expect(c.find(x => x.puntero === '/cifras/0/prefijo')).toMatchObject({ tipo: 'opcion', opciones: ['', '+'] });
        expect(c.find(x => x.puntero === '/titulos/enObra')!.grupo).toBe('Títulos de las secciones');
        expect(c.some(x => x.admin)).toBe(false);
    });
});

describe('punteros y cambios', () => {
    test('leer y escribir sin tocar el original', () => {
        const nuevo = escribir(inicio, '/cifras/1/valor', 80);
        expect(leer(nuevo, '/cifras/1/valor')).toBe(80);
        expect(leer(inicio, '/cifras/1/valor')).toBe(70);
        expect(leer(inicio, '/nada/0')).toBeUndefined();
    });

    test('cambiosEntre: solo lo que cambió, con antes y después', () => {
        const campos = camposDe(contrato.documentos.empresa);
        expect(cambiosEntre(empresa, empresa, campos)).toEqual([]);
        const b = escribir(escribir(empresa, '/lema', 'Construimos con usted'), '/soloWhatsapp', false);
        expect(cambiosEntre(empresa, b, campos)).toEqual([
            { ruta: '/lema', antes: 'Sus proyectos en las mejores manos', despues: 'Construimos con usted' },
            { ruta: '/soloWhatsapp', antes: true, despues: false },
        ]);
    });
});

describe('problemaDe — avisos al escribir', () => {
    const campos = camposDe(contrato.documentos.empresa);
    const c = (p: string) => campos.find(x => x.puntero === p)!;
    test('texto: vacío, espacios, largo y formato', () => {
        expect(problemaDe(c('/lema'), '')).toMatch(/Falta/);
        expect(problemaDe(c('/lema'), ' Hola')).toMatch(/una sola línea/i);
        expect(problemaDe(c('/lema'), 'x'.repeat(81))).toMatch(/Máximo 80/);
        expect(problemaDe(c('/rut'), '77085560-8')).toMatch(/formato/);
        expect(problemaDe(c('/rut'), '77.085.560-8')).toBeNull();
    });
    test('número: entero y rango', () => {
        expect(problemaDe(c('/fundacion'), 1995)).toBeNull();
        expect(problemaDe(c('/fundacion'), 1800)).toMatch(/Mínimo/);
        expect(problemaDe(c('/fundacion'), 19.5)).toMatch(/entero/);
    });
});

describe('bloque 2 — vacío = pendiente', () => {
    test('servicios, pasos y bajadas aceptan vacío (pendiente); los títulos no', () => {
        const paginas = camposDe(contrato.documentos.paginas);
        const c = (p: string) => paginas.find(x => x.puntero === p)!;
        expect(c('/trabaja/bajada').pendienteSiVacio).toBe(true);
        expect(c('/trabaja/titulo').pendienteSiVacio).toBe(false);
        expect(problemaDe(c('/trabaja/bajada'), '')).toBeNull();
        expect(problemaDe(c('/trabaja/titulo'), '')).toMatch(/Falta/);
        expect(camposDe(contrato.documentos.servicios).map(x => x.puntero)).toEqual([
            '/construccion/problema', '/construccion/resumen', '/montaje-industrial/problema', '/montaje-industrial/resumen',
            '/electricidad/problema', '/electricidad/resumen',
        ]);
    });
    test('pendientesDe cuenta los vacíos que el sitio muestra como [PENDIENTE]', () => {
        const comun = fix('comun.json');
        const campos = camposDe(contrato.documentos.comun);
        expect(pendientesDe(campos, comun)).toHaveLength(8);
        expect(pendientesDe(campos, escribir(comun, '/proceso/0/titulo', 'Lo contactamos'))).toHaveLength(7);
    });
});

describe('paraPuente — lo que el sitio necesita para editar en el lugar', () => {
    test('solo campos de texto, con su largo; los de administración bloqueados sin el permiso', () => {
        const campos = camposDe(contrato.documentos.empresa);
        const sin = paraPuente(campos, empresa, { editar: true, administrar: false });
        expect(Object.keys(sin.max)).not.toContain('/fundacion');
        expect(Object.keys(sin.max)).not.toContain('/soloWhatsapp');
        expect(sin.max['/lema']).toBe(80);
        expect(sin.bloqueados).toEqual(['/razonSocial', '/rut', '/direccion', '/telefono', '/correo']);
        expect(paraPuente(campos, empresa, { editar: true, administrar: true }).bloqueados).toEqual([]);
        expect(paraPuente(campos, empresa, { editar: false, administrar: true }).bloqueados).toHaveLength(Object.keys(sin.max).length);
    });
});

describe('bloque 4 — listas (equipamiento)', () => {
    const equipamiento = fix('equipamiento.json');
    const campos = camposDe(contrato.documentos.equipamiento);
    const items = campos.find(c => c.puntero === '/categorias/vehiculos/items')!;

    test('cada lista de ítems es un campo «lista» con su largo y cantidad', () => {
        expect(items).toMatchObject({ tipo: 'lista', max: 80, minItems: 1, maxItems: 15, grupo: 'Vehículos' });
        expect(campos.filter(c => c.tipo === 'lista')).toHaveLength(6);
        expect(campos.find(c => c.puntero === '/categorias/andamios/tipos/2/nombre')!.tipo).toBe('texto');
    });

    test('cambiosEntre manda la lista entera cuando cambia (no por referencia)', () => {
        expect(cambiosEntre(equipamiento, structuredClone(equipamiento), campos)).toEqual([]);
        const b = escribir(equipamiento, '/categorias/vehiculos/items', ['Camionetas']);
        expect(cambiosEntre(equipamiento, b, campos)).toEqual([{ ruta: '/categorias/vehiculos/items', antes: equipamiento.categorias.vehiculos.items, despues: ['Camionetas'] }]);
    });

    test('problemaDe: cantidad y cada ítem', () => {
        expect(problemaDe(items, ['Camionetas'])).toBeNull();
        expect(problemaDe(items, [])).toMatch(/Al menos 1/);
        expect(problemaDe(items, Array(16).fill('x'))).toMatch(/Máximo 15/);
        expect(problemaDe(items, ['Camionetas', ''])).toMatch(/Ítem 2/);
    });

    test('el puente escribe cada ítem por su índice; un puntero de ítem lleva a su lista', () => {
        const p = paraPuente(campos, equipamiento, { editar: true, administrar: false });
        expect(p.max['/categorias/vehiculos/items/0']).toBe(80);
        expect(p.max['/categorias/vehiculos/items']).toBeUndefined();
        expect(campoDePuntero(campos, '/categorias/vehiculos/items/2')).toEqual({ campo: items, indice: 2 });
        expect(campoDePuntero(campos, '/categorias/vehiculos/items')).toEqual({ campo: items, indice: null });
        expect(campoDePuntero(campos, '/categorias/vehiculos/nada/2')).toBeNull();
    });
});

describe('bloque 5 — cargos', () => {
    const campos = camposDe(contrato.documentos.cargos);
    test('revisadas es sí/no; cada opción se edita por su valor; sin pendientes', () => {
        expect(campos.find(c => c.puntero === '/revisadas')!.tipo).toBe('booleano');
        expect(campos.find(c => c.puntero === '/aCargo/opciones/6-15')).toMatchObject({ tipo: 'texto', max: 60 });
        expect(campos.find(c => c.puntero === '/cargos/electricista/preguntas/licencia-sec/opciones/no')!.tipo).toBe('texto');
        expect(campos.some(c => c.puntero === '/cargos/capataz/texto')).toBe(false);
        expect(pendientesDe(campos, fix('cargos.json'))).toEqual([]);
    });
});

describe('bloque 3a — fotos del sitio', () => {
    const campos = camposDe(contrato.documentos.fotos);
    const fotos = fix('fotos.json');
    test('cada lugar es un campo «medio» con su ancho mínimo; no se baja a archivo/alt/ancho/alto', () => {
        expect(campos).toHaveLength(6 + 3 + 6 + 3);
        expect(campos.every(c => c.tipo === 'medio')).toBe(true);
        expect(campos.find(c => c.puntero === '/banners/proyectos')).toMatchObject({ tipo: 'medio', anchoMin: 1600 });
        expect(campos.find(c => c.puntero === '/andamios/movil')).toMatchObject({ tipo: 'medio', anchoMin: 800 });
        expect(campos.some(c => c.puntero.endsWith('/archivo') || c.puntero.endsWith('/alt'))).toBe(false);
    });
    test('las fotos no son cambios del borrador, ni problemas, ni pendientes, ni van al puente como texto', () => {
        const b = JSON.parse(JSON.stringify(fotos));
        b.banners.proyectos = { archivo: 'banners-proyectos.0123abcd', alt: 'x', ancho: 1600, alto: 900 };
        expect(cambiosEntre(fotos, b, campos)).toEqual([]);
        expect(campos.every(c => problemaDe(c, leer(fotos, c.puntero)) === null)).toBe(true);
        expect(pendientesDe(campos, fotos)).toEqual([]);
        const p = paraPuente(campos, fotos, { editar: true, administrar: true });
        expect(p.max).toEqual({});
        expect(campoDePuntero(campos, '/servicios/electricidad')!.campo.tipo).toBe('medio');
    });
});

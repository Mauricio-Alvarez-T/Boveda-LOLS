const path = require('path');
const fs = require('fs');
const { compilar, validar, nodoDe, leer, escribir } = require('../src/utils/esquemaJson');

const FIX = path.join(__dirname, 'fixtures', 'sitio-web');
const contrato = JSON.parse(fs.readFileSync(path.join(FIX, 'sitio.schema.json'), 'utf8'));
const doc = (clave) => JSON.parse(fs.readFileSync(path.join(FIX, 'sitio', `${clave}.json`), 'utf8'));

describe('esquemaJson — contrato real de lols.cl (src/esquemas/sitio.schema.json)', () => {
    test('compila todos los documentos del contrato', () => {
        expect(contrato.version).toBe(1);
        for (const s of Object.values(contrato.documentos)) expect(() => compilar(s)).not.toThrow();
    });

    test.each(Object.keys(contrato.documentos))('el JSON de %s que hoy está en el sitio es válido', (clave) => {
        const s = compilar(contrato.documentos[clave]);
        expect(validar(s, doc(clave))).toEqual({ errores: [], faltantes: [] });
    });
});

describe('esquemaJson — fail-closed', () => {
    test.each([
        [{ type: 'string', format: 'email' }, 'format'],
        [{ type: 'object', properties: { a: { type: 'string', oneOf: [] } } }, 'oneOf'],
        [{ type: 'object', additionalProperties: true }, 'additionalProperties'],
        [{ type: 'string', 'x-permiso': 'dios' }, 'x-permiso'],
        [{ type: 'string', 'x-formato': 'html' }, 'x-formato'],
        [{ type: 'fecha' }, 'tipo'],
        [{ title: 'sin tipo' }, 'type'],
        [{ type: 'string', pattern: '(' }, 'pattern'],
    ])('rechaza %j', (s, palabra) => {
        expect(() => compilar(s)).toThrow(expect.objectContaining({ code: 'SITIO_WEB_ESQUEMA_NO_SOPORTADO', message: expect.stringContaining(palabra) }));
    });
});

describe('esquemaJson — validar', () => {
    const empresa = () => compilar(structuredClone(contrato.documentos.empresa));
    const inicio = () => compilar(structuredClone(contrato.documentos.inicio));

    test('campo desconocido y tipo equivocado', () => {
        const { errores } = validar(empresa(), { ...doc('empresa'), extra: 1, fundacion: '1995' });
        expect(errores.map((e) => e.ruta).sort()).toEqual(['/extra', '/fundacion']);
    });

    test('texto con espacios al borde o salto de línea', () => {
        expect(validar(empresa(), { ...doc('empresa'), lema: ' Hola' }).errores[0].ruta).toBe('/lema');
        expect(validar(empresa(), { ...doc('empresa'), lema: 'Ho\nla' }).errores[0].ruta).toBe('/lema');
    });

    test('largo máximo en puntos de código (emojis y tildes cuentan 1)', () => {
        const s = compilar({ type: 'string', maxLength: 3 });
        expect(validar(s, 'áéí').errores).toEqual([]);
        expect(validar(s, '😀😀😀').errores).toEqual([]);
        expect(validar(s, '😀😀😀😀').errores).toHaveLength(1);
    });

    test('pattern de RUT y teléfono', () => {
        expect(validar(empresa(), { ...doc('empresa'), rut: '77085560-8' }).errores[0].ruta).toBe('/rut');
        expect(validar(empresa(), { ...doc('empresa'), telefono: '939516639' }).errores[0].ruta).toBe('/telefono');
    });

    test('tupla: elemento de más, de menos y enum', () => {
        const d = doc('inicio');
        expect(validar(inicio(), { ...d, cifras: [...d.cifras, d.cifras[0]] }).errores.map((e) => e.ruta)).toEqual(['/cifras', '/cifras/3']);
        expect(validar(inicio(), { ...d, cifras: d.cifras.slice(0, 2) }).errores.map((e) => e.ruta)).toEqual(['/cifras']);
        const mal = structuredClone(d);
        mal.cifras[0].prefijo = '-';
        expect(validar(inicio(), mal).errores.map((e) => e.ruta)).toEqual(['/cifras/0/prefijo']);
    });

    test('entero: 1,5 no es entero; mínimo y máximo', () => {
        const d = structuredClone(doc('inicio'));
        d.cifras[1].valor = 1.5;
        expect(validar(inicio(), d).errores.map((e) => e.ruta)).toEqual(['/cifras/1/valor']);
        d.cifras[1].valor = -1;
        expect(validar(inicio(), d).errores[0].mensaje).toMatch(/mínimo/);
    });

    test('borrador: lo que falta o queda vacío va a faltantes, no a errores', () => {
        const d = { ...doc('empresa'), lema: '' };
        delete d.horario;
        const b = validar(empresa(), d, { modo: 'borrador' });
        expect(b.errores).toEqual([]);
        expect(b.faltantes.sort()).toEqual(['/horario', '/lema']);
        expect(validar(empresa(), d).errores.map((e) => e.ruta).sort()).toEqual(['/horario', '/lema']);
    });
});

describe('esquemaJson — punteros y permisos', () => {
    const inicio = compilar(structuredClone(contrato.documentos.inicio));
    const empresa = compilar(structuredClone(contrato.documentos.empresa));

    test('nodoDe encuentra campos de objetos y tuplas', () => {
        expect(nodoDe(inicio, '/cifras/2/etiqueta').esquema.type).toBe('string');
        expect(nodoDe(inicio, '/manifiesto/0/resalte').esquema.maxLength).toBe(40);
        expect(nodoDe(inicio, '/cifras/3/etiqueta')).toBeNull();
        expect(nodoDe(inicio, '/noexiste')).toBeNull();
        expect(nodoDe(inicio, 'cifras')).toBeNull();
        expect(nodoDe(inicio, '/__proto__')).toBeNull();
    });

    test('permiso «administrar» de los datos legales y de contacto', () => {
        expect(nodoDe(empresa, '/rut').permiso).toBe('administrar');
        expect(nodoDe(empresa, '/telefono').permiso).toBe('administrar');
        expect(nodoDe(empresa, '/lema').permiso).toBeNull();
        expect(nodoDe(empresa, '/horario').permiso).toBeNull();
    });

    test('leer y escribir sin tocar el original', () => {
        const d = doc('inicio');
        const nuevo = escribir(d, '/cifras/1/valor', 80);
        expect(leer(nuevo, '/cifras/1/valor')).toBe(80);
        expect(leer(d, '/cifras/1/valor')).toBe(70);
        expect(leer(d, '/titulos/enObra')).toBe('En obra ahora');
        expect(leer(d, '/titulos/nada')).toBeUndefined();
    });
});

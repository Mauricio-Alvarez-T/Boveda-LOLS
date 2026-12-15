/**
 * Nombres y apellidos de trabajadores SIEMPRE en mayúscula (2026-12-15).
 * Los caminos que guardan (CRUD de trabajadores y solicitud de ingreso) se prueban en
 * crud_entities.test.js y solicitudes_ingreso.test.js; acá, la regla en sí.
 */
const { nombreEnMayusculas, CAMPOS_NOMBRE } = require('../src/utils/nombrePersona');
const createCrudService = require('../src/services/crud.service');

jest.mock('../src/config/db', () => ({ query: jest.fn() }));
const db = require('../src/config/db');

describe('nombreEnMayusculas', () => {
    test('tildes y ñ pasan a mayúscula', () => {
        expect(nombreEnMayusculas('josé ñuñez')).toBe('JOSÉ ÑUÑEZ');
        expect(nombreEnMayusculas('María Inés')).toBe('MARÍA INÉS');
    });

    test('quita espacios al inicio, al final y repetidos', () => {
        expect(nombreEnMayusculas('  juan \t  andrés ')).toBe('JUAN ANDRÉS');
    });

    test('lo que no es texto se devuelve tal cual', () => {
        expect(nombreEnMayusculas(null)).toBeNull();
        expect(nombreEnMayusculas(undefined)).toBeUndefined();
        expect(nombreEnMayusculas(5)).toBe(5);
    });

    test('los tres campos de nombre de la ficha', () => {
        expect(CAMPOS_NOMBRE).toEqual(['nombres', 'apellido_paterno', 'apellido_materno']);
    });
});

describe('crud.service uppercaseFields', () => {
    beforeEach(() => db.query.mockReset());

    test('solo toca los campos listados y no muta el body original', async () => {
        db.query.mockResolvedValueOnce([{ insertId: 1, affectedRows: 1 }]);
        const svc = createCrudService('trabajadores', {
            allowedFields: ['nombres', 'apellido_paterno', 'email'],
            uppercaseFields: ['nombres', 'apellido_paterno'],
        });
        const body = { nombres: 'ana', apellido_paterno: 'pérez', email: 'ana@correo.cl' };
        const res = await svc.create(body);

        const vals = db.query.mock.calls[0][1];
        expect(vals).toEqual(['ANA', 'PÉREZ', 'ana@correo.cl']);   // el correo NO se toca
        expect(res).toMatchObject({ nombres: 'ANA', apellido_paterno: 'PÉREZ' });
        expect(body.nombres).toBe('ana');
    });

    test('sin uppercaseFields (otras tablas) nada cambia', async () => {
        db.query.mockResolvedValueOnce([{ insertId: 2, affectedRows: 1 }]);
        const svc = createCrudService('obras', { allowedFields: ['nombre'] });
        await svc.create({ nombre: 'Obra Gorbea' });
        expect(db.query.mock.calls[0][1]).toEqual(['Obra Gorbea']);
    });
});

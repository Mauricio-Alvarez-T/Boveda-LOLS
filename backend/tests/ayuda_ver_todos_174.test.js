/**
 * Migración 174 (Marcos 2026-12-21): permiso nuevo `ayuda.ver_todos` para el rol «RR.HH.» (Paula, Matías y Daphne
 * ven todos los tutoriales de Ayuda para responder dudas). Aquí se cuida el texto del .sql y que el catálogo del
 * código diga lo mismo que la migración.
 */
const fs = require('fs');
const path = require('path');
const MAESTRO = require('../src/config/permisos.config');

const SQL = fs.readFileSync(path.resolve(__dirname, '../db/migrations/174_ayuda_ver_todos_rrhh.sql'), 'utf8');
const sentencias = SQL.split(/\r?\n/).filter(l => !l.trim().startsWith('--')).join('\n');
const lista = sentencias.split(';').map(s => s.trim()).filter(Boolean);

describe('migración 174_ayuda_ver_todos_rrhh.sql', () => {
    test('tres sentencias: catálogo, re-login ANTES de darlo, luego el rol', () => {
        expect(lista).toHaveLength(3);
        expect(lista[0]).toMatch(/^INSERT IGNORE INTO permisos_catalogo/);
        expect(lista[1]).toMatch(/^UPDATE roles r\s+SET r\.version = r\.version \+ 1/);
        expect(lista[2]).toMatch(/^INSERT IGNORE INTO permisos_rol_v2/);
    });

    test('el re-login es solo de RR.HH. y solo si aún no lo tenía (repetirla no saca a nadie)', () => {
        expect(lista[1]).toMatch(/r\.nombre = 'RR\.HH'/);
        expect(lista[1]).toMatch(/r\.id <> 1/);
        expect(lista[1]).toMatch(/NOT EXISTS[\s\S]*permiso_clave = 'ayuda\.ver_todos'/);
    });

    test('se da solo al rol 1 y a RR.HH., nunca como permiso propio', () => {
        expect(lista[2]).toMatch(/WHERE r\.id = 1 OR r\.nombre = 'RR\.HH'$/);
        expect(sentencias).not.toMatch(/permisos_usuario_override/);
        expect(sentencias).not.toMatch(/\b(DELETE|CREATE|ALTER|DROP|TRUNCATE)\b/i);
    });

    test('el catálogo del código dice lo mismo que la migración', () => {
        const fila = MAESTRO.find(p => p[0] === 'ayuda.ver_todos');
        expect(fila).toBeDefined();
        const [clave, modulo, nombre, descripcion, orden] = fila;
        expect(lista[0]).toContain(`('${clave}', '${modulo}', '${nombre}',`);
        expect(lista[0]).toContain(`'${descripcion}', ${orden})`);
    });
});

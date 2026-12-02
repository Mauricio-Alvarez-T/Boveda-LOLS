/**
 * Migración 166 (Sitio web, Etapa B: documentos). Se cuida el texto del .sql: idempotente, solo agrega (dos
 * tablas nuevas y dos columnas con ADD COLUMN IF NOT EXISTS), sin borrar ni cambiar datos, y el permiso nuevo
 * con los MISMOS textos que permisos.config.js y solo para el rol 1.
 */
const fs = require('fs');
const path = require('path');
const MAESTRO = require('../src/config/permisos.config');

const SQL = fs.readFileSync(path.resolve(__dirname, '../db/migrations/166_sitio_web_documentos.sql'), 'utf8');
const sentencias = SQL.split(/\r?\n/).filter((l) => !l.trim().startsWith('--')).join('\n');
const lista = sentencias.split(';').map((s) => s.trim()).filter(Boolean);

describe('migración 166_sitio_web_documentos.sql', () => {
    test('dos CREATE TABLE IF NOT EXISTS, dos ALTER … ADD COLUMN IF NOT EXISTS y dos INSERT IGNORE', () => {
        expect(lista.map((s) => s.split(/\s+/).slice(0, 3).join(' '))).toEqual([
            'CREATE TABLE IF', 'CREATE TABLE IF', 'ALTER TABLE sitio_publicaciones', 'ALTER TABLE sitio_web_historial',
            'INSERT IGNORE INTO', 'INSERT IGNORE INTO',
        ]);
        expect(lista[0]).toMatch(/^CREATE TABLE IF NOT EXISTS sitio_documentos /);
        expect(lista[1]).toMatch(/^CREATE TABLE IF NOT EXISTS sitio_web_esquema /);
        for (const s of lista.slice(2, 4)) expect(s).toMatch(/^ALTER TABLE \w+\s+ADD COLUMN IF NOT EXISTS \w+ [^,]+$/);
    });

    test('nada que borre o cambie datos', () => {
        expect(sentencias).not.toMatch(/\b(DROP|TRUNCATE|GRANT|REVOKE|MODIFY|CHANGE)\b|\bDELETE\b|\bUPDATE\s+\w+\s+SET\b/i);
    });

    test('la versión de la edición lleva milisegundos (409 si otra persona guardó antes)', () => {
        expect(lista[0]).toMatch(/updated_at DATETIME\(3\) NOT NULL DEFAULT CURRENT_TIMESTAMP\(3\) ON UPDATE CURRENT_TIMESTAMP\(3\)/);
    });

    test('permiso sitio_web.administrar idéntico a permisos.config.js y solo para el rol 1', () => {
        const filas = [...lista[4].matchAll(/\('([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*(\d+)\)/g)].map((m) => [m[1], m[2], m[3], m[4], Number(m[5])]);
        expect(filas).toEqual(MAESTRO.filter((p) => p[0] === 'sitio_web.administrar'));
        expect(filas).toHaveLength(1);
        expect([...lista[5].matchAll(/\((\d+),\s*'([^']+)'\)/g)].map((m) => [Number(m[1]), m[2]])).toEqual([[1, 'sitio_web.administrar']]);
    });
});

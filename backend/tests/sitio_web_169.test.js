/**
 * Migración 169 (Sitio web, bloque 3a: fotos del sitio). Idempotente, solo agrega una tabla, sin permisos nuevos y con
 * las mismas dos llaves que sitio_obra_fotos (confirmación + aprobación atada al hash, rechazo que queda).
 */
const fs = require('fs');
const path = require('path');

const SQL = fs.readFileSync(path.resolve(__dirname, '../db/migrations/169_sitio_web_medios.sql'), 'utf8');
const sentencias = SQL.split(/\r?\n/).filter((l) => !l.trim().startsWith('--')).join('\n');
const lista = sentencias.split(';').map((s) => s.trim()).filter(Boolean);

describe('migración 169_sitio_web_medios.sql', () => {
    test('una sola sentencia: CREATE TABLE IF NOT EXISTS sitio_medios', () => {
        expect(lista).toHaveLength(1);
        expect(lista[0]).toMatch(/^CREATE TABLE IF NOT EXISTS sitio_medios \(/);
    });

    test('nada que borre o cambie datos, ni permisos', () => {
        expect(sentencias).not.toMatch(/\b(DROP|TRUNCATE|GRANT|REVOKE|MODIFY|CHANGE|INSERT)\b|\bDELETE\b|\bUPDATE\s+\w+\s+SET\b/i);
    });

    test('las columnas que usa sitioWebMedios (dos llaves atadas a los bytes y rechazo)', () => {
        for (const c of ['documento VARCHAR(40) NOT NULL', 'campo VARCHAR(120) NOT NULL', 'ruta VARCHAR(255) NOT NULL', 'hash CHAR(64) NOT NULL',
            'sin_personas_confirmado BOOLEAN NOT NULL DEFAULT 0', 'confirmado_at DATETIME NULL', 'aprobada_hash CHAR(64) NULL', 'rechazada_at DATETIME NULL']) {
            expect(lista[0]).toContain(c);
        }
        expect(lista[0]).toMatch(/INDEX idx_sitio_medios_hash \(hash\)/);
    });
});

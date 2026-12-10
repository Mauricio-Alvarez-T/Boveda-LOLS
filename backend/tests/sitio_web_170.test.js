/**
 * Migración 170 (Sitio web, bloque 6: videos del sitio). Idempotente: solo agrega dos columnas a sitio_medios, con un
 * DEFAULT que deja las fotos que ya existen como 'foto'. Sin permisos nuevos.
 */
const fs = require('fs');
const path = require('path');

const SQL = fs.readFileSync(path.resolve(__dirname, '../db/migrations/170_sitio_web_videos.sql'), 'utf8');
const sentencias = SQL.split(/\r?\n/).filter((l) => !l.trim().startsWith('--')).join('\n');
const lista = sentencias.split(';').map((s) => s.trim()).filter(Boolean);

describe('migración 170_sitio_web_videos.sql', () => {
    test('una sola sentencia: ALTER TABLE sitio_medios con ADD COLUMN IF NOT EXISTS', () => {
        expect(lista).toHaveLength(1);
        expect(lista[0]).toMatch(/^ALTER TABLE sitio_medios\s/);
        expect(lista[0].match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(2);
    });

    test('las fotos de antes quedan como foto; nada que borre o cambie datos, ni permisos', () => {
        expect(lista[0]).toMatch(/tipo VARCHAR\(10\) NOT NULL DEFAULT 'foto'/);
        expect(lista[0]).toMatch(/duracion_ms INT NULL/);
        expect(sentencias).not.toMatch(/\b(DROP|TRUNCATE|GRANT|REVOKE|MODIFY|CHANGE|INSERT)\b|\bDELETE\b|\bUPDATE\s+\w+\s+SET\b/i);
    });
});

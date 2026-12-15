/**
 * Migración 172 (Marcos 2026-12-15): «Eliminar documentos laborales» como permiso PROPIO de Paula y Daphne (RR.HH.),
 * no del rol (Matías no lo recibe). Aquí se cuida el texto del .sql; la corrida se probó sobre la copia local de la
 * BD dentro de START TRANSACTION … ROLLBACK (Daphne lo recibe y se le cierra la sesión solo a ella; Paula, que ya lo
 * tenía, no pierde la sesión; repetirla no saca a nadie).
 */
const fs = require('fs');
const path = require('path');

const SQL = fs.readFileSync(path.resolve(__dirname, '../db/migrations/172_permiso_eliminar_documentos_paula_daphne.sql'), 'utf8');
const sentencias = SQL.split(/\r?\n/).filter(l => !l.trim().startsWith('--')).join('\n');

describe('migración 172_permiso_eliminar_documentos_paula_daphne.sql', () => {
    test('solo Paula y Daphne, por correo, como permiso propio «grant»', () => {
        const insert = sentencias.slice(sentencias.indexOf('INSERT INTO permisos_usuario_override'));
        expect(insert).toContain("'documentos.laborales.eliminar', 'grant'");
        expect(insert).toContain("u.email IN ('paulamartinez@lols.cl', 'daphnelazcano@lols.cl')");
        expect(insert).toMatch(/ON DUPLICATE KEY UPDATE tipo = 'grant'/);
    });

    test('nada al rol ni a Matías', () => {
        expect(sentencias).not.toMatch(/permisos_rol_v2/);
        expect(sentencias).not.toMatch(/matias/i);
    });

    test('el cierre de sesión va ANTES de conceder y solo a quien no lo tenía', () => {
        expect(sentencias.indexOf('EXECUTE stmt')).toBeLessThan(sentencias.indexOf('INSERT INTO permisos_usuario_override'));
        expect(sentencias).toMatch(/UPDATE usuarios u SET u\.permisos_cambiados_en = UTC_TIMESTAMP\(\) WHERE .*NOT EXISTS/);
        expect(sentencias).toMatch(/IF\(@faltan = 0, 'DO 0'/);
    });
});

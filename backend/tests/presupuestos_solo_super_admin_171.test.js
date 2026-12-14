/**
 * Migración 171 (Marcos 2026-12-14): Presupuestos queda oculto para todos menos el Super Administrador.
 * Solo quita `costos.gestionar` (del rol y del permiso propio «grant»); no borra catálogo, tablas ni código.
 * Aquí se cuida el texto del .sql.
 */
const fs = require('fs');
const path = require('path');

const SQL = fs.readFileSync(path.resolve(__dirname, '../db/migrations/171_presupuestos_solo_super_admin.sql'), 'utf8');
const sentencias = SQL.split(/\r?\n/).filter(l => !l.trim().startsWith('--')).join('\n');
const lista = sentencias.split(';').map(s => s.trim()).filter(Boolean);

describe('migración 171_presupuestos_solo_super_admin.sql', () => {
    test('tres sentencias: re-login ANTES de borrar, luego rol y permiso propio', () => {
        expect(lista).toHaveLength(3);
        expect(lista[0]).toMatch(/^UPDATE roles\s+SET version = version \+ 1/);
        expect(lista[1]).toMatch(/^DELETE FROM permisos_rol_v2/);
        expect(lista[2]).toMatch(/^DELETE o\s+FROM permisos_usuario_override o/);
    });

    test('solo toca costos.gestionar y nunca al rol 1', () => {
        for (const s of lista) expect(s).toContain("permiso_clave = 'costos.gestionar'");
        expect(lista[0]).toMatch(/WHERE id <> 1/);
        expect(lista[1]).toMatch(/rol_id <> 1/);
        expect(lista[2]).toMatch(/u\.rol_id <> 1/);
    });

    test('del permiso propio solo los «grant»', () => {
        expect(lista[2]).toMatch(/o\.tipo = 'grant'/);
    });

    test('no borra el catálogo ni tablas (solo se oculta)', () => {
        expect(sentencias).not.toMatch(/permisos_catalogo/);
        expect(sentencias).not.toMatch(/\b(CREATE|ALTER|DROP|TRUNCATE)\b/i);
    });
});

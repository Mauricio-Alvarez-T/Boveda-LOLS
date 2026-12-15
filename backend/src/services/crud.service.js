const db = require('../config/db');
const ExcelJS = require('exceljs');
const logger = require('../utils/logger-structured');

/**
 * Genera un servicio CRUD genérico para cualquier tabla.
 * @param {string} tableName - Nombre de la tabla en la BD
 * @param {object} options - Opciones de configuración
 * @param {string[]} options.searchFields - Campos para búsqueda (?q=)
 * @param {string} options.joins - JOINs adicionales para el listado
 * @param {string} options.selectFields - Campos a seleccionar (default: tableName.*)
 */
const createCrudService = (tableName, options = {}) => {
    const { 
        searchFields = [], 
        joins = '', 
        selectFields = `${tableName}.*`, 
        activeColumn = 'activo',
        allowedFilters = [],
        allowedFields = [], // Whitelist for create/update
        beforeCreate = null, // async (safeData, db) => void — mutate safeData before INSERT
        beforeUpdate = null, // async (id, safeData, db) => void — mutate safeData antes del UPDATE (corre DESPUÉS del filtro de whitelist, puede agregar campos)
        testFlagColumn = null, // Columna de aislamiento (ej. 'es_prueba'); si está, getAll excluye por defecto las filas marcadas salvo ?incluir_prueba=true
        // Segundo flag genérico de ocultamiento (ej. 'finalizada'). Igual que
        // testFlagColumn pero con su propio query param de override y sin la
        // semántica de "prueba". getAll/exportToExcel excluyen `=1` por defecto
        // salvo que se pase ?<hiddenFlagParam>=true o el filtro explícito.
        hiddenFlagColumn = null,
        hiddenFlagParam = null,
        // Campos de texto que se guardan SIEMPRE en mayúscula (ej. nombres y apellidos de trabajadores).
        // Corre antes de la whitelist y de los hooks, así el INSERT/UPDATE y la respuesta llevan lo mismo.
        uppercaseFields = []
    } = options;

    const aplicarMayusculas = (data) => {
        if (!uppercaseFields.length || !data || typeof data !== 'object') return data;
        const { nombreEnMayusculas } = require('../utils/nombrePersona');
        const copia = { ...data };
        uppercaseFields.forEach(f => {
            if (typeof copia[f] === 'string') copia[f] = nombreEnMayusculas(copia[f]);
        });
        return copia;
    };

    return {
        // ... (getAll, getById, create, update, softDelete methods remain the same)
        async getAll(query = {}) {
            const { page = 1, limit = 50, q, activo } = query;
            const offset = (page - 1) * limit;
            let where = [];
            let params = [];

            if (activo !== undefined && activo !== 'all') {
                where.push(`${tableName}.${activeColumn} = ?`);
                params.push(activo === 'true' || activo === true || activo === '1' || activo === 1 ? 1 : 0);
            } else if (activo === undefined && options.useSoftDelete) {
                // Si no se especifica 'activo', filtrar por activos por defecto para seguridad
                where.push(`${tableName}.${activeColumn} = 1`);
            }

            if (allowedFilters.length > 0) {
                allowedFilters.forEach(field => {
                    if (query[field] !== undefined) {
                        where.push(`${tableName}.${field} = ?`);
                        params.push(query[field]);
                    }
                });
            }

            // Aislamiento de datos de prueba: por defecto se EXCLUYEN las filas
            // marcadas (es_prueba=1). Las superficies de administración piden
            // ?incluir_prueba=true para verlas. Si se pasa ?es_prueba explícito
            // (vía allowedFilters), ese filtro manda y no lo pisamos.
            if (testFlagColumn && query[testFlagColumn] === undefined) {
                const incluir = query.incluir_prueba === 'true' || query.incluir_prueba === true;
                if (!incluir) where.push(`${tableName}.${testFlagColumn} = 0`);
            }

            // Segundo flag de ocultamiento (ej. 'finalizada'): mismo mecanismo,
            // override vía ?<hiddenFlagParam>=true o filtro explícito ?<col>=...
            if (hiddenFlagColumn && query[hiddenFlagColumn] === undefined) {
                const incluir = hiddenFlagParam && (query[hiddenFlagParam] === 'true' || query[hiddenFlagParam] === true);
                if (!incluir) where.push(`${tableName}.${hiddenFlagColumn} = 0`);
            }

            if (q && searchFields.length > 0) {
                const words = q.trim().split(/\s+/).filter(w => w.length > 0);
                if (words.length > 0) {
                    // Performance (mig 053): la tabla `trabajadores` tiene una columna
                    // GENERATED `rut_normalized` (rut sin puntos ni guiones) + índice
                    // `idx_trab_rut_norm`. Usar la columna en vez de REPLACE(...) en el
                    // WHERE permite que el motor use el índice (antes era full table scan).
                    // Para tablas con menor volumen (empresas, etc.) seguimos con REPLACE.
                    const useRutNorm = tableName === 'trabajadores';
                    const rutClause = (f) => useRutNorm
                        ? `${tableName}.rut_normalized LIKE ?`
                        : `REPLACE(REPLACE(${tableName}.${f}, '.', ''), '-', '') LIKE ?`;

                    const blockConditions = [];
                    words.forEach(word => {
                        const searchConditions = searchFields.map(f => {
                            if (f === 'rut') return rutClause(f);
                            return `${tableName}.${f} LIKE ?`;
                        }).join(' OR ');
                        blockConditions.push(`(${searchConditions})`);

                        searchFields.forEach(f => {
                            if (f === 'rut') params.push(`%${word.replace(/[.-]/g, '')}%`);
                            else params.push(`%${word}%`);
                        });
                    });

                    let finalCondition = `(${blockConditions.join(' AND ')})`;

                    // Si hay múltiples palabras (ej. "17 611 988-8") intentamos buscar el string completo sin separadores
                    if (searchFields.includes('rut') && words.length > 1) {
                        const collapsedQuery = q.replace(/[\s.-]/g, '');
                        if (collapsedQuery.length > 0) {
                            finalCondition = `(${finalCondition} OR ${rutClause('rut')})`;
                            params.push(`%${collapsedQuery}%`);
                        }
                    }

                    where.push(finalCondition);
                }
            }

            const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
            const orderByClause = options.orderBy ? `ORDER BY ${options.orderBy}` : `ORDER BY ${tableName}.id DESC`;

            const [rows] = await db.query(
                `SELECT ${selectFields} FROM ${tableName} ${joins} ${whereClause} ${orderByClause} LIMIT ? OFFSET ?`,
                [...params, Number(limit), Number(offset)]
            );

            const [countResult] = await db.query(
                `SELECT COUNT(*) as total FROM ${tableName} ${whereClause}`,
                params
            );

            return {
                data: rows,
                pagination: {
                    page: Number(page),
                    limit: Number(limit),
                    total: countResult[0].total,
                    pages: Math.ceil(countResult[0].total / limit)
                }
            };
        },

        async getById(id) {
            const [rows] = await db.query(
                `SELECT ${selectFields} FROM ${tableName} ${joins} WHERE ${tableName}.id = ?`,
                [id]
            );
            if (rows.length === 0) {
                throw Object.assign(new Error('Registro no encontrado'), { statusCode: 404 });
            }
            return rows[0];
        },

        async create(data) {
            data = aplicarMayusculas(data);
            // ── SEGURIDAD: Whitelist de campos ──
            const safeData = {};
            if (allowedFields.length > 0) {
                allowedFields.forEach(f => {
                    if (data[f] !== undefined) safeData[f] = data[f];
                });
            } else {
                // Si no hay whitelist, por ahora permitimos todo pero logueamos peligro
                // TODO: Hacer esto estricto una vez configurado en index.js
                Object.assign(safeData, data);
                logger.warn(`ALERTA DE SEGURIDAD: Tabla [${tableName}] no tiene whitelist de campos definida.`);
            }

            if (safeData.rut) {
                const { formatRut } = require('../utils/rut');
                safeData.rut = formatRut(safeData.rut);
            }

            if (typeof beforeCreate === 'function') {
                await beforeCreate(safeData, db);
            }

            const fields = Object.keys(safeData);
            if (fields.length === 0) throw Object.assign(new Error('No hay campos válidos para crear'), { statusCode: 400 });

            const placeholders = fields.map(() => '?').join(', ');
            const values = Object.values(safeData);

            try {
                const [result] = await db.query(
                    `INSERT INTO ${tableName} (${fields.join(', ')}) VALUES (${placeholders})`,
                    values
                );
                return { id: result.insertId, ...data };
            } catch (err) {
                // If it's a duplicate entry error (ER_DUP_ENTRY): "reciclar" la fila
                // INACTIVA homónima (catálogos con UNIQUE(nombre)/UNIQUE(razon_social)).
                //
                // BLINDAJE (ficha de ingreso, 2026-09): SOLO si hay campo de búsqueda.
                // Sin `nombre`/`razon_social` (caso `trabajadores`, cuya UNIQUE es el
                // RUT) el reciclaje degeneraba en `DELETE FROM trabajadores WHERE
                // activo = 0` — borraba EN DURO a TODOS los finiquitados para
                // reintentar el INSERT. Ahora el ER_DUP_ENTRY sigue al errorHandler
                // → 409 limpio ("El registro ya existe").
                const searchField = data.nombre ? 'nombre' : (data.razon_social ? 'razon_social' : null);
                if (searchField && (err.errno === 1062 || err.code === 'ER_DUP_ENTRY')) {
                    // Determine which inactive column exists in this table
                    const [cols] = await db.query(`SHOW COLUMNS FROM ${tableName} WHERE Field IN ('activo', 'activa')`);
                    const inactiveCol = cols.length > 0 ? cols[0].Field : null;

                    if (inactiveCol) {
                        const queryParams = [data[searchField]];
                        const [inactive] = await db.query(
                            `SELECT id FROM ${tableName} WHERE ${inactiveCol} = 0 AND ${searchField} = ? LIMIT 1`,
                            queryParams
                        );

                        if (inactive.length > 0) {
                            await db.query(`DELETE FROM ${tableName} WHERE ${inactiveCol} = 0 AND ${searchField} = ?`, queryParams);

                            const [retryResult] = await db.query(
                                `INSERT INTO ${tableName} (${fields.join(', ')}) VALUES (${placeholders})`,
                                values
                            );
                            return { id: retryResult.insertId, ...data };
                        }
                    }
                }
                throw err;
            }
        },

        async update(id, data) {
            data = aplicarMayusculas(data);
            // ── SEGURIDAD: Whitelist de campos ──
            const safeData = {};
            if (allowedFields.length > 0) {
                allowedFields.forEach(f => {
                    if (data[f] !== undefined) safeData[f] = data[f];
                });
            } else {
                Object.assign(safeData, data);
                logger.warn(`ALERTA DE SEGURIDAD: Tabla [${tableName}] no tiene whitelist de campos definida (update).`);
            }

            if (safeData.rut) {
                const { formatRut } = require('../utils/rut');
                safeData.rut = formatRut(safeData.rut);
            }

            // Hook opcional: corre DESPUÉS del filtro de whitelist y puede agregar/ajustar
            // campos de safeData (ej. recalcular nro_item al mover un ítem de categoría).
            if (typeof beforeUpdate === 'function') {
                await beforeUpdate(id, safeData, db);
            }

            const fields = Object.keys(safeData).map(f => `${f} = ?`).join(', ');
            const values = [...Object.values(safeData), id];

            if (Object.keys(safeData).length === 0) throw Object.assign(new Error('No hay campos válidos para actualizar'), { statusCode: 400 });

            const [result] = await db.query(
                `UPDATE ${tableName} SET ${fields} WHERE id = ?`,
                values
            );

            if (result.affectedRows === 0) {
                throw Object.assign(new Error('Registro no encontrado'), { statusCode: 404 });
            }
            return { id, ...safeData };
        },

        async softDelete(id) {
            const [result] = await db.query(
                `UPDATE ${tableName} SET ${activeColumn} = FALSE WHERE id = ?`,
                [id]
            );
            if (result.affectedRows === 0) {
                throw Object.assign(new Error('Registro no encontrado'), { statusCode: 404 });
            }
            return { id, [activeColumn]: false };
        },

        async hardDelete(id) {
            try {
                const [result] = await db.query(
                    `DELETE FROM ${tableName} WHERE id = ?`,
                    [id]
                );
                if (result.affectedRows === 0) {
                    throw Object.assign(new Error('Registro no encontrado'), { statusCode: 404 });
                }
                return { id, deleted: true };
            } catch (err) {
                if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.errno === 1451) {
                    throw Object.assign(new Error(`No se puede eliminar de ${tableName} debido a que está referenciado por otros registros en el sistema.`), { statusCode: 400 });
                }
                throw err;
            }
        },

        async exportToExcel(query = {}, entityName = 'Reporte') {
            // Get all data without pagination
            const { q, activo } = query;
            let where = [];
            let params = [];

            if (activo !== undefined && activo !== 'all') {
                where.push(`${tableName}.${activeColumn} = ?`);
                params.push(activo === 'true' || activo === true || activo === '1' || activo === 1 ? 1 : 0);
            }

            if (allowedFilters.length > 0) {
                allowedFilters.forEach(field => {
                    if (query[field] !== undefined) {
                        where.push(`${tableName}.${field} = ?`);
                        params.push(query[field]);
                    }
                });
            }

            // Aislamiento de datos de prueba (mismo criterio que getAll).
            if (testFlagColumn && query[testFlagColumn] === undefined) {
                const incluir = query.incluir_prueba === 'true' || query.incluir_prueba === true;
                if (!incluir) where.push(`${tableName}.${testFlagColumn} = 0`);
            }

            // Segundo flag de ocultamiento (ej. 'finalizada'): mismo mecanismo,
            // override vía ?<hiddenFlagParam>=true o filtro explícito ?<col>=...
            if (hiddenFlagColumn && query[hiddenFlagColumn] === undefined) {
                const incluir = hiddenFlagParam && (query[hiddenFlagParam] === 'true' || query[hiddenFlagParam] === true);
                if (!incluir) where.push(`${tableName}.${hiddenFlagColumn} = 0`);
            }

            if (q && searchFields.length > 0) {
                const words = q.trim().split(/\s+/).filter(w => w.length > 0);
                if (words.length > 0) {
                    const blockConditions = [];
                    words.forEach(word => {
                        const searchConditions = searchFields.map(f => `${tableName}.${f} LIKE ?`).join(' OR ');
                        blockConditions.push(`(${searchConditions})`);
                        searchFields.forEach(() => params.push(`%${word}%`));
                    });
                    where.push(`(${blockConditions.join(' AND ')})`);
                }
            }

            const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
            const [rows] = await db.query(
                `SELECT ${selectFields} FROM ${tableName} ${joins} ${whereClause} ORDER BY ${tableName}.id DESC`,
                params
            );

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet(entityName, {
                views: [{ state: 'frozen', ySplit: 6, xSplit: 0 }],
                pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 }
            });

            // 1. EXECUTIVE HEADER (Unified Style)
            worksheet.mergeCells('A1:H2');
            const titleCell = worksheet.getCell('A1');
            titleCell.value = `REPORTE EJECUTIVO DE ${entityName.toUpperCase()}`;
            titleCell.font = { name: 'Segoe UI', size: 18, bold: true, color: { argb: 'FF1E293B' } };
            titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

            worksheet.mergeCells('A3:H3');
            const subTitle = worksheet.getCell('A3');
            subTitle.value = 'Detalle administrativo y configuración de sistema';
            subTitle.font = { name: 'Segoe UI', size: 11, italic: true, color: { argb: 'FF64748B' } };
            subTitle.alignment = { horizontal: 'center' };

            // Metadata Row
            worksheet.getCell('A5').value = 'FECHA REPORTE:';
            worksheet.getCell('B5').value = new Date().toLocaleDateString('es-CL');
            worksheet.getCell('D5').value = 'TOTAL REGISTROS:';
            worksheet.getCell('E5').value = rows.length;
            [worksheet.getCell('A5'), worksheet.getCell('D5')].forEach(c => {
                c.font = { bold: true, size: 9, color: { argb: 'FF475569' } };
            });

            // 2. TABLE HEADERS
            if (rows.length > 0) {
                const headerRow = 6;
                // Filter out technical fields and URLs
                const keys = Object.keys(rows[0]).filter(k => {
                    // periodos_cerrados: texto técnico de los períodos laborales (trabajadores, mig 152).
                    const isTechnical = ['id', 'activo', 'periodos_cerrados'].includes(k) || k.endsWith('_id');
                    const isUrl = k.endsWith('_url');
                    return !isTechnical && !isUrl;
                });

                // Label mapping dictionary
                const labelMap = {
                    'nombres': 'NOMBRES',
                    'apellido_paterno': 'APELLIDO PATERNO',
                    'apellido_materno': 'APELLIDO MATERNO',
                    'empresa_nombre': 'EMPRESA',
                    'obra_nombre': 'OBRA',
                    'cargo_nombre': 'CARGO',
                    'razon_social': 'RAZÓN SOCIAL',
                    'rut': 'RUT',
                    'direccion': 'DIRECCIÓN',
                    'nombre': 'NOMBRE',
                    'codigo': 'CÓDIGO',
                    'color': 'COLOR',
                    'descripcion': 'DESCRIPCIÓN',
                    'fecha_creacion': 'F. CREACIÓN',
                    'fecha_ingreso': 'F. INGRESO',
                    'obligatorio': 'OBLIGATORIO',
                    'categoria_reporte': 'CATEGORÍA',
                    'email': 'CORREO ELECTRÓNICO',
                    'telefono': 'TELÉFONO'
                };

                keys.forEach((key, i) => {
                    const cell = worksheet.getCell(headerRow, i + 1);
                    // Use mapping or clean up technical name
                    const rawLabel = labelMap[key] || key.replace(/_/g, ' ').toUpperCase();
                    cell.value = rawLabel;

                    cell.font = { name: 'Segoe UI', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
                    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
                    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
                    cell.border = { bottom: { style: 'medium', color: { argb: 'FF000000' } } };

                    // Default width
                    worksheet.getColumn(i + 1).width = 25;
                });
                worksheet.getRow(headerRow).height = 25;

                // 3. DATA ROWS
                rows.forEach((r, index) => {
                    const rowData = keys.map(k => {
                        const val = r[k];
                        if (val instanceof Date) return val.toLocaleDateString('es-CL');
                        if (typeof val === 'boolean') return val ? 'SÍ' : 'NO';
                        return val || '-';
                    });

                    const row = worksheet.addRow(rowData);
                    row.height = 28; // Standard row height for clarity

                    if (index % 2 === 1) {
                        row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
                    }

                    row.eachCell({ includeEmpty: true }, (cell) => {
                        cell.font = { name: 'Segoe UI', size: 10 };
                        cell.alignment = { vertical: 'middle', wrapText: true };
                        cell.border = {
                            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                            right: { style: 'thin', color: { argb: 'FFF1F5F9' } }
                        };
                    });
                });

                // Auto-filter
                worksheet.autoFilter = {
                    from: { row: headerRow, column: 1 },
                    to: { row: headerRow + rows.length, column: keys.length }
                };
            }

            return await workbook.xlsx.writeBuffer();
        }
    };
};

module.exports = createCrudService;

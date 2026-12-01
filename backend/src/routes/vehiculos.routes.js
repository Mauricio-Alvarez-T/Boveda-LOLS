const router = require('express').Router();
const auth = require('../middleware/auth');
const { checkPermission } = require('../middleware/rbac');
const svc = require('../services/vehiculos.service');
const uploadVehiculos = require('../middleware/upload-vehiculos');
const { ocultarCamposSinPermiso } = require('../middleware/ocultarCampos');
const validateBody = require('../middleware/validateBody');

// Teléfono del conductor (mig 132): dato personal, solo para quien tiene vehiculos.ver. Los GET ya
// lo exigen; esto cubre POST/PUT (vehiculos.crear/editar), que responden con el vehículo completo.
router.use(ocultarCamposSinPermiso('vehiculos.ver', ['conductor_telefono']));

// ── Alertas (antes de /:id para que no sea capturado) ──────────────────
router.get('/alertas', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try {
        const dias = Number(req.query.dias) || 30;
        const [porVencer, vencidas] = await Promise.all([
            svc.getAlertas(dias),
            svc.getVencidas(),
        ]);
        res.json({ data: { porVencer, vencidas } });
    } catch (err) { next(err); }
});

// ── Contador de vencimientos del módulo (badge del menú) ───────────────
// Devuelve vencidos + los que vencen dentro de `dias` (default 30), de todas
// las fuentes del módulo. Va antes de /:id para que no lo capture.
router.get('/vencimientos', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getVencimientos(req.query.dias) }); }
    catch (err) { next(err); }
});

// ── Papeles por vehículo (fichas «Vehículos» del Inicio) ───────────────
// Los 5 papeles del semáforo de cada vehículo + lo demás que requiere acción.
// ?dias= ventana de «por vencer» (default 30); ?todos=1 trae también los que
// están al día. Va antes de /:id para que no lo capture.
router.get('/papeles', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getPapeles(req.query.dias, { todos: req.query.todos }) }); }
    catch (err) { next(err); }
});

// ── Ventas / historial de vendidos (antes de /:id para que no sea capturado) ──
router.get('/ventas', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getVentas() }); }
    catch (err) { next(err); }
});

// Cierre de la venta (mig 165): casillas seguro / TAG / GPS y archivos (comprobante de venta y del TAG).
router.put('/ventas/:ventaId/cierre', auth, checkPermission('vehiculos.editar'), validateBody({
    seguro_baja: { type: 'boolean' },
    tag_devuelto: { type: 'boolean' },
    gps_baja: { type: 'boolean' },
}, { strip: true }), async (req, res, next) => {
    try { res.json({ data: await svc.actualizarCierreVenta(req.params.ventaId, req.body, req.user?.id) }); }
    catch (err) { next(err); }
});

// Antes de multer: un `cual` inválido no deja un archivo huérfano en disco.
const archivoVentaValido = (req, res, next) => (['comprobante', 'tag'].includes(req.params.cual)
    ? next() : res.status(400).json({ error: 'Archivo de venta inválido' }));

router.put('/ventas/:ventaId/archivo/:cual', auth, checkPermission('vehiculos.editar'), archivoVentaValido, uploadVehiculos.single('archivo'), async (req, res, next) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No se recibió archivo' });
        res.json({ data: await svc.subirArchivoVenta(req.params.ventaId, req.params.cual, req.file, req.user?.id) });
    } catch (err) { next(err); }
});

router.get('/ventas/:ventaId/archivo/:cual', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try {
        const { fullPath, fileName } = await svc.getArchivoVenta(req.params.ventaId, req.params.cual);
        res.download(fullPath, fileName);
    } catch (err) { next(err); }
});

// ── Vehículos CRUD ──────────────────────────────────────────────────────
router.get('/', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getAll(req.query) }); }
    catch (err) { next(err); }
});

router.get('/:id', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getById(req.params.id) }); }
    catch (err) { next(err); }
});

// Vender (dar de baja por venta): registra la venta y deja el vehículo activo = 0.
router.post('/:id/vender', auth, checkPermission('vehiculos.editar'), async (req, res, next) => {
    try { res.status(201).json({ data: await svc.venderVehiculo(req.params.id, req.body, req.user?.id) }); }
    catch (err) { next(err); }
});

router.post('/', auth, checkPermission('vehiculos.crear'), async (req, res, next) => {
    try { res.status(201).json({ data: await svc.create(req.body) }); }
    catch (err) { next(err); }
});

router.put('/:id', auth, checkPermission('vehiculos.editar'), async (req, res, next) => {
    try { res.json({ data: await svc.update(req.params.id, req.body) }); }
    catch (err) { next(err); }
});

router.delete('/:id', auth, checkPermission('vehiculos.eliminar'), async (req, res, next) => {
    try { res.json({ data: await svc.remove(req.params.id) }); }
    catch (err) { next(err); }
});

// ── Seguros ────────────────────────────────────────────────────────────
router.get('/:id/seguros', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getSeguros(req.params.id) }); }
    catch (err) { next(err); }
});

router.post('/:id/seguros', auth, checkPermission('vehiculos.crear'), async (req, res, next) => {
    try { res.status(201).json({ data: await svc.createSeguro(req.params.id, req.body) }); }
    catch (err) { next(err); }
});

router.put('/:id/seguros/:segId', auth, checkPermission('vehiculos.editar'), async (req, res, next) => {
    try { res.json({ data: await svc.updateSeguro(req.params.segId, req.body) }); }
    catch (err) { next(err); }
});

router.delete('/:id/seguros/:segId', auth, checkPermission('vehiculos.eliminar'), async (req, res, next) => {
    try { res.json({ data: await svc.removeSeguro(req.params.id, req.params.segId) }); }
    catch (err) { next(err); }
});

// ── Revisiones ────────────────────────────────────────────────────────
router.get('/:id/revisiones', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getRevisiones(req.params.id) }); }
    catch (err) { next(err); }
});

router.post('/:id/revisiones', auth, checkPermission('vehiculos.crear'), async (req, res, next) => {
    try { res.status(201).json({ data: await svc.createRevision(req.params.id, req.body) }); }
    catch (err) { next(err); }
});

router.put('/:id/revisiones/:revId', auth, checkPermission('vehiculos.editar'), async (req, res, next) => {
    try { res.json({ data: await svc.updateRevision(req.params.revId, req.body) }); }
    catch (err) { next(err); }
});

// Archivo adjunto del registro (certificado de la revisión / boleta del taller).
// Mismo middleware y carpeta que los documentos del vehículo; la imagen ya viene
// comprimida desde el navegador.
// Al editar el registro también se adjunta o se cambia el archivo: vale crear O editar (2026-10-21).
router.post('/:id/revisiones/:revId/archivo', auth, checkPermission('vehiculos.crear', 'vehiculos.editar'), uploadVehiculos.single('archivo'), async (req, res, next) => {
    try { res.json({ data: await svc.adjuntarArchivo('revisiones', req.params.id, req.params.revId, req.file) }); }
    catch (err) { next(err); }
});


router.get('/:id/revisiones/:revId/archivo', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try {
        const { fullPath, fileName } = await svc.getArchivoRegistroPath('revisiones', req.params.id, req.params.revId);
        res.download(fullPath, fileName);
    } catch (err) { next(err); }
});

router.delete('/:id/revisiones/:revId', auth, checkPermission('vehiculos.eliminar'), async (req, res, next) => {
    try { res.json({ data: await svc.removeRevision(req.params.id, req.params.revId) }); }
    catch (err) { next(err); }
});

// ── Mantenciones ──────────────────────────────────────────────────────
router.get('/:id/mantenciones', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getMantenciones(req.params.id) }); }
    catch (err) { next(err); }
});

router.post('/:id/mantenciones', auth, checkPermission('vehiculos.crear'), async (req, res, next) => {
    try { res.status(201).json({ data: await svc.createMantencion(req.params.id, req.body) }); }
    catch (err) { next(err); }
});

router.put('/:id/mantenciones/:mId', auth, checkPermission('vehiculos.editar'), async (req, res, next) => {
    try { res.json({ data: await svc.updateMantencion(req.params.mId, req.body) }); }
    catch (err) { next(err); }
});

router.post('/:id/mantenciones/:mId/archivo', auth, checkPermission('vehiculos.crear', 'vehiculos.editar'), uploadVehiculos.single('archivo'), async (req, res, next) => {
    try { res.json({ data: await svc.adjuntarArchivo('mantenciones', req.params.id, req.params.mId, req.file) }); }
    catch (err) { next(err); }
});

router.get('/:id/mantenciones/:mId/archivo', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try {
        const { fullPath, fileName } = await svc.getArchivoRegistroPath('mantenciones', req.params.id, req.params.mId);
        res.download(fullPath, fileName);
    } catch (err) { next(err); }
});

router.delete('/:id/mantenciones/:mId', auth, checkPermission('vehiculos.eliminar'), async (req, res, next) => {
    try { res.json({ data: await svc.removeMantencion(req.params.id, req.params.mId) }); }
    catch (err) { next(err); }
});

// ── Permisos de Circulación ───────────────────────────────────────────
router.get('/:id/permisos', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getPermisos(req.params.id) }); }
    catch (err) { next(err); }
});

router.post('/:id/permisos', auth, checkPermission('vehiculos.crear'), async (req, res, next) => {
    try { res.status(201).json({ data: await svc.createPermiso(req.params.id, req.body) }); }
    catch (err) { next(err); }
});

router.put('/:id/permisos/:permId', auth, checkPermission('vehiculos.editar'), async (req, res, next) => {
    try { res.json({ data: await svc.updatePermiso(req.params.permId, req.body) }); }
    catch (err) { next(err); }
});

router.delete('/:id/permisos/:permId', auth, checkPermission('vehiculos.eliminar'), async (req, res, next) => {
    try { res.json({ data: await svc.removePermiso(req.params.id, req.params.permId) }); }
    catch (err) { next(err); }
});

// ── Documentos / Antecedentes de Circulación ──────────────────────────
router.get('/:id/documentos', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try { res.json({ data: await svc.getDocumentos(req.params.id) }); }
    catch (err) { next(err); }
});

router.post('/:id/documentos', auth, checkPermission('vehiculos.crear'), uploadVehiculos.single('archivo'), async (req, res, next) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No se recibió archivo' });
        const doc = await svc.createDocumento(req.params.id, {
            categoria: req.body.categoria,
            file: req.file,
            userId: req.user?.id,
            // Opcionales: hay documentos que no vencen (padrón).
            fecha: req.body.fecha,
            fecha_vencimiento: req.body.fecha_vencimiento,
            observaciones: req.body.observaciones,
            avisar_30d: req.body.avisar_30d,
        });
        res.status(201).json({ data: doc });
    } catch (err) { next(err); }
});

router.get('/:id/documentos/:docId/download', auth, checkPermission('vehiculos.ver'), async (req, res, next) => {
    try {
        const { fullPath, fileName } = await svc.getDocumentoFilePath(req.params.id, req.params.docId);
        res.download(fullPath, fileName);
    } catch (err) { next(err); }
});

router.put('/:id/documentos/:docId', auth, checkPermission('vehiculos.editar'), async (req, res, next) => {
    try { res.json({ data: await svc.updateDocumento(req.params.id, req.params.docId, req.body) }); }
    catch (err) { next(err); }
});

// Cambiar el archivo de un documento al renovarlo o editarlo: se sobrescribe (2026-10-21).
router.put('/:id/documentos/:docId/archivo', auth, checkPermission('vehiculos.editar'), uploadVehiculos.single('archivo'), async (req, res, next) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No se recibió archivo' });
        res.json({ data: await svc.reemplazarArchivoDocumento(req.params.id, req.params.docId, req.file) });
    } catch (err) { next(err); }
});

router.delete('/:id/documentos/:docId', auth, checkPermission('vehiculos.eliminar'), async (req, res, next) => {
    try { res.json({ data: await svc.removeDocumento(req.params.id, req.params.docId) }); }
    catch (err) { next(err); }
});

module.exports = router;

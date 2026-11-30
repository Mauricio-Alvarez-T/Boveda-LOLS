/**
 * Carga masiva del saldo de vacaciones al corte (mig 164, permiso vacaciones.ajustar).
 * Plantilla con los activos → RRHH llena «Saldo al corte» → se lee en el navegador, vista previa con
 * avisos y un POST todo-o-nada (si una fila falla en el servidor, no se guarda ninguna).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import api from '../../services/api';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { showApiError } from '../../utils/toastUtils';
import { hoyYmd } from '../documents/documentosLaborales';
import { fmtFecha } from '../../utils/format';
import {
    descargarPlantillaSaldos, fmtDias, leerSaldosExcel, normalizarRut,
    type FilaPlantilla, type LecturaSaldos,
} from './vacaciones';

type Problema = { fila: number; rut: string; error: string };

export const CargarSaldosModal: React.FC<{ onClose: () => void; onGuardado: () => void }> = ({ onClose, onGuardado }) => {
    const [corte, setCorte] = useState(hoyYmd());
    const [plantilla, setPlantilla] = useState<FilaPlantilla[] | null>(null);
    const [lectura, setLectura] = useState<LecturaSaldos | null>(null);
    const [archivo, setArchivo] = useState('');
    const [leyendo, setLeyendo] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [problemasServidor, setProblemasServidor] = useState<Problema[]>([]);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        api.get<{ data: FilaPlantilla[] }>('/vacaciones/plantilla')
            .then(r => setPlantilla(r.data.data))
            .catch(err => showApiError(err, 'No se pudo leer la lista de trabajadores'));
    }, []);

    const porRut = useMemo(() => new Map((plantilla ?? []).map(p => [normalizarRut(p.rut), p])), [plantilla]);

    const elegir = async (f: File | undefined) => {
        if (!f) return;
        setLeyendo(true);
        setProblemasServidor([]);
        try {
            setLectura(await leerSaldosExcel(f));
            setArchivo(f.name);
        } catch (err) {
            setLectura(null);
            toast.error(err instanceof Error ? err.message : 'No se pudo leer el Excel');
        } finally {
            setLeyendo(false);
            if (inputRef.current) inputRef.current.value = '';
        }
    };

    // RUT que no está entre los activos: el servidor igual lo busca entre todos (puede ser un desvinculado),
    // pero se avisa antes de guardar.
    const desconocidos = lectura && plantilla ? lectura.filas.filter(f => !porRut.has(normalizarRut(f.rut))) : [];
    const reemplazos = lectura ? lectura.filas.filter(f => porRut.get(normalizarRut(f.rut))?.saldo_inicial).length : 0;
    const listo = !!lectura && lectura.filas.length > 0 && lectura.problemas.length === 0 && !!corte && corte <= hoyYmd();

    const guardar = async () => {
        if (!lectura || !listo) return;
        setGuardando(true);
        setProblemasServidor([]);
        try {
            const r = await api.post<{ data: { cargados: number; reemplazados: number } }>('/vacaciones/saldos-iniciales', {
                fecha_corte: corte, filas: lectura.filas.map(f => ({ rut: f.rut, dias: f.dias })),
            });
            toast.success(`Saldos cargados: ${r.data.data.cargados}`);
            onGuardado();
            onClose();
        } catch (err) {
            const probs = (err as { response?: { data?: { problemas?: Problema[] } } })?.response?.data?.problemas;
            // El servidor numera por posición en la lista; se traduce a la fila del Excel.
            if (Array.isArray(probs) && probs.length) {
                setProblemasServidor(probs.map(p => ({ ...p, fila: lectura.filas[p.fila - 1]?.fila ?? p.fila })));
            }
            showApiError(err, 'No se pudieron cargar los saldos');
        } finally {
            setGuardando(false);
        }
    };

    const todosProblemas: Problema[] = [...(lectura?.problemas ?? []), ...problemasServidor];

    return (
        <Modal isOpen onClose={onClose} size="md" title="Cargar saldos de vacaciones" icon={FileSpreadsheet}
            description="Lo que cada trabajador tenía disponible al terminar la fecha de corte"
            footer={<>
                <Button variant="ghost" onClick={onClose}>Cancelar</Button>
                <Button onClick={guardar} disabled={!listo} isLoading={guardando}>
                    {lectura?.filas.length ? `Cargar ${lectura.filas.length}` : 'Cargar'}
                </Button>
            </>}>
            <div className="space-y-4">
                <ol className="space-y-1.5 text-sm text-muted-foreground list-decimal pl-5">
                    <li>Descarga la plantilla: trae a los trabajadores activos.</li>
                    <li>Llena «Saldo al corte» en días hábiles (puede llevar decimales: 12,5). Las filas vacías no se tocan.</li>
                    <li>Elige la fecha de corte y sube el archivo.</li>
                </ol>
                <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" leftIcon={<Download className="h-4 w-4" />} disabled={!plantilla}
                        onClick={() => plantilla && descargarPlantillaSaldos(plantilla).catch(() => toast.error('No se pudo generar la plantilla'))}>
                        Descargar plantilla
                    </Button>
                    <Button variant="secondary" leftIcon={<FileSpreadsheet className="h-4 w-4" />} isLoading={leyendo}
                        onClick={() => inputRef.current?.click()}>
                        {archivo ? 'Cambiar archivo' : 'Subir Excel'}
                    </Button>
                    <input ref={inputRef} type="file" accept=".xlsx" className="hidden" aria-label="Archivo Excel de saldos"
                        onChange={e => elegir(e.target.files?.[0])} />
                </div>
                <Input type="date" label="Fecha de corte" value={corte} max={hoyYmd()} onChange={e => setCorte(e.target.value)} />

                {lectura && (
                    <div className="rounded-xl border border-border bg-card p-3 text-sm">
                        <p className="font-semibold text-brand-dark">{archivo}</p>
                        <p className="mt-0.5 text-muted-foreground">
                            {lectura.filas.length} con saldo{lectura.vacias ? ` · ${lectura.vacias} sin saldo (se ignoran)` : ''}
                            {reemplazos ? ` · ${reemplazos} ya tenían saldo y se reemplaza` : ''}
                            {corte ? ` · corte ${fmtFecha(corte)}` : ''}
                        </p>
                        {desconocidos.length > 0 && (
                            <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                                {desconocidos.length} RUT no están entre los activos; se buscan entre todos al guardar.
                            </p>
                        )}
                        {lectura.filas.length > 0 && (
                            <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto">
                                {lectura.filas.slice(0, 50).map(f => (
                                    <li key={f.fila} className="flex justify-between gap-2 text-caption">
                                        <span className="truncate text-foreground">{porRut.get(normalizarRut(f.rut))?.nombre ?? f.rut}</span>
                                        <span className="shrink-0 tabular-nums text-muted-foreground">{fmtDias(f.dias)}</span>
                                    </li>
                                ))}
                                {lectura.filas.length > 50 && <li className="text-caption text-muted-foreground">… y {lectura.filas.length - 50} más</li>}
                            </ul>
                        )}
                    </div>
                )}

                {todosProblemas.length > 0 && (
                    <div className="rounded-xl border border-warning/30 bg-warning/10 p-3">
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-700 dark:text-amber-300">
                            <AlertTriangle className="h-4 w-4" /> Corrige estas filas y vuelve a subir el archivo (no se guardó nada)
                        </p>
                        <ul className="mt-1.5 max-h-32 space-y-0.5 overflow-y-auto text-caption text-foreground">
                            {todosProblemas.map((p, i) => <li key={`${p.fila}-${i}`}>Fila {p.fila} ({p.rut}): {p.error}</li>)}
                        </ul>
                    </div>
                )}
            </div>
        </Modal>
    );
};

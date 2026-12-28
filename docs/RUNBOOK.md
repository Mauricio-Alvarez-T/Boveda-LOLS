# RUNBOOK — Operaciones de Bóveda LOLS

> **Propósito:** Guía operacional para cambios de base de datos, deploys y diagnóstico de producción.
> Antes de tocar migraciones o workflows, leer este documento completo.
> Actualizar cuando cambie cualquier procedimiento de infra.

---

## 1. Arquitectura del Entorno

### Producción
| Componente | Valor |
|---|---|
| Dominio frontend | `boveda.lols.cl` |
| Directorio en servidor | `/public_html/boveda.lols.cl/` (frontend static) |
| Directorio backend | `/boveda/` (Node.js via Passenger) |
| Base de datos | MySQL · usuario `lolscl_boveda` · DB `lolscl_boveda` |
| Branch que dispara deploy | `main` |
| Workflow | `.github/workflows/deploy-cpanel.yml` |

### Staging
| Componente | Valor |
|---|---|
| Dominio frontend | `test.boveda.lols.cl` |
| Directorio en servidor | `/public_html/test.boveda.lols.cl/` (frontend static) |
| Directorio backend | `/test-boveda/` (Node.js via Passenger) |
| Base de datos | MySQL · misma instancia, DB `lolscl_boveda_test` (⚠️ confirmar el nombre real en el `.env` del servidor; ver §1 setup) |
| Branch que dispara deploy | `develop` |
| Workflow | `.github/workflows/deploy-cpanel-staging.yml` |

### Runtime
- **Node.js + Phusion Passenger** — startup file: **`index.js`** en AMBOS entornos (línea
  `PassengerStartupFile` del `api/.htaccess` del docroot). `app.js` queda **DEPRECADO** como
  startup: su try/catch traga el error de `require('./index')` sin re-lanzar ni exportar →
  Passenger recibe un módulo vacío y muestra "Web application could not be started" sin causa
  visible. `server.js` NUNCA existió en el repo (ver §6, caída 2026-08-24).
- **`node_modules` en el servidor es un SYMLINK** → `~/nodevenv/<app>/20/lib/node_modules`
  (CloudLinux NodeJS Selector). Recrear el venv (cambiar versión de Node + SAVE en el panel)
  **ROMPE el symlink** aunque las libs sobrevivan intactas. Lo reparan: **Run NPM Install**
  (Setup Node.js App) o el bloque `heal_passenger` de `scripts/cpanel-deploy-*.sh` en el
  próximo tick del cron.
- **Reinicio de app:** escribir cualquier cosa en `tmp/restart.txt` dentro del directorio del
  backend (`~/boveda` o `~/test-boveda`). En ambos entornos lo hace el script pull-side del cron;
  a mano se puede desde File Manager (no depende del panel ni de FTP).
- **⚠️ SAVE en Setup Node.js App es una operación de riesgo en esta cuenta** (caída 2026-08-24:
  un SAVE rompió el mapeo CageFS del intérprete de AMBOS venv y el panel quedó rechazando toda
  operación). Para cambios menores, editar la línea correspondiente del `.htaccess` a mano.
- **Topología de PROD (legado):** su Application URL quedó mal armado (dominio `lols.cl` + ruta
  `boveda.lols.cl`), por lo que el bloque Passenger vive en el **`.htaccess` del DOCROOT**
  (`~/public_html/boveda.lols.cl/.htaccess`, con `PassengerNodejs` duplicado) y NO en
  `api/.htaccess` como staging. Su startup actual es `app.js` hasta normalizar a `index.js`.
- **Logs del servidor:** `/boveda/logs/app_YYYY-MM-DD.log` (JSON por línea, rotación a 5 MB).

### Configuración Inicial de Staging (si se necesita recrear)

Si alguna vez necesitas recrear el entorno de staging desde cero:

1. **Crear subdominio** en cPanel: `test.boveda.lols.cl` → apunta a `/public_html/test.boveda.lols.cl`
2. **Crear BD**: `lolscl_boveda_test` con un usuario dedicado (ej: `lolscl_dev`) con todos los privilegios.
3. **Crear App Node.js** en cPanel → Setup Node.js App → Create Application:
   - Node.js version: `20.x.x`
   - Application mode: `Production`
   - Application root: `test-boveda`
   - Application URL: `test.boveda.lols.cl` + `api`
   - Application startup file: `index.js` — ⚠️ NUNCA `server.js`: ese archivo NO existe en el repo.
     El valor que muestra el formulario de cPanel se REESCRIBE al `.htaccess` de Passenger cada vez
     que se aprieta SAVE; guardar con `server.js` tumba la app ("Web application could not be
     started"). Caída real 2026-08-24: ambos entornos abajo por editar la app con ese valor guardado.
4. **Crear `.env`** en `/home/lolscl/test-boveda/.env` con las variables requeridas (ver sección 5).
5. **Run NPM Install** desde la interfaz de cPanel y luego **Restart**.
6. **Poblar la BD**: importar de producción **solo** `usuarios`, `roles`, `permisos_catalogo` y
   `permisos_rol_v2` (para poder entrar). Los datos operativos se **siembran ficticios**, nunca se
   copian: `SANEO_STAGING=1 <NODE> scripts/sanear_staging.js --aplicar --sembrar` (ver § 19).
   ⛔ NUNCA importar `trabajadores`, `solicitudes_ingreso`, `documentos` ni `asistencias` de
   producción: son datos de personas reales (RUT, domicilio, salud, cuenta bancaria).

> ⚠️ Las credenciales de BD y JWT_SECRET de staging no se almacenan en el repositorio. Consultar con el administrador del servidor.

---

## 2. Flujo de Deploy

### Rama → Entorno
```
develop  →  GitHub Actions  →  Staging  (test.boveda.lols.cl)
main     →  GitHub Actions  →  Producción  (boveda.lols.cl)
```

**Regla fundamental:** nunca hacer merge directo a `main` sin pasar por `develop` + staging primero.

### Métodos de deploy (cambió 2026-06-12)
| Entorno | Método | Por qué |
|---|---|---|
| **Staging** (`develop`) | **Pull-side cron-only ✅ LIVE (2026-06-13)**: Actions compila y publica la rama `deploy-staging`; un **cron en cPanel** (cada 5 min) hace `git pull` y auto-despliega (no hay Terminal/Git VC en este host) | El FTP de cPanel **rechaza/banea la IP del runner** (`Connection refused`, cPHulk). El servidor saliendo a GitHub NO está bloqueado. |
| **Producción** (`main`) | **Pull-side cron-only ✅ LIVE (2026-06-16)**: Actions compila y publica la rama `deploy-prod`; un **cron self-healing en cPanel** (cada 5 min) auto-despliega con `scripts/cpanel-deploy-prod.sh` (ver PLAYBOOK §7) | El mismo baneo cPHulk afecta al FTP de prod. El FTP quedó OBSOLETO para deploy. |

### Pull-side (staging) — cómo funciona  ✅ LIVE y verificado (2026-06-13)
> Este hosting **NO tiene Terminal ni Git™ Version Control** — solo Cron Jobs, File Manager y Setup
> Node.js App. Todo el setup se hace **vía Cron Jobs** (`git` está disponible en el entorno del cron).
> **Guía operativa completa: `docs/PLAYBOOK_PULL_SIDE_CPANEL.md` (Camino C).**

1. **GitHub Actions** (`deploy-cpanel-staging.yml`): `checkout` (historial completo) → `npm ci` + `npm run build` (frontend) → `git add -f frontend/dist` + commit → **`git push -f origin HEAD:deploy-staging`**. NO toca el host. La rama `deploy-staging` no dispara workflows (solo `develop`/`main`).
2. **Servidor cPanel** (setup hecho; repo PÚBLICO → clone sin token):
   - Clone de la rama `deploy-staging` en `~/deploy-staging` (bootstrap vía cron one-shot — ver playbook §C.1).
   - **Cron de deploy `*/5`** (versión self-healing que pre-carga el script más reciente para evitar la
     carrera de auto-modificación):
     ```
     cd /home/lolscl/deploy-staging && git fetch -q origin deploy-staging && git checkout -q -f origin/deploy-staging -- scripts/cpanel-deploy-staging.sh 2>/dev/null; HOME=/home/lolscl GIT_TERMINAL_PROMPT=0 /bin/bash /home/lolscl/deploy-staging/scripts/cpanel-deploy-staging.sh >> /home/lolscl/deploy-staging.log 2>&1
     ```
   - El script (`scripts/cpanel-deploy-staging.sh`) hace `git fetch && reset --hard origin/deploy-staging`, copia `frontend/dist`→docroot (`publicar_front`: lo nuevo primero, `index.html` después y lo viejo se borra al final; no toca `.well-known/`, `.htaccess` —salvo `assets/.htaccess`, que viene del build—, los `*-status.txt` y **`api/`**) y `backend/`→`/test-boveda/` (excluye node_modules/tmp/uploads/.env) y toca `tmp/restart.txt`. Idempotente.
   - **`index.html` sin caché del navegador** (staging 2026-10-22, prod 2026-10-23): el Apache lo entregaba sin `Cache-Control` y Chrome mostraba la versión anterior tras un deploy hasta recargar. La función `cache_index` del script agrega UNA vez al **`.htaccess` raíz** del docroot (que no viene del build) un bloque entre `# BEGIN boveda: index.html sin cache` / `# END …` con `<Files "index.html"> Header set Cache-Control "no-cache"`, guarda respaldo en `~/deploy-staging/.htaccess-raiz.bak-cache-index`, comprueba que `https://test.boveda.lols.cl/` responda 200 y, si no, restaura el respaldo. Verificar: `curl -sI https://test.boveda.lols.cl/consultas | grep -i cache-control` → `no-cache`. Quitar: borrar las líneas entre las marcas (File Manager) y la función. **Prod (2026-10-23)**: misma función en `scripts/cpanel-deploy-prod.sh`; como su `.htaccess` raíz lleva además el bloque Passenger de la API (§ 1), comprueba `https://boveda.lols.cl/` **y** `/api/health` (ambos 200) y restaura el respaldo (`~/deploy-prod/.htaccess-raiz.bak-cache-index`) si alguno falla. Verificar: `curl -sI https://boveda.lols.cl/ | grep -i cache-control` → `no-cache`.
   - **`heal-deps` es permanente** (2026-12-02; nació en el incidente del 2026-08-24/25): en cada tick prueba que el
     backend pueda cargar todas sus dependencias y, si alguna falta, corre `npm ci --omit=dev` en la carpeta del backend.
     Por ahí llega una **dependencia nueva** del backend (agregarla al `package.json` + `package-lock.json` y desplegar
     basta; no hace falta «Run NPM Install» en el panel). Log: `tmp/deps-heal.log`. Mismo bloque en prod y staging.
   - **Un solo tick a la vez** (2026-09-16): lock global `~/deploy-staging/.deploy.lock`, tomado al entrar y liberado con `trap EXIT`. Los locks anteriores eran POR FUNCIÓN (heal-deps / auto-migrate / saneo) y el tick perdedor seguía igual hasta la sección de deploy.
   - **Lo que decide si hay algo que desplegar es el TESTIGO, no HEAD** (2026-09-16): `~/deploy-staging/.deploy-ultimo-ok` guarda el SHA del último deploy COMPLETO y se escribe al FINAL de la pasada. Una pasada que muere a mitad se rehace sola al tick siguiente en vez de quedar declarada "sin cambios" para siempre (§ 6).
   - Verificar: `tail ~/deploy-staging.log` → `… · deploy OK → <sha>`; o **sin SSH, por HTTP**: `https://test.boveda.lols.cl/deploy-status.txt` → `<fecha> · OK · deploy-staging <sha> · <asunto del build>`. Un `EN CURSO` con hora vieja = la pasada murió a mitad.

> ⚠️ **`api/` en el docroot de staging** (`…/test.boveda.lols.cl/api/`) es el **mount de Passenger** del
> backend (su `.htaccess` enruta `/api` → Node `test-boveda`). El deploy lo **excluye** del
> `rsync --delete`; **nunca debe borrarse**. Si se borra, el login da 404 → restaurarlo con el bloque
> de `docs/PLAYBOOK_PULL_SIDE_CPANEL.md` §7bis y reiniciar la app.

### FTP prod — por qué lftp (y no FTP-Deploy-Action)
`FTP-Deploy-Action` hace un diff completo del directorio remoto al conectar; con `/boveda/` creciendo por logs/xlsx en runtime, el scan se excedía del timeout del control socket (~60s). `lftp mirror --only-newer` compara solo timestamps. Config (reintentos suaves; NO endurecer con loops agresivos: hammerear el FTP dispara el baneo cPHulk):
```bash
set net:timeout 30
set net:max-retries 2
set net:reconnect-interval-base 5
set mirror:parallel-transfer-count 4
```

### Secrets requeridos en GitHub
| Secret | Descripción |
|---|---|
| `CPANEL_FTP_PASSWORD` | Contraseña FTP del usuario `lolscl` en `ftp.lols.cl` |

---

## 3. Cómo Hacer un Cambio de Base de Datos

### 3.1 Crear una migración nueva

**Directorio:** `backend/db/migrations/`

**Nomenclatura:** `NNN_descripcion_corta.sql` donde `NNN` es el siguiente número en secuencia (ver el archivo más alto actual, sumar 1). Ejemplos: `026_nueva_tabla.sql`, `027_agregar_columna.sql`.

**⚠️ Regla de oro: las migraciones deben ser idempotentes.** Si fallan a mitad camino, deben poder re-ejecutarse sin romper nada.

```sql
-- ✅ Bien
CREATE TABLE IF NOT EXISTS mi_tabla (...);
ALTER TABLE mi_tabla ADD COLUMN IF NOT EXISTS campo VARCHAR(100) NULL;
INSERT IGNORE INTO catalogo (clave, nombre) VALUES ('mi.permiso', 'Mi Permiso');

-- ❌ Mal
CREATE TABLE mi_tabla (...);        -- falla si ya existe → errno 1050
ALTER TABLE mi_tabla ADD COLUMN campo VARCHAR(100);  -- falla si ya existe
DELETE FROM catalogo WHERE ...;    -- destruye datos, no idempotente
```

### 3.2 Ejecutar la migración

**Localmente:**
```bash
cd backend
npm run migrate
```

**En staging y producción: AUTOMÁTICO desde 2026-08-27 (bloque `auto-migrate`).**

El cron de deploy (`scripts/cpanel-deploy-staging.sh` / `-prod.sh`) corre `node scripts/migrate.js`
él mismo cada vez que el deploy trae archivos nuevos en `db/migrations/`. No hay que hacer nada:
push → Actions publica la rama `deploy-*` → el cron despliega y migra en el mismo tick (o el
siguiente, ≤5 min, porque el cron pre-carga el `.sh` y el script nuevo rige desde el tick posterior
al deploy que lo trae).

- **Cómo verificar:** `https://test.boveda.lols.cl/migrate-status.txt` y
  `https://boveda.lols.cl/migrate-status.txt` — una línea con fecha + `OK` (y el conteo de
  migraciones registradas) o `FALLO rc=N`. El log completo queda en `tmp/migrate-auto.log` del
  backend (File Manager).
- **Mecánica:** la "firma" es el `md5sum` ordenado de los `*.sql` desplegados (por CONTENIDO: un
  `.sql` corregido in situ dispara de inmediato y resetea el backoff); se compara contra
  `tmp/.migrate-aplicado.lista` (escrito solo al ÉXITO — y éxito exige rc 0 **y** salida no vacía,
  para que un `bin/node` vacío degradado a `sh` no produzca un OK falso). Fallo → reintento cada
  30 min del mismo set (backoff vía `tmp/.migrate-intento.lista` + mtime del log); un set nuevo
  migra de inmediato. Lock anti-solape en `tmp/.migrate-auto.lock`; si `heal-deps` está instalando
  (su lock presente), pospone. El deploy además **espeja** `db/migrations/` con `--delete` (paso
  3a) para que un `.sql` borrado/renombrado en el repo no quede huérfano reintentando para siempre.
  Al aplicar toca `tmp/restart.txt` (el backend cachea columnas por proceso — `existingCols`).
- **Por qué existe:** el camino del panel (abajo) está **roto** desde el restore del 2026-08-24 —
  el Selector de cPanel lanza los scripts con `~/nodevenv/<app>/20/bin/npm`, binario que el restore
  no devolvió → `FileNotFoundError` antes de ejecutar nada. Es la generalización del `migrate-once`
  del incidente (commit `aee3aef`).

**Camino manual del panel (⚠️ ROTO desde 2026-08-24, se deja por referencia histórica):**
1. Asegurarse de que el código ya llegó al servidor (deploy completado).
2. cPanel → Setup Node.js App → tu app → **Run JS script** → seleccionar `migrate` → Run.

> **⚠️ Glitch frecuente: "Package.json — Can't get list of scripts!"**
> Al abrir **Run JS script** a veces cPanel muestra un toast rojo *"Can't get list of scripts!"* y el desplegable de scripts queda vacío. **No es problema del código ni del `package.json`** — es cPanel que no logró re-leer los scripts. Solución, en orden:
> 1. Apretar **▶ Run NPM Install** y esperar a que termine; luego reintentar **▶ Run JS script** (al reinstalar, cPanel vuelve a leer `package.json` y puebla la lista). *Run NPM Install es seguro: solo instala dependencias.*
> 2. Si sigue, **✏️ Edit** el `package.json` y confirmar que tenga el bloque `"scripts"` con `"migrate": "node scripts/migrate.js"`. Si `migrate` no está, el `package.json` desplegado en la raíz no es el del backend (problema de deploy).
> 3. Refrescar la página del Node App o salir y volver a entrar a la app (a veces es transitorio).
>
> Conviene insistir con **Run JS script** (no un Cron Job) porque corre dentro del entorno de la app e **inyecta las variables `DB_*`**; un cron común corre fuera y no las toma (salvo que haya un `.env`).

**Lo que hace `npm run migrate` (`scripts/migrate.js`):**
1. Crea la tabla `schema_migrations` si no existe.
2. Detecta si es primera vez en una BD existente → **bootstrap** (ver sección 3.3).
3. Aplica solo las migraciones que no están en `schema_migrations`.
4. Ejecuta tareas de mantenimiento idempotentes.

### 3.3 ⚠️ El Problema del Bootstrap

**Qué es:** Al correr `migrate` por primera vez en una BD que ya tiene datos (tablas `usuarios`, etc.), el runner no ejecuta las migraciones históricas — solo las marca como aplicadas en `schema_migrations`. Esto evita recrear tablas que ya existen.

**Constante relevante en `scripts/migrate.js`:**
```js
const BOOTSTRAP_CUTOFF = '023'; // migraciones ≤ esta se marcan sin ejecutar
```

**El problema concreto (ocurrió en producción, Abril 2026):**
- Producción tenía la BD original sin módulo de inventario.
- Al correr `migrate`, las migraciones `017`–`023` (tablas de inventario) fueron marcadas como aplicadas **sin ejecutarse**.
- Las migraciones `024`–`025` sí corrieron, pero dependían de tablas que no existían → **errno 150 (FK constraint)**.

**Síntoma:**
```
Error: Cannot add foreign key constraint (errno 150)
```

**Solución cuando pasa esto:**

Usar el script `scripts/fix_prod_migrations.js` que ejecuta forzadamente las migraciones que el bootstrap saltó:
```bash
# En cPanel → Run JS script → migrate:fix-prod
npm run migrate:fix-prod
```

Este script:
- Lista explícitamente las migraciones a recuperar.
- Tolera `errno 1050` (tabla ya existe) y `errno 1061` (índice duplicado).
- Actualiza `schema_migrations` con el tiempo real de ejecución.

**Si en el futuro el bootstrap vuelve a saltar migraciones nuevas:**
1. Actualizar `BOOTSTRAP_CUTOFF` en `scripts/migrate.js` al número de la última migración que debe bootstrapearse.
2. Crear un nuevo script similar a `fix_prod_migrations.js` listando solo las migraciones afectadas.
3. Agregar alias en `package.json` para exponerlo en cPanel.

### 3.4 Dependencias entre migraciones (FKs)

Si tu migración crea una FK a otra tabla, esa tabla **debe existir antes** de correr tu migración. Asegúrate de que la migración que crea la tabla referenciada tenga número menor.

```sql
-- 026_pedidos.sql
-- REQUIERE que la tabla clientes exista (creada en 015_clientes.sql)
CREATE TABLE IF NOT EXISTS pedidos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    cliente_id INT NOT NULL,
    FOREIGN KEY (cliente_id) REFERENCES clientes(id)
) ENGINE=InnoDB;
```

---

## 4. Exponer un Script en cPanel

cPanel solo muestra en su dropdown "Run JS script" los scripts definidos en el `package.json`. Para exponer cualquier script node:

```json
// backend/package.json → "scripts"
"mi-script": "node scripts/mi_script.js"
```

Después del próximo deploy, aparece en el dropdown de cPanel.

---

## 4.1 Tareas Programadas (Cron Jobs)

Para scripts que deben correr **automáticamente en un horario** (no a mano), se usa
**cPanel → Cron Jobs**, NO un scheduler dentro de Node.

⚠️ **No usar `node-cron` / `setInterval` dentro del backend.** Passenger
duerme/reinicia el proceso Node cuando no hay tráfico, así que un cron in-process
no dispara confiable. El cron de cPanel corre a nivel sistema operativo,
independiente del estado de la app.

### Patrón general

1. Exponer el script en `package.json` (ver § 4) y asegurarse que corre standalone
   (`node scripts/foo.js`), abriendo y cerrando su propia conexión a DB.
2. **cPanel → Cron Jobs → Add New Cron Job**:
   - Definir el horario con los 5 campos (min hora día mes díaSemana).
   - En "Command": `cd ~/<APP_DIR> && <RUTA_NODE> scripts/foo.js >> ~/foo.log 2>&1`
3. La **ruta del binario node** se obtiene en **cPanel → Setup Node.js App** (cada
   app tiene su virtualenv, ej. `/home/lolscl/nodevenv/test-boveda/20/bin/node`).
4. Configurar **una entrada por entorno** (staging usa `~/test-boveda`, producción
   `~/boveda`) — los cron jobs NO se deployan con el código, viven en cPanel.
5. Verificar al día siguiente revisando el `>> ~/foo.log` y/o la tabla que escribe.

### Caso concreto: snapshot diario del dashboard (00:05)

El Resumen Ejecutivo muestra sparklines (tendencia 7 días) y comparativa "% vs mes
anterior". Esos datos salen de la tabla `dashboard_kpi_snapshots`, que se llena con
**un snapshot diario** de los 5 KPIs. El script es idempotente
(`INSERT ... ON DUPLICATE KEY UPDATE`).

- **Script:** `backend/scripts/snapshot_dashboard.js` · alias `npm run snapshot-dashboard`
- **Horario:** `5 0 * * *` (todos los días a las 00:05)
- **Command staging:**
  ```
  cd ~/test-boveda && /home/lolscl/nodevenv/test-boveda/20/bin/node scripts/snapshot_dashboard.js >> ~/snapshot.log 2>&1
  ```
- **Command producción:** igual pero con `~/boveda` y su ruta de node correspondiente.

Sin este cron, los sparklines y la comparativa quedan vacíos/planos (no es un bug:
es que no hay histórico que graficar). Se puede sembrar un punto corriendo el script
a mano desde cPanel → Run JS script → `snapshot-dashboard`.

### Caso concreto: Reporte Semanal RRHH (lunes 08:00)

Correo HTML con KPIs de la semana anterior (contrataciones, desvinculaciones,
faltas injustificadas código `A`, aniversarios de 10 meses) + línea de resumen ejecutivo +
**desglose por obra** (altas/bajas/faltas por obra) + tendencias mensuales.
Gráficos en HTML puro (compatibles con Gmail/Outlook/móvil), logo LOLS embebido por CID.

- **Script:** `backend/scripts/reporte_semanal.js` · alias `npm run reporte-semanal`
- **Horario:** `0 8 * * 1` (lunes 08:00)
- **Command staging:**
  ```
  cd ~/test-boveda && /home/lolscl/nodevenv/test-boveda/20/bin/node scripts/reporte_semanal.js >> ~/reporte-test.log 2>&1
  ```
- **Command producción:** igual con `~/boveda` y su ruta de node.
- **Flags útiles (para probar a mano vía Terminal):**
  - `--dry` → arma el HTML y lo escribe en `tmp/reporte_preview.html`, **no envía**.
  - `--to a@b.cl,c@d.cl` → fuerza destinatarios (prioridad máxima), ignora `REPORTE_TO`.
  - `--fecha YYYY-MM-DD` → usa esa fecha como "hoy" (la ventana = su semana previa).
- **Diagnóstico previo (NO envía):** `npm run reporte-doctor` (alias de `scripts/reporte_doctor.js`).
  Chequea las variables `MAIL_*`, prueba la conexión SMTP real (`verify`, sin mandar correo) y
  muestra los destinatarios efectivos (✅/❌). Úsalo cuando "no llega el reporte": exit 0 = listo
  para enviar, exit 1 = revisar los ❌. La prueba de envío real sigue siendo `reporte-semanal -- --to`.
- **Destinatarios** (orden de prioridad): flag `--to` → tabla `reportes_suscriptores`
  (activos; gestionables en Configuración → Reportes Automáticos) → env `REPORTE_TO` (lista CSV).
  Fallback graceful si la tabla no existe (`errno 1146`).
- **Variables `.env` requeridas:** `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`,
  `MAIL_PASS`, `REPORTE_TO`. La contraseña SMTP va **solo** en el `.env` del servidor,
  nunca en el repo ni en el chat.
- **Probar el cron sin esperar al lunes:** crear un cron temporal "+2 min" con el mismo
  command, verificar `~/reporte-test.log` (debe mostrar `✅ Enviado ... messageId=...`),
  y luego **borrar** el temporal dejando solo el definitivo.

> ⚠️ **Este script depende de la migración `066_es_prueba_isolation.sql`** (columna
> `es_prueba`). El servicio filtra obras/trabajadores de prueba. Si se despliega el
> código a un entorno donde la migración no corrió, falla con
> `Unknown column 't.es_prueba'`. Ver § 6 — "deploy de código acoplado a migración".

### Caso concreto: Alertas de Vehículos (todos los días 08:00)

Avisa por **email** (y deja el texto de WhatsApp en el log) cuando a un seguro,
revisión técnica o mantención le faltan **exactamente** los días configurados
(`dias_alerta`, típicamente 30) para su fecha. El correo es HTML responsive con el
header verde de Bóveda y el número de días en grande.

- **Script:** `backend/scripts/alertas_vehiculos.js` · alias `npm run alertas-vehiculos`
- **Horario:** `0 * * * *` (**cada hora, en punto**) — desde mig 081 cada registro tiene
  `hora_alerta` (default 08:00) y el script solo envía si `HOUR(NOW()) = HOUR(hora_alerta)`.
  Así el encargado elige la hora del recordatorio por registro. **Si el cron quedara en
  `0 8 * * *` (1 vez al día), solo dispararían los registros con `hora_alerta = 08:00`.**
- **Command staging:**
  ```
  cd ~/test-boveda && /home/lolscl/nodevenv/test-boveda/20/bin/node scripts/alertas_vehiculos.js >> ~/alertas-vehiculos.log 2>&1
  ```
- **Command producción:** igual con `~/boveda` y su ruta de node correspondiente.
- **Modo normal (sin flags) = el que va en el cron.** Solo envía cuando
  `DATEDIFF(<fecha venc>, CURDATE()) = dias_alerta` **y** `HOUR(NOW()) = COALESCE(HOUR(hora_alerta), 8)`
  → **un solo aviso por evento, a su hora**. Correr cada hora NO genera spam: cada registro
  matchea una sola vez (su día, su hora).
- **Flags útiles (para probar a mano):**
  - `--forzar` (alias `alertas-vehiculos-forzar`) → envía TODO lo que tenga
    `email_alerta`, ignorando fecha y hora. Para demos/pruebas.
  - `--test` (alias `alertas-vehiculos-test`) → no envía, solo imprime qué enviaría.
  - `--dias N` → cambia la ventana (default 30).
- **Qué fecha cuenta (desde 2026-06):** seguros usan `fecha_vencimiento`; revisiones usan
  `fecha_vencimiento`; mantenciones usan `fecha_proxima` (vencimiento de la próxima). Todas
  filtran además por `hora_alerta` (default 08:00).
- **Solo email:** el módulo NO usa WhatsApp (se quitó por no contar con un número para
  envío automático). La columna `tel_alerta` queda en la DB pero sin uso. Si en el
  futuro se integra WhatsApp Business API, se puede reactivar.
- **Variables `.env` requeridas:** `MAIL_HOST`, `MAIL_USER`, `MAIL_PASS` (puerto 465 SSL
  por defecto). Sin ellas el envío lanza error.
- **Depende de las migraciones 069–073** (módulo vehículos + alertas + periodicidad).
- **Probar el cron sin esperar:** crear un cron temporal "+2 min" con el mismo command
  pero agregando `--forzar`, verificar `~/alertas-vehiculos.log` (debe mostrar
  `✅ Email enviado`), y luego **borrarlo** dejando solo el definitivo sin `--forzar`.

---

## 5. Variables de Entorno

### Servidor (archivo `.env` en `/boveda/` y `/test-boveda/`)
El deploy excluye `.env*` para no sobreescribir. Estos archivos deben existir manualmente en el servidor.

Variables requeridas por `src/middleware/env-validator.js`:
```
DB_HOST
DB_USER
DB_PASSWORD
DB_NAME
DB_PORT          (default: 3306)
JWT_SECRET
NODE_ENV         (production / staging)
PORT             (default: 3001)
```

Variables opcionales:
```
MAIL_HOST / MAIL_USER / MAIL_PASS  — para nodemailer
```

### Tests (CI)
`backend/tests/setupEnv.js` carga `.env.test` y tiene fallbacks:
```js
if (!process.env.JWT_SECRET)  process.env.JWT_SECRET  = 'test-secret-key';
if (!process.env.DB_HOST)     process.env.DB_HOST     = 'localhost';
if (!process.env.DB_USER)     process.env.DB_USER     = 'test';
if (!process.env.DB_NAME)     process.env.DB_NAME     = 'test_db';
if (!process.env.DB_PASSWORD) process.env.DB_PASSWORD = '';
```
Estos fallbacks evitan que `env-validator.js` lance excepción al importar el app en tests.

---

## 6. Tabla de Errores Comunes

| Error | Causa | Solución |
|---|---|---|
| En un Android queda una **franja vacía abajo** (entre los botones y la barra del teléfono) y arriba falta el letrero de pruebas. En el computador no se reproduce. Detectado 2026-12-16 en Asistencia | **Causa probable** (deducida midiendo la foto, no confirmada en el teléfono): la página ENTERA se corrió ~57 px, lo que mide la barra de direcciones de Chrome al esconderse. La app medía `100dvh` dentro de un `body` que sí se podía mover | `MainLayout` pone `app-fija` en `<html>` y el `body` queda `fixed inset-0`: solo se mueven los paneles de adentro. Cómo forzar la corrida en el computador y qué lleva cada pantalla: `docs/reglas/diseno.md` §8.16. Si vuelve a aparecer, la causa es otra: pedir foto y saber si abre Bóveda desde el ícono o desde Chrome |
| En Android, Bóveda abre con una **franja verde arriba** (título «Bóveda LOLS», «boveda.lols.cl» y ⋮) que quita espacio, aunque el manifest dice `display: standalone` | Chrome no la instaló como app (WebAPK) sino como **acceso directo**, que abre dentro del navegador con su barra. Hasta 2026-10-27 el manifest tenía un solo PNG de 1024 px copiado como `icon-192`/`icon-512` (tamaños falsos), declarado solo `maskable`, con borde blanco y ruido; sin `id` ni `scope`. El verde de la franja es nuestro `theme_color`. También aparece si se abre desde un link (WhatsApp) o si se creó con «Añadir a pantalla de inicio / Crear acceso directo» en vez de «Instalar aplicación». | Manifest con `id`/`scope`, PNG `any` y `maskable` de 192 y 512 de tamaño real y `apple-touch-icon` de 180 (staging usa sus propios íconos **naranjos** y el nombre «Bóveda TEST»: el plugin `manifestPorEntorno` de `frontend/vite.config.ts` reescribe `dist/manifest.json` e `index.html` cuando `VITE_ENTORNO=staging`, y en producción borra los `*-test*` del build — lógica en `src/pwa/manifestEntorno.ts`), generados desde vectores con `node scripts/generar-iconos-pwa.js` (test: `frontend/src/pwa/manifest.test.ts`). En el teléfono: mantener presionado el ícono — si no dice «Información de la app» es un acceso directo → borrarlo, abrir boveda.lols.cl en Chrome → ⋮ → **Instalar aplicación**. |
| Configuración → Feriados → **Sincronizar** muestra «Error al sincronizar feriados nacionales» (antes de 2026-10-26) | Dos defectos a la vez: (1) la ruta `POST /api/feriados/sync` se perdió en el refactor de permisos `184db631` (el botón llamaba a una ruta inexistente → 404); (2) su única fuente, `apis.digital.gob.cl` (Gobierno Digital), dejó de existir: el dominio ya no resuelve en DNS. Nadie lo notó porque el `alert()` del panel no decía el motivo. | Ruta repuesta + cadena de fuentes en `feriados.service.syncNacionalHolidays` (Gobierno → boostr.cl → tabla `config/feriadosChile.js` → Nager.Date parcial), cada una con 8 s de límite; el toast dice de qué fuente vino. Si todas fallan → 503 «cárgalos a mano». **Mantención anual:** agregar el año siguiente a `feriadosChile.js` contrastando dos fuentes. Regla: **toda integración externa lleva respaldo y un error que diga qué falló** — un servicio público puede desaparecer sin aviso. |
| El log del cron repite `sin cambios — nada que desplegar` tick tras tick, pero el sitio quedó a medias (frontend nuevo con backend/esquema viejos) | **Ventana absorbente del cron** (defecto hasta 2026-09-16). El script hace `git reset --hard origin/deploy-*` ANTES de los rsync, las migraciones, el saneo y el restart, y decidía "¿hay algo que hacer?" comparando **HEAD** con origin. Si la pasada moría en ese tramo (un rsync con rc≠0 bajo `set -e`, el proceso matado, el host reiniciado), HEAD ya estaba en el SHA nuevo → TODOS los ticks siguientes decían "sin cambios" PARA SIEMPRE y el cron lo reportaba como desplegado. Solo lo sacaba un humano empujando otro commit. | Ya no pasa: la decisión la toma el **testigo** `~/deploy-staging/.deploy-ultimo-ok` (`~/deploy-prod/…` en prod), que se escribe recién al terminar la pasada completa; una pasada incompleta se rehace sola al tick siguiente (todo ese tramo es idempotente). Diagnóstico por HTTP: `https://test.boveda.lols.cl/deploy-status.txt` — si dice `EN CURSO` con hora vieja, la pasada murió ahí; el detalle está en `~/deploy-staging.log`. Forzar un redeploy a mano = borrar el testigo (File Manager → `/home/lolscl/deploy-staging/.deploy-ultimo-ok`). |
| Unos segundos tras un deploy el sitio responde `{"error":"SPA frontend not found"…ENOENT…index.html}` y se recupera solo (prod, 2026-12-23) | Lo más probable (no hay SSH para confirmarlo): el host del cron no tiene `rsync` y el script caía al camino de respaldo: `find -exec rm -rf` de todo el docroot y DESPUÉS `cp`. En cada deploy quedaba un rato sin `index.html`. | `publicar_front` (`scripts/cpanel-deploy-*.sh`, la misma en los dos): copia lo nuevo archivo por archivo con `mv` atómico, cambia `index.html` cuando sus archivos ya están y borra lo viejo al final. Ya no usa `rsync` para el frontend. Test: `backend/tests/deploy_publicar_front.test.js`. |
| Un `Run workflow` a mano de `Deploy Staging to cPanel` deja staging corriendo el árbol de **main** (o `Deploy … to cPanel` desde develop deja prod corriendo código sin release) | **Dispatch cruzado de rama** (defecto hasta 2026-09-16). El desplegable de "Run workflow" viene preseleccionado con la rama por DEFECTO (`main`) y `workflow_dispatch` no restringía el ref: el run compilaba ESE árbol y lo empujaba a `deploy-staging` con `push -f`. El cron lo bajaba (despliega por **DESIGUALDAD** de SHA, no por ancestría), el `rsync --delete` de `db/migrations` borraba del servidor las migraciones que main no tiene, y — como el propio `cpanel-deploy-staging.sh` **VIAJA EN esa rama** — staging pasaba a correr el script de main, es decir sin `run_sanear_datos`: la purga de trabajadores REALES (RUT, domicilio, salud, cuenta bancaria) de una web pública. Dos runs verdes y ninguna señal. | Prevención 2026-09-16: **guarda de rama** como primer paso de los DOS workflows (`if: github.ref != 'refs/heads/develop'` / `'refs/heads/main'` → `exit 1`, antes del checkout), y el grupo de `concurrency` de un ref inválido pasa a ser único por run para que ese intento no cancele el deploy legítimo en curso. El `workflow_dispatch` se mantiene (es el único republicado manual cuando el run de un push falla) pero solo desde la rama correcta. **Ojo:** en un dispatch GitHub usa el workflow **del ref elegido** → la guarda protege del todo recién cuando `main` también la tiene. Si ya pasó: revisar `db/migrations` en el servidor y `datos-status.txt`, y republicar desde `develop`. |
| `datos-status.txt` de staging con hora de hace días y datos de personas reales visibles en test.boveda.lols.cl | Hasta 2026-09-16 `run_sanear_datos` se llamaba SOLO después del `exit 0` de "sin cambios": la red de seguridad corría únicamente en los ticks CON deploy, aunque su propio comentario decía "cada tick revisa". Un fin de semana sin pushes dejaba datos importados de producción expuestos hasta el lunes. | Ya corre en CADA tick, igual que auto-migrate (con `--auto` y sin foráneos sale en una consulta). Verificar en `https://test.boveda.lols.cl/datos-status.txt`: la hora debe ser de los últimos 5 min. |
| `PUT /api/trabajadores/:id` responde 400 "La desvinculación cambió: recarga la página" | Pestaña de Gestiones anterior al 2026-09-11 mandando `{activo:false, fecha_desvinculacion}` al CRUD genérico. Desde la mig 112 la desvinculación/reactivación viven en `PUT /:id/desvincular` y `/:id/reactivar` (causal + historial); `activo`/`fecha_desvinculacion` salieron de `allowedFields` y un guard en index.js los descarta. | Recargar la app (Ctrl+F5). Si un integrador usaba el PUT genérico, migrar a los endpoints dedicados. |
| `migrate-status.txt` dice FALLO pero el backend nuevo ya está arriba | El deploy (`scripts/cpanel-deploy-*.sh`) hace rsync → auto-migrate (NO fatal) → `tmp/restart.txt` incondicional: Passenger reinicia con el código nuevo sobre el esquema viejo hasta el reintento del cron. | Detener el QA. Leer `tmp/migrate-auto.log`. Forward-fix (nueva migración N+1; NUNCA editar una aplicada). El código que lee columnas/tablas nuevas debe degradar (`utils/schema.js` `existingCols`, o try/catch errno 1054/1146) — regla D-I del plan Gestiones. |
| Subida de documentos del trabajador → 500 `Cannot read properties of undefined (reading 'path')` | `documentos.routes.js` pasaba los argumentos cruzados a `documentoService.upload(trabajadorId, file, tipoDocumentoId, userId)` y leía `tipo_id` (el front manda `tipo_documento_id`). Corregido 2026-09-11 (B1) + `tests/documentos.test.js`. | Si reaparece: comparar la firma del service con la llamada de la ruta; el test fija el orden. |
| Datos bancarios/dirección de un trabajador visibles para un usuario de terreno | `GET /trabajadores/:id/quick-view` devolvía `SELECT t.*` con solo `auth`. Desde B1: gate `trabajadores.ver` OR `asistencia.ver` + allow-list `CAMPOS_TRABAJADOR_OPERATIVOS`. | Columnas operativas nuevas → agregarlas a la allow-list en `utils/sanitizeFinancialFields.js`; las sensibles quedan fuera solas. |
| Backends caídos con la página HTML de Passenger ("Web application could not be started") — en uno o ambos entornos | El proceso Node no logra ARRANCAR (no es un bug de endpoint): deps/node_modules/venv, .env, binario de Node o MySQL al boot. | Seguir el playbook de métodos de diagnóstico: **`docs/incidentes/2026-08-24_caida_backends.md`** (índice señal→método: forma del error, aislar código vs infra, mapa síntoma→etapa del boot, forense de restore, canal cron cuando el panel no ejecuta). |
| `errno 150 — Cannot add foreign key constraint` | Tabla referenciada no existe. Bootstrap saltó su migración. | Correr `npm run migrate:fix-prod` o equivalente. |
| `errno 1050 — Table already exists` | Migración no idempotente / se re-ejecutó. | Usar `CREATE TABLE IF NOT EXISTS`. Si es error del fix script: tolerado automáticamente. |
| `errno 1061 — Duplicate key name` | Índice ya creado previamente. | Usar `CREATE INDEX IF NOT EXISTS` o tolerar en fix script. |
| `Timeout (control socket)` en deploy | FTP-Deploy-Action escaneó directorio grande (logs/tmp/uploads). | Solución ya aplicada: usar `lftp mirror --only-newer` con excludes. Si reaparece: verificar que `tmp/` y `uploads/` sigan en la lista de exclusión del workflow. |
| Tests fallan con `row.fecha.toISOString is not a function` | Mock de DB no incluye `obra_id` o `fecha`, lookup key del batch pre-fetch no matchea. | Agregar `obra_id` y `fecha` al objeto del mock para que la key `"workerId_obraId_fecha"` funcione. |
| `Backend Tests CI` rojo en commits que **no tocan backend**, después de agregar un caso a un feature existente | `toThrow(/...literal.../)` en algún test quedó acoplado al mensaje exacto. Cuando se suma un 2.º caso al feature (ej: nuevo `tipo_flujo` válido), el mensaje pluraliza ("flujo" → "flujos") y el regex literal ya no matchea. El CI corre `npm test` completo en **cada** push a `develop`/`main` sin importar qué se tocó → frontends quedan en rojo por culpa ajena. | Hacer regex tolerante a las variaciones razonables del mensaje: `flujos?` (opcional `s`), `[^.]*` para frases descriptivas, anclar solo en el sustantivo único. Ejemplo real (`3f90a39`): `/solo permitidos en flujo de solicitud/` → `/solo permitidos en flujos? de solicitud/`. Regla: al escribir `toThrow(...)`, asumir que el mensaje **va a cambiar** y matchear solo lo distintivo. |
| `Deploy Staging/Prod to cPanel` **rojo** con `! [remote rejected] HEAD -> deploy-staging (cannot lock ref ...: is at X but expected Y)`, mientras OTRO run del mismo commit salió verde | Un solo `git push` llegó a GitHub como **dos eventos** → dos runs del mismo workflow para el mismo SHA (pasó con `afcbf20` el 2026-09-16: cuatro runs, dos de cada workflow). Los dos compilan lo mismo y pelean por publicar la rama de build; el segundo pierde la transacción de la ref. El `git push -f` **no** evita esto: el force salva el non-fast-forward, no la carrera (el servidor compara la ref contra el valor que vio al abrir el push). El deploy en sí no está roto: el ganador ya publicó el build. | Verificar el estado REAL antes de tocar nada: `git ls-remote origin deploy-staging` + `gh api repos/<owner>/<repo>/commits/deploy-staging --jq .commit.message` (debe decir `dist de <sha>`) y que el sitio sirva el bundle nuevo. Prevención aplicada (2026-09-16): `concurrency` en los DOS workflows de deploy, con la llave puesta en la **rama de destino** (`group: publicar-deploy-staging` / `publicar-deploy-prod`), no en `github.ref` — el recurso en disputa es la rama de build, así que un `workflow_dispatch` desde otra rama cae en el mismo grupo en vez de correr en paralelo. `cancel-in-progress: true`: el run más nuevo manda y el build superado nunca se publica. **No se puso en `Backend Tests CI`**: ahí cancelar cuesta veredictos (un push solo-docs dentro del minuto siguiente cancelaría los tests del commit de código, que quedaría sin check y nadie lo frena — no hay branch protection). Dos contrapartidas que hay que conocer: (1) queda un solo candidato a publicar, así que si ese run falla no se publica nada y el cron dirá "sin cambios" — hay que volver a empujar; (2) los runs cancelados salen en **gris** y **NO se deben re-ejecutar**: el paso de publicación es un `push -f` sin guarda y un re-run de un run viejo rebobina la rama de build a un dist anterior (el cron despliega por desigualdad, no por ancestría, y el propio `cpanel-deploy-*.sh` viaja en esa rama). |
| `npm run migrate` reporta **"No hay migraciones pendientes"** pero la API tira `Unknown column 'X' in 'SET'` justo en la columna que la última migración debía agregar | El runner confía en `schema_migrations`. Si esa tabla quedó con la migración nueva pre-registrada (snapshot de DB, import desde otra env, fix-prod corrido en exceso, o ejecución parcial anterior), el SQL nunca se ejecuta pero el archivo se considera "aplicado". Es una variante moderna del bootstrap-skip ya documentado en § 3.3 — la diferencia es que aquí afecta una migración nueva, no las históricas. | Crear un fix script idempotente para esa migración (patrón: `scripts/fix_<scope>.js`), que (a) ejecute el SQL tolerando `errno 1060 — Duplicate column name` o `errno 1050 — Table exists`, (b) verifique vía `information_schema` que el cambio quedó aplicado, (c) actualice `schema_migrations` con el `duration_ms` real. Exponerlo en `package.json` como `migrate:fix-<scope>`. Ejemplo real: `migrate:fix-bodega-responsable` (mig 060). |
| Correo (prueba/reporte) rechazado con **`550 No Such User Here`** | La **dirección destino no existe** como buzón. En cPanel, lols.cl está hospedado local → Exim intenta entrega LOCAL y rechaza cualquier `@lols.cl` sin cuenta/forwarder real. NO es MAIL_* ni SMTP (el rechazo ocurre en RCPT, ya autenticado). "Probarme a mí" (sin dirección tipeada) envía a **`req.user.email`** = tu email de LOGIN (`usuarios.email`), no a `email_corporativo`. | Usar una dirección entregable: tipear el email en el input de "Probarme a mí", o corregir el suscriptor/tu email de login a un buzón real (`alvarez@lols.cl`), o crear el buzón faltante en cPanel → Email Accounts. Diagnóstico: `npm run reporte-doctor -- --probe <email>` (envío real que expone el 550; `verify()` solo NO lo detecta). |
| Reporte Semanal RRHH: **faltas infladas** (ej. 952 faltas para ~200 trabajadores, patrón Lun-Vie) | El query filtraba `estados_asistencia.codigo = 'A'`, pero **`A` = "Asiste" (PRESENTE)**, no ausente. La falta injustificada real es **`codigo = 'F'`** (fuente de verdad: `asistencia.service.getAlertasFaltas`, dashboard Art.160, seed en `production_schema.sql`/mig 006). Contaba presencias como faltas. | Filtrar `es.codigo = 'F' AND es.activo = 1` en las queries de faltas (`faltasRows` + `faltasMesRows` de `reporteSemanal.service.js`). Regla: para "faltas" SIEMPRE usar `'F'`, nunca `'A'`. |
| Fechas del reporte/emails salen **en inglés** ("Mon Jun 22") | mysql2 devuelve columnas `DATE` como **objeto `Date`** (el typeCast de `db.js` solo castea `TINY(1)`→boolean, no fechas). `String(dateObj).slice(0,10)` = "Mon Jun 22", y `fmtFecha` lo pasa tal cual porque no matchea `YYYY-MM-DD`. | Normalizar con un helper `toYmd(v)` (`v instanceof Date ? ymd(v) : extraer /^\d{4}-\d{2}-\d{2}/`) ANTES de `fmtFecha`. Aplica a toda columna DATE cruda que se renderice. |
| App da 500 al arrancar | Passenger crasheó al iniciar `index.js`. | Revisar `/boveda/logs/app_YYYY-MM-DD.log` o `/boveda/startup_debug.log`. |
| **"Web application could not be started"** en `/api/*` justo después de GUARDAR la app en Setup Node.js App (frontend estático sigue 200); el panel responde **`No such application (or application not configured)`** a cualquier SAVE posterior | **Un SAVE en Setup Node.js App reescribe el registro del selector** (`~/.cl.selector/node-selector.json`) **y puede ROMPER el mapeo CageFS del intérprete**: `~/nodevenv/<app>/20/bin/` queda VACÍO (cambia el ctime, el mtime queda intacto — no se borró nada; se perdió un vínculo que solo root recrea). Sin binario, el panel valida la app ANTES de operar y rechaza incluso la operación que reconstruiría el venv → **bucle cerrado a nivel usuario** (`cloudlinux-selector` no existe en el cron, no hay Terminal). Verificado en la caída 2026-08-24 (ventana 14:42–14:47: ambas apps guardadas con 4 s de diferencia). OJO: la hipótesis inicial de que el SAVE escribía `server.js` al `.htaccess` resultó FALSA en esa caída (el `api/.htaccess` de staging nunca fue tocado) — pero la bomba sigue LATENTE: el registro de staging aún dice `"startup_file": "server.js"` y un SAVE exitoso futuro sí lo escribiría. | 1) **Ticket a hosting**: reconstruir desde root los venv (mencionar el mtime intacto/ctime del incidente para que no busquen un borrado que no ocurrió) y corregir `"startup_file"` a `index.js` en el registro del selector. 2) Mientras tanto, `heal_passenger` v4 (cron) hace **BYPASS a un node del sistema** (`/opt/alt/alt-nodejs*/root/usr/bin/node` o `/usr/local/bin/node`, ≥18) y enlaza `node_modules` a la lib del venv, que sobrevive intacta. 3) **REGLA: en esta cuenta NO usar SAVE para cambios menores** — editar la línea del `.htaccess` a mano logra lo mismo sin arriesgar el venv; SAVE solo para reconstruir el entorno de verdad, corrigiendo el campo startup a `index.js` en la misma sesión. **RESUELTO 2026-08-25 11:06 (staging 10:52):** el hosting reconstruyó el registro/vhost (ticket) y el cron reparó el resto solo — `heal_passenger` (bypass a node de sistema `/opt/alt/alt-nodejs20` + symlink + startup) y `heal-deps` (`npm ci` probe-driven; el venv tenía paquetes presentes-pero-CORRUPTOS que engañan checks de existencia — probar con `require()` real, no con `[ -d ]`). Ambos entornos quedaron sobre bypass: node de sistema + `node_modules` real, ya sin depender del venv. Cierre pendiente: retirar `diag_incidente` de `scripts/cpanel-deploy-*.sh` (publica estado interno en URL pública) y limpiar `.INVALIDO-20260824` / `~/backups-htaccess-20260824/` / markers. **`heal-deps` SE CONSERVA mientras dure el bypass**: con `node_modules` real (excluido del rsync) y el venv fuera del juego, es el ÚNICO canal de instalación de deps — un dep nuevo en `package.json` rompería la app sin él; se retira solo si se vuelve al modelo panel+venv. |
| App caída tras "recuperar" con el baile de versiones de Node (cambiar versión → SAVE → volver a 20), o tras cualquier SAVE que recree el venv: `Cannot find module 'express'` en `startup_debug.log`, o Passenger arranca un módulo vacío | Recrear el nodevenv **ROMPE el symlink `node_modules`** de la raíz de la app (`~/boveda/node_modules` → `~/nodevenv/<app>/20/lib/node_modules`); los paquetes suelen sobrevivir en la lib del venv. Variante traicionera (caída 2026-08-24): un `server.js` de **0 bytes** creado a mano "pasa" los checks de existencia pero exporta `{}` → Passenger sin app y sin error útil. | **Run NPM Install** (recrea el symlink; rápido si la lib está poblada) o esperar un tick del cron: `heal_passenger` recrea el symlink solo si la lib del venv tiene paquetes reales. Startup de 0 bytes: el heal lo trata como inexistente (`[ ! -s ]`) y fuerza `index.js`. Verificar: `/api/` → 401 JSON (nunca la página de Passenger). |
| `env-validator: variable faltante` al arrancar | Falta alguna variable en el `.env` del servidor. | SSH/FTP al servidor, editar `/boveda/.env`, añadir la variable faltante, reiniciar. |
| JWT inválido / login loop | Token de versión de rol desactualizado. | El usuario debe cerrar sesión, borrar `localStorage` (`sgdl_token`, `sgdl_user`), y volver a entrar. |
| Deploy FTP falla con `mirror: Fatal error: max-retries exceeded (Connection refused)` | El FTP de cPanel rechaza la **IP entrante** del runner de GitHub (baneo cPHulk anti-fuerza-bruta / firewall de IPs cloud). NO se arregla con reintentos — hammerear lo **empeora**. El código está bien (Backend Tests CI pasó). | **Staging ya migró a pull-side** (servidor hace `git pull`, inmune al baneo) — ver "Pull-side (staging)" arriba. **Prod** (aún FTP): si falla, re-ejecutar 1 vez (UI → "Re-run failed jobs"); si persiste, dejar pasar el baneo (cPHulk suele expirar en 15min–24h) o desbanear en cPanel → Security → cPHulk/IP Blocker. Para arreglar de raíz: migrar prod a pull-side. Stopgap inmediato: subir por **cPanel File Manager** (HTTPS, no afectado por el baneo FTP). |
| Imágenes 404 en producción (pero OK en local) | URLs de imagen sin prefijo `/api/`. cPanel proxy solo routea `/api/*` al Node.js. | Asegurarse de servir imagen URL como `/api/uploads/inventario/...`, no `/uploads/...` |
| Sticky header no se pega al scroll | Contenedor intermedio con `overflow-x-hidden` crea un scroll context incorrecto. | El scroll container **real** debe tener `flex-1 min-h-0 overflow-y-auto`. Sticky es relativo a su contenedor scroll más cercano. |
| `main` aparece **adelante** de `develop` tras un release (`git rev-list develop..main` > 0), o un merge develop→main parece "perder" un fix de producción | Hotfix aplicado **directo a `main`** (urgencia de prod, ej: `fix_prod_migrations.js` — commits `e77b263` / `aaed9a5`). El fix vive solo en `main`; `develop` nunca lo vio. Al mergear develop→main para el próximo release, el árbol de develop no contiene ese cambio, pero el merge **conserva** la versión de main (no la pierde). Lo que queda mal es `develop`, que sigue sin el hotfix. | **Re-sincronizar main→develop después de todo hotfix directo.** Verificar el alcance real (ignorando merges): `git rev-list --no-merges main ^develop` lista los commits que solo están en main. Antes de mergear, dry-run de conflictos: `git merge-tree --write-tree origin/develop origin/main` (exit 0 y sin la palabra `conflict` = limpio). Luego `git checkout develop && git merge origin/main`, push. Confirmación final: `git diff origin/main..develop` **vacío** = ambas ramas alineadas. Regla CLAUDE.md: nunca mergear a main sin pasar por develop+staging; el hotfix directo es la excepción de emergencia que **obliga** a este paso de re-sync. |
| `Unknown column 'X' in 'WHERE'` (u otro `Unknown column`) en runtime, justo después de un deploy — pero **local funciona** y el SQL "se ve bien" | **Deploy de código acoplado a una migración que no corrió en ese entorno.** Un commit agrega una columna (vía migración `NNN_*.sql`) y a la vez modifica servicios para filtrar/leer esa columna. El deploy sincroniza el **código** (lftp), pero **NO ejecuta migraciones** — son pasos separados. El entorno destino (staging o prod) queda con código nuevo contra esquema viejo. Caso real: `066_es_prueba_isolation.sql` añade `es_prueba`; varios servicios ya filtran por ella → `Unknown column 't.es_prueba'` hasta correr `migrate`. **⚠️ HISTÓRICO desde 2026-08-27:** el bloque `auto-migrate` del cron de deploy (§ 3.2) migra solo al detectar `.sql` nuevos, así que esta ventana ahora dura minutos, no días. | **Desde 2026-08-27 el deploy migra solo (§ 3.2)** — verificar en `https://<host>/migrate-status.txt`. Si dice `FALLO`, revisar `tmp/migrate-auto.log` del backend. Si dice "no hay migraciones pendientes" pero la columna sigue sin existir → es el bootstrap-skip (§ 3.3 / fila de abajo): usar un fix-script idempotente. Sigue vigente que **cada entorno migra por separado** (cada cron corre contra su BD) — pero ya no requiere acción manual. |
| Aparece un **`0` suelto** en la UI (junto a un nombre, RUT, badge, contador…) que no corresponde a ningún dato | Render condicional JSX `{valor && <Componente/>}` donde `valor` es el **número `0`**. React renderiza `false`/`null`/`undefined` como nada, pero imprime `0` (y `NaN`) como texto literal. Pasa típico con flags `BOOLEAN`/`TINYINT` de MySQL, que llegan como `0`/`1` (número), aunque el tipo TS diga `boolean`. Caso real: badge `{worker.es_prueba && <Badge/>}` con `es_prueba = 0` pintaba un `0` al lado del RUT en cada fila de Consultas y en la tabla de Obras. | Coercer a booleano real antes del `&&`: `{!!valor && <X/>}` o ternario `{valor ? <X/> : null}`. Regla general: **nunca uses un número crudo a la izquierda de `&&` en JSX.** Aplica a cualquier conteo (`{lista.length && ...}` → `{lista.length > 0 && ...}`) o flag numérico. |
| `npx tsc --noEmit` local pasa (exit 0) pero el **build de CI falla con errores TS** (`Deploy Staging` rojo con `error TS2339` etc.) | El `tsconfig.json` del frontend es **"solution style"**: solo tiene `references` (a `tsconfig.app.json` / `tsconfig.node.json`) y ningún archivo propio → `tsc --noEmit` sobre él **no chequea NADA** y siempre sale 0 (falso verde). El build real corre `tsc -b && vite build` (script `build`), que sí compila los proyectos referenciados y encuentra los errores. Caso real: `selectedEmpresa?.id` sobre un union con literal `'vendidos'` pasó el check local y reventó en CI. | Usar **`npx tsc -b`** (o `npm run build`) como type-check local pre-push — es lo mismo que corre CI. Nunca confiar en `tsc --noEmit` con tsconfig de solo-references. CLAUDE.md § Pre-Deploy Checks ya está corregido. |
| Un `<CrudTable>` lista bien pero **Eliminar/Editar dan `404`** (DevTools: `DELETE /api/.../<base>/<id>` apunta a una ruta inexistente, ej. `/usuarios/roles/list/3`) | `CrudTable` (`components/ui/CrudTable.tsx`) usa **un único prop `endpoint`** para todo: GET lista (`${endpoint}?...`) **y** mutaciones (`${endpoint}/${id}` en delete, `${endpoint}/export`). Si a `endpoint` le pasas un path que **no es el recurso REST base** —p.ej. un alias de solo-lista como `/usuarios/roles/list`— el GET funciona pero el DELETE arma `/usuarios/roles/list/3`, que no existe → 404. Caso real: tab Roles en Settings. | El `endpoint` del `CrudTable` debe ser **siempre el recurso REST base** (`/usuarios/roles`), no un alias de listado. El backend ya expone ahí `GET` (lista paginada), `POST`, `PUT/:id` y `DELETE/:id` vía `createCrudRoutes`. Los alias tipo `/roles/list` son solo para dropdowns. **Bonus soft-delete:** si el borrado es soft (`activo=0`), el `crudService` necesita `useSoftDelete: true` para que el listado filtre activos por defecto; sin eso el registro "borrado" sigue apareciendo y parece que no se eliminó. |
| Migración de permisos falla con **`errno 1452 — Cannot add or update a child row: a foreign key constraint fails`** al asignar un permiso a un rol, o el permiso nuevo "no aparece" en el modal de Roles | `permisos_rol_v2.permiso_clave` tiene **FK a `permisos_catalogo.clave`** (PK compuesta `(rol_id, permiso_clave)`). El catálogo se sincroniza en `migrate`/`maintenance` — NO en el boot del backend (`permisos.service.syncCatalogoEnArranque`), así que una migración que **solo** hace `INSERT INTO permisos_rol_v2` revienta si corre ANTES del deploy que trae la clave nueva en `permisos.config.js`. Al revés (deploy primero) funciona, pero deja el orden de operaciones acoplado a la suerte. | En la migración, **insertar primero en `permisos_catalogo`** (INSERT IGNORE — `clave` es UNIQUE) y después en `permisos_rol_v2`; así la migración es autosuficiente en cualquier orden. El arranque igual refresca nombre/descripción/orden desde el config, que sigue siendo la fuente de verdad. Ejemplo: `098_permisos_bombas_granulares.sql`. **Y después de correr migrate: los permisos viven en el JWT** → el usuario del rol afectado debe **cerrar sesión y volver a entrar** (un `UPDATE roles SET version` por SQL NO sirve: `version.service.js` cachea las versiones en memoria y solo las relee al reiniciar). |
| Hay que **renombrar una clave de permiso** (ej. `asistencia.sabados_extra.*` → `asistencia.actividades_sugeridas.*`, mig 116) | `permisos_rol_v2.permiso_clave` y `permisos_usuario_override.permiso_clave` tienen FK a `permisos_catalogo.clave` **ON DELETE CASCADE sin ON UPDATE** → un `UPDATE permisos_catalogo SET clave` falla, y un `DELETE` previo borra en cascada las marcas de los roles. Además las claves viajan congeladas en el JWT `p` (8h). | Orden fijo en la migración: `INSERT IGNORE permisos_catalogo` (nuevas) → `UPDATE IGNORE permisos_rol_v2` y `UPDATE IGNORE permisos_usuario_override` old→new → `DELETE FROM permisos_catalogo WHERE clave LIKE 'old.%'` → `UPDATE roles SET version = version + 1` (todos los roles: re-login general; el auto-migrate reinicia Passenger y `versionService` relee). Actualizar `permisos.config.js`, `permisosHierarchy.ts`, `checkPermission(...)` de las rutas y `hasPermission(...)` del frontend en el mismo commit. Precedente: `trabajadores.purgar → depurar` en `scripts/migrate.js`. |
| Tras limpiar un worktree de Claude en Windows, `npm test`/`tsc` fallan con **`Cannot find module 'jest'`** (o `axios-mock-adapter`, etc.) y `node_modules` del repo PRINCIPAL aparece **vacío** | Los worktrees usan **junctions NTFS** (`New-Item -ItemType Junction`) de `node_modules` apuntando al repo principal. `git worktree remove --force` suele fallar por file-locks de Windows y el fallback `rm -rf <worktree>` (Git Bash) **sigue la junction y borra el CONTENIDO del `node_modules` real**, no solo el link. Caso real (2026-08-07): cleanup del worktree `historico-solicitudes` vació `backend/node_modules` y `frontend/node_modules` del repo principal; se notó recién al crear el siguiente worktree. | **Orden de limpieza obligatorio: eliminar las junctions ANTES del `rm -rf`.** PowerShell: `(Get-Item "$wt\backend\node_modules").Delete()` (o `cmd /c rmdir "$wt\backend\node_modules"` — rmdir sobre junction borra solo el link) para backend y frontend, LUEGO `git worktree remove --force` + `rm -rf`. Recuperación si ya pasó: `npm ci` en backend/ y frontend/ del repo principal (lockfiles intactos). Verificación post-cleanup: `Test-Path <repo>\backend\node_modules\jest` debe seguir `True`. |
| `GET /api/<recurso>?page=1&limit=20` tira **500** `You have an error in your SQL syntax ... near ''20' OFFSET 0'` (o `'100'`) — pero **con los defaults SÍ funciona** | `page`/`limit` llegan de `req.query` como **STRING** y se bindean crudos en `LIMIT ? OFFSET ?`. mysql2 bindea el string literal (`LIMIT '20'`) y MariaDB lo rechaza. `offset` sobrevive porque `(page-1)*limit` lo coerce a número vía aritmética; `limit` queda string → el 500. No se dispara con los defaults numéricos del destructuring (`page = 1, limit = 20`), por eso la UI —que no manda `page`/`limit`— nunca lo notó; cualquier cliente/página que los pase por query rompe la lista entera. Detectado en QA rol bodeguero (staging). Caso real (`cf55f7e`): `transferencia.service.getAll` + `getMisSolicitudes`. | Castear a entero **antes** de armar el SQL. Helper compartido `utils/pagination.normalizePagination(query, defaultLimit, maxLimit)`: `Number(...)`, `Math.trunc`, clamp `limit` ∈ [1,200] y `page` ≥ 1, fallback al default si NaN/negativo. **Regla: todo `page`/`limit` de `req.query` se castea + clampa antes de tocar `LIMIT ? OFFSET ?` — nunca bindear el valor crudo.** Ya lo usan `transferencia`, `bomba-hormigon`, `discrepancia` y `factura-inventario` (fixes `cf55f7e` + `2df3afb`); `inventario.service` y `logs.routes` casteaban aparte desde antes. Test: `getAll({ page:'1', limit:'20' })` debe bindear **números**, no strings. |
| Botones del header global (Guardar/WhatsApp) **no reciben clicks** a ~950-1000px de viewport — se pintan bien, pero el click no dispara nada (`document.elementFromPoint` sobre el botón devuelve el `<p>` del título; `button.click()` programático SÍ funciona) | **Cadena `min-w-0` rota en el título inyectado del header.** El contenedor del título en `MainLayout` es `flex-1 min-w-0`, pero si la RAÍZ del título que inyecta la página vía `useSetPageHeader` es un flex item **sin `min-w-0`**, su `min-width: auto` = min-content → no encoge bajo el ancho de su texto. El bloque entero desborda el contenedor `flex-1` (sin clip) y el `<p>` con `truncate` queda **transparente encima** de los botones de acciones, robando el hit-testing. El `truncate` no opera porque el eslabón roto está más arriba en la cadena. Caso real (QA staging, `e50f4f3`): título de /asistencia (`AttendanceDailyTab`) pisaba Guardar/WhatsApp. | **Todo flex item entre el contenedor `flex-1 min-w-0` y el elemento con `truncate` necesita `min-w-0`** — es el análogo horizontal de la cadena `min-h-0` del § 7. Fix `e50f4f3`: `min-w-0` en la raíz del título de `AttendanceDailyTab`, `ActividadesSugeridasTab` y `useStandardHeader` (`PageHeader.tsx`), + `overflow-hidden` **defensivo** en el contenedor del título de `MainLayout` (ningún título futuro puede extenderse sobre las acciones aunque inyecte markup sin `min-w-0`). Diagnóstico rápido: `document.elementFromPoint(x, y)` sobre el centro del botón — si devuelve un nodo del título, es esta cadena. |
| **Token de descarga pública = escalada de privilegios (token confusion).** Un endpoint que emite un JWT "de descarga/link público" firmado con el **mismo `JWT_SECRET`** que los tokens de sesión, y que **firma `req.query` completo** sin whitelist, permite a un usuario con permiso mínimo pedir `?p=usuarios.crear&rol_id=<suyo>&rv=<suyo>` y recibir un JWT con permisos arbitrarios → usado como `Authorization: Bearer` autentica como sesión con esos permisos (24h). Caso real (QA asistencia, hallazgo P0): `asistencia.generatePublicReportToken` firmaba `req.query` entero; `middleware/auth.js` confiaba en `decoded.p`/`rol_id`/`rv` sin distinguir el tipo de token. | **Defensa en profundidad, sin secreto/env nuevos:** (1) **whitelist** — el emisor firma SÓLO los campos que el consumidor necesita (aquí los 8 de reporte), nunca `p`/`rol_id`/`rv`/`id`; por sí sola ya inutiliza el token como sesión (sin `rv` → `auth.js` da 401). (2) **claim de tipo** — firmar el token no-sesión con `typ:'public-report'`; el validador del consumidor exige ese `typ`, y `auth.js` (sesión) rechaza `if (decoded.typ && decoded.typ!=='session') → 401`. Añadir `typ:'session'` al login NO deslogea (tokens viejos sin `typ` se aceptan; los de descarga se rechazan como Bearer). Regla: **todo token firmado con `JWT_SECRET` que NO sea de sesión lleva su propio `typ` y el middleware de sesión lo rechaza; nunca firmar `req.query` crudo.** Tests: token con `p`/`rol_id` inyectados → payload NO los contiene; token de descarga como Bearer → 401. |
| cPanel → **Run JS script** muere con **`FileNotFoundError: ~/nodevenv/<app>/20/bin/npm`** (o "[object Object]") antes de ejecutar nada — no se puede correr `migrate` ni ningún script desde el panel | El **Selector de cPanel lanza TODOS los scripts con el npm del venv**, binario que el restore del hosting (2026-08-24) no devolvió. No es problema del código ni del `package.json`: el panel falla antes de leer nada. Un venv recreado a futuro puede arreglarlo, pero no depender de eso. | **No usar el panel para migrar: el cron de deploy migra solo** (bloque `auto-migrate` en `scripts/cpanel-deploy-*.sh`, § 3.2, desde 2026-08-27) — detecta `.sql` nuevos tras cada deploy, corre `node scripts/migrate.js` con el node del `.htaccess` (sin npm), reintenta cada 30 min si falla y publica el resultado en `https://<host>/migrate-status.txt`. Si se necesita un script arbitrario (no-migración), el patrón es el mismo: bloque temporal en el cron de deploy (ejemplos históricos: `heal-deps`, `migrate-once` `aee3aef`). |
| **Gate de dato financiero omitido en una ruta que reusa un generador compartido.** `asistencia.generarExcel(query, {incluirHorasExtra})` blanquea la columna Horas Extra según el permiso `asistencia.horas_extra.ver`, pero **el default era `true`** y las rutas que llamaban sin el 2º arg (link público `/d/:token`, `fiscalizacion/enviar-excel`) emitían el Excel con HE poblada — a un tercero anónimo por WhatsApp / email. | **El default de un generador con dato sensible debe ser FAIL-SAFE** (`incluirHorasExtra === true` explícito; ausencia = ocultar), para que cualquier ruta nueva que olvide el flag no filtre. Cada ruta HTTP pasa el flag EXPLÍCITO: link anónimo → `false` fijo (nunca datos de pago); rutas autenticadas → `(req.user?.p||[]).includes('asistencia.horas_extra.ver')`. Regla: dato de pago **nunca** viaja por un link público compartible. |
| **Permiso granular huérfano: la UI lo gatea pero ningún endpoint lo exige** (o al revés). Síntoma (a) el admin desmarca el permiso creyendo restringir, pero un `curl` directo al endpoint pasa igual (la restricción de la UI era cosmética); (b) un rol con el permiso granular pero sin el permiso "padre" ve la UI habilitada y recibe 403 del backend. Caso real (QA asistencia): `asistencia.periodo.crear` existía en catálogo + `permisosHierarchy` + lo gateaba la UI (`PeriodAssignModal`/`WorkerCalendarModal`), pero `POST /periodos` exigía `asistencia.guardar`. | **Front y back deben gatear el MISMO permiso por acción.** Al agregar un permiso granular al catálogo, conectar el `checkPermission()` del endpoint en el mismo commit (no confiar en que la UI "ya lo bloquea"). Fix: `POST /periodos` → `checkPermission('asistencia.periodo.crear')`. Auditar hermanos coherentes (`.ver`/`.eliminar` ya lo estaban). Grep de sanidad: por cada clave en `permisos.config.js`, `grep -r "'clave'" src/routes src/middleware` debe tener ≥1 uso. |
| **Permisos nuevos `trabajadores.solicitud.crear` / `trabajadores.solicitud.aprobar` (ficha de ingreso digital, 2026-09-07) no aparecen** en Configuración → Roles, o el usuario del rol no ve el botón "Nuevo ingreso" / la pestaña Solicitudes / el badge de Consultas, o la API responde 403 — y/o `GET /api/solicitudes-ingreso` tira `Table 'solicitudes_ingreso' doesn't exist` / `Unknown column 'fecha_nacimiento'` | La **migración 108** (`108_solicitudes_ingreso.sql`) no corrió en ese entorno, o corrió pero el rol aún no tiene las claves. La 108 hace tres cosas: 8 columnas nuevas en `trabajadores` (datos personales), tabla `solicitudes_ingreso` y el `INSERT IGNORE` en `permisos_catalogo` → `permisos_rol_v2` **solo para Super Admin (rol 1)**. El arranque del backend sincroniza el catálogo desde `permisos.config.js`, así que las claves pueden verse en el modal de Roles aunque la tabla no exista todavía — la UI "aparece" pero la API revienta. Y los permisos viven en el **JWT**: asignar la clave al rol no cambia nada hasta el siguiente login. | 1) Confirmar la migración: `https://<host>/migrate-status.txt` (auto-migrate del cron, § 3.2) debe decir `OK` con fecha posterior al deploy; si dice `FALLO`, leer `tmp/migrate-auto.log` del backend; si dice "sin pendientes" pero la tabla no existe → bootstrap-skip (§ 3.3, fix-script idempotente). 2) Configuración → Roles → asignar `solicitud.crear` a los roles de **terreno** (supervisores / prevencionistas) y `solicitud.aprobar` a los de **oficina**; ambos ya están en `permisosHierarchy.ts` (configuracion / Trabajadores). 3) **Re-login** de los usuarios afectados (regla general de permisos, fila 1452 más arriba). Recordar: el badge/contador solo se pide con `aprobar`; y una solicitud hecha sobre una obra `es_prueba=1` **no** aparece en lista ni badge sin `?incluir_prueba=true` (aislamiento § 18) — en QA staging usar una obra real o el flag. Reglas completas: `docs/reglas/rrhh-trabajadores.md` § Solicitudes de ingreso. |
| **`POST /api/trabajadores` con un RUT ya existente (activo o finiquitado)** — HISTÓRICO hasta 2026-09-07: en vez de un 409 podía **borrar EN DURO a los finiquitados** (`DELETE FROM trabajadores WHERE activo = 0`) y luego reintentar el INSERT; si el RUT duplicado era el de un **finiquitado**, el INSERT reintentado tenía éxito (201) y el registro histórico (fecha de desvinculación, ficha) desaparecía junto con TODOS los demás finiquitados sin filas dependientes; si alguno tenía asistencias/documentos, el DELETE fallaba entero y llegaba un error de FK en vez del 409 | El `create` del CRUD genérico (`crud.service.js`) tiene un **reciclaje ante `ER_DUP_ENTRY`** pensado para catálogos con `UNIQUE(nombre)` / `UNIQUE(razon_social)` (cargos, empresas…): busca la fila **inactiva homónima**, la borra y reintenta el INSERT (así "recrear" un cargo desactivado no choca con la UNIQUE). El `searchField` se elegía como `nombre` → `razon_social` → **`null`**, y con `null` la query perdía el `AND campo = ?`: para `trabajadores` (cuya UNIQUE es `rut` y no trae `nombre`) quedaba `SELECT id FROM trabajadores WHERE activo = 0 LIMIT 1` + `DELETE FROM trabajadores WHERE activo = 0` — borrado masivo de finiquitados como efecto colateral de un duplicado. Bug latente detectado en la exploración de la ficha de ingreso digital (plan 2026-09-07). | **Blindaje (2026-09-07):** el reciclaje corre **solo si hay `searchField`** (`if (searchField && ER_DUP_ENTRY)`); sin `nombre`/`razon_social` el error sigue al `errorHandler` → **409 "El registro ya existe (dato duplicado)"**, sin `SHOW COLUMNS` ni `DELETE`. El reciclaje por nombre de los catálogos sigue igual (acotado por `AND nombre = ?`). Regla: **el reciclaje es exclusivo de catálogos con UNIQUE por nombre; una tabla con otra UNIQUE (rut, patente, folio) nunca debe entrar** — si se agrega un CRUD nuevo con `UNIQUE` distinta, verificar que el body no traiga `nombre` por casualidad. Recontratar a un finiquitado = **reactivarlo** (`activo=1`, limpiar `fecha_desvinculacion`), no crearlo de nuevo; la ficha de ingreso digital bloquea el RUT de un finiquitado por lo mismo (`check-rut` mira activos e inactivos). Verificación en tests: `POST /api/trabajadores` con mock que lanza `ER_DUP_ENTRY` → 409 y **cero** queries `DELETE`; `POST /api/cargos` homónimo inactivo → sigue reciclando → 201. |
| **La app carga lenta en el celular; el JS (~650 KB) y el CSS (~190 KB) llegan SIN comprimir y sin `Cache-Control`** (`curl -sI -H 'Accept-Encoding: br' https://<host>/assets/index-*.js` no trae `Content-Encoding` ni caché). Detectado 2026-10-21 con un Android de pruebas. | El Apache del hosting **no comprime** (mod_deflate apagado) y no manda caché para `/assets`. El `.htaccess` de la raíz del docroot no se puede tocar (SPA y, en prod, Passenger), y el `rsync` del deploy excluía **todo** archivo llamado `.htaccess`, también uno dentro de `assets/`. | **Desde 2026-10-21:** (1) el build precomprime cada `.js/.css/.svg` de `dist/assets` a `.br` y `.gz` (plugin `precomprimir` en `frontend/vite.config.ts`, solo `node:zlib`). (2) `frontend/public/assets/.htaccess` sirve el `.br`/`.gz` a quien lo acepta (con `RemoveType` + `ForceType`: sin eso un `.js.br` sale como `application/x-brotli` y la app queda EN BLANCO) y pone `Cache-Control: public, max-age=31536000, immutable` (los nombres llevan hash). (3) `scripts/cpanel-deploy-*.sh`: `--include '/assets/.htaccess'` ANTES de `--exclude '.htaccess'` (rsync usa la primera regla que calza; la raíz sigue protegida). OJO: el primer deploy que trae el cambio del `.sh` corre todavía con el script viejo (el cron lo pre-carga), así que `assets/.htaccess` llega recién en el deploy SIGUIENTE. Verificar: `curl -sI -H 'Accept-Encoding: br' …/assets/index-*.js` → `Content-Encoding: br`, `Content-Type: text/javascript`, `Cache-Control … immutable`. Además: `Login` y el buzón de ideas se cargan aparte, y las librerías van en `vendor-*.js` (hash estable entre deploys → siguen en la caché del teléfono). |
| **Soporte → Errores: «write ECONNRESET» como «Falla del servidor»** (Mauricio en Soporte y Matías en Gestiones · trabajadores, prod 2026-12-01, una vez cada uno; repetir lo mismo funcionaba) | **Causa probable** (no confirmada con el «Detalle técnico»): la consulta salió por una conexión del pool que el hosting había cortado **de golpe** (RST, sin cierre ordenado) → `write ECONNRESET` → 500. Un cierre ordenado (`KILL` desde MySQL) mysql2 ya lo aguantaba: probado contra MySQL real, la consulta siguiente funciona. Además, con `maxIdle` igual a `connectionLimit` (el default de mysql2) el pool **nunca** cierra una conexión quieta: quedan horas expuestas. mysql2/promise solo copia `message`/`code`/`errno`/`sql…` a su error (no `syscall` ni `fatal`): «no alcanzó a salir» se reconoce por el mensaje `write …`. | **Desde 2026-12-02** (`backend/src/config/dbLineaCortada.js` + `db.js`): (1) Higiene: `maxIdle: límite − 1` + `idleTimeout: 60000` → la limpieza de mysql2 (cada 1 s) cierra las quietas de más de 60 s (no menos: cada cierre es una reconexión y el hosting compartido puede limitar conexiones por hora — si aparece el error MySQL **1226** `max_connections_per_hour`, subir `idleTimeout`). (2) La capa que importa: `query`/`execute` reintentan hasta 2 veces **solo si es seguro**: la consulta no salió (`write ECONNRESET`/`EPIPE`, conexión ya cerrada) → cualquier SQL; cortada **después** de enviarla → solo `SELECT`/`SHOW` (una escritura pudo quedar hecha). `getConnection` (transacciones) hace `ping` antes de entregar la conexión y descarta la cortada; dentro de una transacción no se reintenta. (3) Si igual falla, el error sale con `lineaCortada` y `errorHandler` responde **500** «Se cortó un momento la conexión con la base de datos (CÓDIGO). Intente de nuevo.» — o, si era una escritura cortada después de enviarla, «…justo al guardar (CÓDIGO). Revise si quedó guardado antes de repetirlo.» (500 y no 503 a propósito: con 503 el front lo manda a «Señal y lentitud» y Soporte dejaría de verlo). **Ojo scripts:** con `maxIdle` menor que el límite el reloj de limpieza mantiene vivo el proceso → todo script que use `config/db` debe terminar con `process.exit` o `pool.end()` (los del cron ya lo hacen). Prueba contra MySQL real: socket que falla al escribir (sin el arreglo da el mismo `write ECONNRESET`; con él se reintenta y responde), `KILL` de la conexión quieta, transacción tras el `KILL` y `getConnection` con la conexión libre cortada (la descarta y entrega otra). Tests: `tests/db_linea_cortada.test.js`, `tests/error_handler.test.js`. Si reaparece con el mensaje nuevo: la base de datos estuvo caída de verdad más de un instante; mirar el «Detalle técnico» (qué pedido falló). |
| **Una subida con `FormData` llega vacía al backend**: 400 `SITIO_WEB_SIN_PAQUETE` al importar el ZIP del sitio web, o `req.file` `undefined` / «no llegó la foto» en multer, aunque en el navegador el archivo se eligió bien. Detectado 2026-12-03 en el módulo sitio web (importar obras/textos, portadas, fotos del sitio). | `frontend/src/services/api.ts` crea la instancia de axios con el header por defecto `Content-Type: application/json`. Con ese header, el `transformRequest` de axios 1.x **convierte el `FormData` en JSON** (`formDataToJSON`): el archivo desaparece y multer no ve nada. No da error en el cliente. El QA anterior no lo vio porque armaba el POST multipart a mano, sin pasar por `api`. | Todo `api.post/put` con un `FormData` lleva `{ headers: { 'Content-Type': 'multipart/form-data' } }` (como `DocumentUploader`, `ItemInventarioForm`, `FotoPortada`/`SubirFoto`); el navegador agrega el `boundary` solo. Al revisar una subida nueva: buscar `new FormData` sin ese header. Para probarla, usar la pantalla real (o `api`), no un `fetch` armado a mano. |

---

## 7. Patrón de Layout Dinámico (Flex Chain)

Para que las páginas llenen el viewport y permitan sticky headers/footers sin alturas hardcodeadas:

```tsx
// MainLayout.tsx
<main className="h-screen flex flex-col">
  <header className="shrink-0">...</header>
  <motion.div className="flex-1 min-h-0 overflow-y-auto">
    {/* Pages go here */}
  </motion.div>
</main>

// Inventario.tsx (or any page)
<div className="flex flex-col flex-1 min-h-0 gap-4">
  <div className="sticky top-0 z-30 shrink-0">
    {/* Tab bar or toolbar */}
  </div>
  <motion.div className="flex-1 min-h-0 flex flex-col">
    {/* Content — fill remaining space */}
  </motion.div>
</div>

// Tables inside content
<div className="overflow-auto flex-1 min-h-0">
  <table>
    <thead className="sticky top-0 z-20">...</thead>
    <tbody>...</tbody>
    <tfoot className="sticky bottom-0 z-10">...</tfoot>
  </table>
</div>
```

**Clave:** Cada contenedor en la cadena tiene `flex flex-col` + `flex-1 min-h-0` (excepto shrink-0). Esto propaga altura dinámica desde viewport → página → tabla. Sin esto, sticky no funciona correctamente.

**Análogo horizontal (`min-w-0`):** la misma regla aplica en filas flex con texto `truncate` — cada flex item entre el contenedor `flex-1 min-w-0` y el elemento truncado necesita `min-w-0`, o el bloque desborda por encima de sus hermanos (ver fila "Botones del header global no reciben clicks" en § 6).

---

## 7.1 Estándar de Mensajes de Error (FieldError / FormError)

Para que el rojo de validación se vea **igual en toda la app**, hay dos componentes
estándar en `frontend/src/components/ui/`:

- **`<FieldError message={...} />`** — error de **campo inline** (texto rojo bajo el input).
  Estilo canónico: `text-xs text-destructive font-medium ml-0.5`. No renderiza nada si el
  mensaje es vacío. Acepta `icon` (variante carrito/fila) y `className` (ej. `pl-8`, `mt-1`).
  Lo consumen internamente `Input`, `Select`, `CurrencyInput`, `SearchableSelect` y
  `TimeStepperInput` → **cualquier form que use el prop `error` de esos componentes ya hereda
  el estándar** sin tocarlo.
- **`<FormError message={...} />`** — **banner** de error de acción/formulario persistente en
  página (no transitorio). Usa el token semántico `destructive`. Para errores de API
  transitorios usar `showApiError(err, fallback)` (toast), NO un banner.

**Regla de oro contra tooltips nativos del navegador:** los atributos HTML `min`/`max`/
`required`/`pattern` en `<input>`/`<select>` dentro de un `<form onSubmit>` disparan el globo
nativo (ej. *"El valor debe ser superior o igual a 0"*), que **no** queremos. Para evitarlo:

1. Agregar `noValidate` al `<form>` (desactiva TODA la validación nativa del navegador), y
2. Mover la regla a la validación de la app (reglas de `register()` en react-hook-form, o un
   handler en forms controlados) mostrando el mensaje con `<FieldError>`.
3. Se conservan `step="0.5"`/`step="any"` (UX de decimales/medias horas) y `maxLength` (topes benignos).

**Color:** usar siempre el token `destructive` (`text-destructive`, `border-destructive`,
`var(--destructive)` en estilos inline de react-select) — nunca hex sueltos (`#FF3B30`) ni
utilidades `red-*`, para respetar el tema claro/oscuro.

> Origen: auditoría de manejo de errores del frontend (46 hallazgos). Pendientes de menor
> prioridad (backlog): edición inline con `min`/`max` sin `<form>` (StockUbicacionTable,
> ResumenMensualTable, TransferenciaDetail, MovimientoForm) — no disparan tooltip, es solo
> limpieza de consistencia; y unificar todos los `catch` al helper `showApiError`.

---

## 8. Worktrees de Claude Code

Las sesiones usan worktrees en `.claude/worktrees/NOMBRE/`. Cada uno tiene una rama local que trackea `origin/develop`:

```bash
# Ver estado
git worktree list

# Dentro del worktree, push correcto:
git push origin claude/BRANCH:develop

# Para limpiar después (desde repo principal):
git worktree remove .claude/worktrees/NOMBRE
```

---

## 9. Proxy `/api` en cPanel

cPanel router solo routea rutas con prefijo `/api/` al Node.js. Todo lo demás va a carpetas static en `public_html/`.

**Implicación para uploads/archivos:**
- Ruta de upload: `/boveda/uploads/inventario/file.jpg`
- URL servida: `/api/uploads/inventario/file.jpg` (con prefijo `/api`)
- En el código: `imagen_url: '/api/uploads/inventario/...'`

Si se olvida el prefijo, la imagen retorna 404 en producción (aunque funciona en local con Node.js directo).

---

## 10. Checklist Pre-Deploy (Actualizado)

---

## 10.1. Deploy Especial — Ola 2 Fase 1 (Stock diferido al recibir)

**Cuándo aplica:** primer deploy que incluye la migración `036_stock_reconciliado_flag.sql` (cambio semántico: stock ahora se mueve al `recibir()`, no al `aprobar()`).

**Problema:** antes de este deploy, las transferencias en estado `aprobada` o `en_transito` ya descontaron stock del origen. El código nuevo asume lo contrario (régimen nuevo) y al recibirlas descontaría por segunda vez.

**Solución:** script idempotente `scripts/fix_stock_transferencias_aprobadas.js`. Corre UNA VEZ post-migrate en staging y producción.

### Orden de ejecución (staging y prod, por separado)

1. Esperar deploy completo (código nuevo en servidor + Passenger reiniciado).
2. cPanel → Setup Node.js App → Run JS script → `migrate` → Run. Aplica la migración 036; marca las transferencias `aprobada|en_transito` existentes con `stock_reconciliado=FALSE` (régimen viejo).
3. cPanel → Run JS script → `fix-stock-reconciliar` → Run. El script:
   - Busca transferencias con `stock_reconciliado=FALSE` y estado `aprobada|en_transito`.
   - Re-incrementa el stock del origen usando los splits de `transferencia_item_origenes` (fallback a `transferencia_items` si no hay splits).
   - Marca `stock_reconciliado=TRUE` al terminar.
4. A partir de ahora, al recibir esas transferencias el código nuevo descuenta origen correctamente → stock neto = correcto.

**Idempotencia:** correr el script dos veces es seguro. La segunda vez no encuentra filas (`stock_reconciliado` ya es TRUE en todas).

**Si se olvida correr el script antes del primer `recibir` post-deploy:** el stock origen quedará 0/clamped en esas filas. Revisar con `SELECT * FROM transferencias WHERE stock_reconciliado=FALSE` y ajustar manualmente.

---

## 11. Comandos de Emergencia

### Reiniciar la app manualmente
```bash
# Vía FTP (desde terminal local, reemplazar PASSWORD)
curl --ftp-create-dirs \
  -T /dev/null \
  -u "lolscl:PASSWORD" \
  "ftp://ftp.lols.cl/boveda/tmp/restart.txt"
```

### Ver logs en tiempo real (SSH si está disponible)
```bash
tail -f /boveda/logs/app_$(date +%Y-%m-%d).log
```

### Ver estado de migraciones aplicadas
Conectar a la DB y ejecutar:
```sql
SELECT name, applied_at, duration_ms FROM schema_migrations ORDER BY name;
```

### Rollback de un deploy fallido
Si el último commit rompe producción y no se puede arreglar rápido:
1. En GitHub → Actions → Deploy más reciente → re-run workflow del commit anterior. **O:**
2. Localmente: `git revert HEAD` → push a `main` → el workflow hace un nuevo deploy con el revert.

> **No hacer `git reset --hard` en `main`** — pierde historial y puede dejar el servidor en estado inconsistente si el deploy ya subió.

---

## 12. Checklist Pre-Deploy

Antes de hacer merge a `main`:

- [ ] La migración (si hay) es idempotente (`IF NOT EXISTS`, `INSERT IGNORE`)
- [ ] La migración tiene número correcto (N+1 del último archivo en `db/migrations/`)
- [ ] Si la migración tiene FKs, las tablas referenciadas ya existen en producción
- [ ] El branch `develop` fue mergeado y staging funciona
- [ ] Los tests pasan localmente: `cd backend && npm test`
- [ ] Si hay un script nuevo de infra: se agregó alias en `package.json`

---

## 12.1. Modelo de Borrado del Módulo Inventario (soft vs. hard delete)

Esta tabla resume **cómo se elimina cada entidad del módulo Inventario** y por qué. Documentado tras Auditoría Sprint 3 (Item 3.8) para evitar confusión entre devs nuevos.

| Tabla | Modo | Justificación |
|---|---|---|
| `items_inventario` | **Soft-delete** (`activo = 0`) | Un ítem que se desactiva puede tener historial de transferencias y discrepancias. Borrarlo duro rompe FKs y elimina trazabilidad. Las queries de listado filtran `WHERE activo = 1`. |
| `bodegas` | **Soft-delete** (`activa = 0`) | Igual que items: hay stock histórico y transferencias que las referencian como origen/destino. |
| `obras` | **Soft-delete** (`activa = 0`) | Las obras concentran descuentos, transferencias y stock activo. Borrado duro rompería pagos, despachos y reportes históricos. |
| `descuentos_obra` | **Hard-delete** (CASCADE FK) | El descuento es una propiedad relacional 1:1 con la obra. No tiene valor sin la obra → CASCADE en `obras` lo elimina. |
| `ubicaciones_stock` | **Hard-delete** (CASCADE FK) | El stock es un estado **vivo**, no histórico. Si una obra se borra (cosa que NO debería pasar — usamos soft-delete), el stock asociado tampoco tiene sentido. La trazabilidad de movimientos vive en `transferencias` y `transferencia_items`, no en este snapshot. |
| `transferencias` | **Soft-delete** (`activo = 1`) + estados `cancelada`/`rechazada` | Audit trail crítico (quién aprobó, quién recibió, qué se movió). Nunca se borran físicamente. |
| `transferencia_discrepancias` | **Hard-delete** (CASCADE FK) | Vinculadas estrictamente a la transferencia. Si la transferencia se desactivara, la discrepancia es inútil sin contexto. |

**Regla operativa:**
- Lo que tiene **valor histórico independiente** (ítems, bodegas, obras, transferencias) → soft-delete con flag `activo`/`activa`.
- Lo que es **estado momentáneo dependiente** (stock, descuentos, discrepancias) → hard-delete con CASCADE FK al padre.

**Implicancia para queries:**
- Toda lectura de listados de items, bodegas u obras debe filtrar `activo = 1` (o `activa = 1`).
- `ubicaciones_stock` y `descuentos_obra` no tienen esa columna porque siempre están vivos por construcción.

---

## 12.2. Lista de trabajadores en actividades sugeridas (antes "Sábados Extra")

**Qué es:** lista de trabajadores, por obra y **semana (lunes a viernes)**, asignados a actividades
sugeridas; se envía por WhatsApp y después se registra quién asistió. Aislado del flujo de asistencia
diaria — no toca `asistencias` ni los reportes. **Jefatura 2026-09-21:** sin referencia alguna a
"trabajos de los días sábados" → renombrado completo en la migración 116. **SIN horas (jefatura
2026-08-17):** solo asistió/no asistió + observación; `horas_default`/`horas_trabajadas` quedan muertas.

**Tablas (mig 038 + 040, renombradas en 116):**
- `actividades_sugeridas`: cabecera. 1 fila por `(obra_id, semana)` (`uniq_obra_semana`); `semana` =
  lunes de la semana (DATE). Estados `citada` (UI "Creada") / `realizada` / `cancelada`. Audit con
  `creado_por` y `actualizado_por`.
- `actividades_sugeridas_trabajadores`: detalle (`actividad_id`). `estado` ∈ {`citado`, `asistio`,
  `no_asistio`, `cancelado`} para soft delete con auditoría.

**Ruta y archivos:** `/api/actividades-sugeridas` (`routes/actividades-sugeridas.routes.js`,
`services/actividadesSugeridas.service.js`); frontend `components/attendance/actividades/*`,
`hooks/attendance/useActividadesSugeridas.ts`, `types/actividadesSugeridas.ts`, `utils/semanas.ts`.
Log de actividad: `log-config.js` clave `actividades-sugeridas` (label "Semana del dd-mm-YYYY").

**Permisos** (`permisos.config.js`, módulo Asistencia, órdenes 12-18):
`asistencia.actividades_sugeridas.ver`, `crear`, `editar`, `cancelar`, `registrar`, `enviar_whatsapp`,
`informe` (mig 117: resumen por cargo + Excel del informe; se da solo a quien prepara pagos).
La mig 116 repuntó las claves viejas `asistencia.sabados_extra.*` (INSERT nuevas → UPDATE
`permisos_rol_v2` + `permisos_usuario_override` → DELETE viejas) y subió `roles.version` en todos los
roles: **todos los usuarios deben volver a iniciar sesión** tras el deploy.

**Restricciones operativas:**
- 1 lista por `(obra, semana)`; 409 → la UI abre la existente.
- `semana` debe ser **lunes**; no anterior al lunes de la semana en curso; máx. 1 año adelante.
  No hay validación de feriados (se eliminó con el paso a semana).
- Trabajadores activos y no finiquitados; obra activa; 1..500 trabajadores.

**Cancelación (soft delete):** `UPDATE actividades_sugeridas SET estado='cancelada'` +
`UPDATE actividades_sugeridas_trabajadores SET estado='cancelado'` (no DELETE).

**Concurrencia:** las 4 transiciones (`crearLista`, `editarLista`, `registrarAsistencia`, `cancelar`)
usan `SELECT ... FOR UPDATE` dentro de transacción.

**Informe de asistencia (mig 117):**
- `GET /api/actividades-sugeridas/resumen-semana?semana=` → `{ semana, semana_label,
  semanas_disponibles, listas, obras, total_asistieron, por_cargo[] }` (gate `…ver`; sin `semana`
  usa la última con asistencia registrada).
- `GET /api/actividades-sugeridas/informe-excel?semana=` → xlsx de dos hojas ("Por cargo",
  "Por obra"), gate `…informe`. Solo listas `realizada` + filas `asistio`; excluye obras de prueba,
  incluye finalizadas.
- ⚠️ **Las rutas estáticas van declaradas ANTES de `GET /:id`** en
  `actividades-sugeridas.routes.js`; si se agregan abajo, Express las captura como `:id` y
  responden 400 "ID inválido". Hay test anti-drift.
- El `LIMIT` de `semanasConAsistencia` va interpolado (saneado a 1..52), no como placeholder:
  mysql2 lo bindea como string y MariaDB lo rechaza (§ 6).

**Excel de nómina:** el módulo no aparece en `generarExcel` (asistencia diaria).

**Migraciones relevantes:**
- `038_trabajo_extraordinario_sabado.sql` — tablas iniciales (nombres antiguos).
- `040_sabados_extra_audit_y_estado.sql` — `estado` en detalle, `actualizado_por`, permisos granulares.
- `116_actividades_sugeridas.sql` — RENAME de tablas/columnas/índices/FKs (guardas information_schema
  + PREPARE, primera migración con RENAME del repo), sábados históricos → lunes de su semana
  (`DATE_SUB(semana, INTERVAL WEEKDAY(semana) DAY)`), repunte de permisos, `roles.version + 1`.

**Errores comunes:**
- _"errno 150"_: FKs `INT` signed (no UNSIGNED) — `usuarios.id` usa INT signed.
- _"hooks order violation #310"_: nunca poner `useEffect`/`useMemo` después de `if (loading) return …`
  en los componentes del módulo.
- _409 sin razón obvia_: ya hay una lista activa para esa `(obra, semana)`.
- _"La semana debe indicarse por su lunes"_: el cliente mandó una fecha que no es lunes; el selector
  del form siempre manda el lunes (`opcionesSemanas`).

---

## 13. Dónde Está Qué

```
Boveda-LOLS/
├── .github/workflows/
│   ├── deploy-cpanel.yml          ← Deploy a producción (push a main)
│   └── deploy-cpanel-staging.yml  ← Deploy a staging (push a develop)
│
├── backend/
│   ├── db/migrations/             ← Archivos SQL numerados (001...NNN)
│   ├── scripts/
│   │   ├── migrate.js             ← Runner principal (npm run migrate)
│   │   ├── fix_prod_migrations.js ← Fix bootstrap incorrecto (npm run migrate:fix-prod)
│   │   └── maintenance.js         ← Tareas de mantenimiento legacy
│   ├── src/middleware/
│   │   └── env-validator.js       ← Valida vars de entorno al arrancar
│   ├── tests/
│   │   └── setupEnv.js            ← Setup de vars de entorno para Jest
│   └── package.json               ← Scripts npm (migrate, migrate:fix-prod, etc.)
│
├── docs/
│   ├── RUNBOOK.md                 ← Este documento (operaciones)
│   ├── TROUBLESHOOTING.md         ← Diagnóstico y resolución de errores
│   ├── DEUDA_TECNICA.md           ← Estado de deuda técnica y seguridad
│   ├── TESTING_OLA2_OLA3.md       ← Guía de testing del módulo inventario
│   ├── SESION_HANDOFF.md          ← Handoff entre sesiones
│   └── project-brief.md           ← Descripción del proyecto
│
├── CLAUDE.md                      ← Instrucciones para IAs
└── README.md                      ← Presentación del proyecto
```

---

## 14. Historial de Actividad (logs_actividad)

> Subsistema de auditoría automática. Refactorizado en abril 2026 (Sprints 1-4 — ver `ROADMAP_HISTORIAL_AUDITORIA.md`).

### 14.1 Qué es

Cada operación que **modifica datos** (POST, PUT, DELETE) y cada login generan una fila en `logs_actividad`. Se
revisan en la **sección «Historial»** del menú lateral (`/historial`, desde 2026-12-16; antes era una pestaña de
Configuración, que ahora solo enlaza a ella): filtrar, ver el detalle y descargar Excel.

Permiso requerido para ver/exportar: `sistema.logs.ver` (también decide si el menú muestra «Historial»; quien lo tenga
ve la sección aunque no vea Usuarios). La ruta no tiene guardia: la página revisa el permiso y el servidor también.

### 14.2 Cómo funciona el middleware

**Archivo:** `backend/src/middleware/logger.js`

Montado globalmente en `index.js` antes de las rutas. Para cada request:

1. Extrae `accion` del método HTTP (POST→CREATE, PUT→UPDATE, DELETE→DELETE).
2. Si es UPDATE: lee la fila ANTES en su tabla maestra (sólo módulos de la whitelist `validModulos`) para poder calcular el diff.
3. En `res.on('finish')` con status 2xx:
   - Calcula `detalle` JSON: para UPDATE compara antes vs nuevo y arma `{cambios, resumen}`. Para CREATE arma `{datos, resumen}`. Para DELETE arma `{resumen}`.
   - Llama `resolveEntidad(modulo, item_id, body)` → arma `{tipo, label}` legible.
   - **DELETE (2026-12-16):** la entidad se resuelve ANTES de `next()` (antes de borrar). En `finish` la fila ya no
     existe si el borrado es físico. Resumen: `Eliminado: <label> (#<id>)`; sin nombre, `Eliminado el registro #<id>`
     (antes `Eliminado recurso ID: 7`, que no decía qué se borró).
   - **UPDATE sin estado previo** (sub-acciones `/:id/aprobar`, `/:id/recibir`… o módulos fuera de `validModulos`):
     resumen = sub-acción legible (`SUBACCIONES_RUTA`: `recibir` → «Recepción») + lo que trae el body, o
     `Datos enviados: <campos>`. Nunca «Nuevo registro» (era el texto de CREATE y salía en ediciones).
   - INSERT a `logs_actividad` con todas las columnas.

**Idempotencia:** flag `res._activityLogged` previene doble logueo cuando hay streams o multer.

**Rutas excluidas:** `/health`, `/logs`, `/auth`, `/asistencias/bulk`, y cualquier URL que matchee `/(kpi|exportar|enviar|download)/i` (suelen ser POSTs de solo-lectura).
Además (2026-12-16): todo POST de la lista `POST_SOLO_LECTURA` de `auth.js` (hoy solo `POST /api/inventario/stock-por-items`,
**consulta** de stock que manda la lista de ids en el body; se guardaba como «Crear · Inventario · N ítems» cada vez que
alguien abría Inventario, ~1.500 filas falsas en producción) — y `/api/tutoriales-progreso` (qué tutorial vio cada uno;
no cambia datos del negocio).
**Un POST nuevo que solo lee va a `POST_SOLO_LECTURA`** (auth.js): así lo permite el «ver como» de solo lectura y el
Historial no lo registra, con una sola lista. Otro tipo de exclusión va acá con una regex anclada como las vecinas.

### 14.3 Tabla `logs_actividad`

```sql
id            INT AUTO_INCREMENT PRIMARY KEY
usuario_id    INT NULL                       -- FK a usuarios.id ON DELETE SET NULL
modulo        VARCHAR(50) NOT NULL           -- slug del módulo (trabajadores, obras, ...)
accion        ENUM('CREATE','UPDATE','DELETE','LOGIN','UPLOAD','EMAIL')
item_id       VARCHAR(50) NULL               -- id del recurso afectado
entidad_tipo  VARCHAR(40) NULL               -- ej: 'trabajador', 'obra' (migración 041)
entidad_label VARCHAR(160) NULL              -- ej: 'Juan Pérez', 'TRF-2026-001' (migración 041)
detalle       TEXT NULL                      -- JSON: {resumen, cambios?, datos?, type?}
ip            VARCHAR(45) NULL
user_agent    TEXT NULL
created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP

-- Índices:
idx_logs_created_at        (created_at)
idx_logs_modulo            (modulo)
idx_logs_usuario           (usuario_id)
idx_logs_modulo_created    (modulo, created_at)        -- migración 041
idx_logs_usuario_created   (usuario_id, created_at)    -- migración 041
idx_logs_accion            (accion)                    -- migración 041
idx_logs_entidad           (entidad_tipo, entidad_label) -- migración 041
```

### 14.4 ENTIDAD_RESOLVERS — agregar un módulo nuevo

**Archivo:** `backend/src/config/log-config.js`

Cuando creas un módulo nuevo (ej. `licencias-medicas`), agregar entrada para que sus logs muestren un label humano:

```js
ENTIDAD_RESOLVERS = {
  // ... módulos existentes
  'licencias-medicas': {
    tipo:      'licencia',                 // texto que va a entidad_tipo
    tabla:     'licencias_medicas',        // tabla maestra
    labelExpr: "CONCAT('Lic. ', folio)",   // expresión SQL para el label
    bodyKeys:  ['folio'],                  // campos del body para CREATE
  },
};
```

`labelExpr` es SQL embebido en `SELECT ${labelExpr} AS label FROM tabla WHERE id = ?`. Aceptan funciones como `CONCAT()`, `DATE_FORMAT()`, etc.,
y subconsultas correlacionadas con la tabla: `documentos` (2026-12-16) arma «<trabajador> · <tipo de documento>»
(`JUAN PÉREZ · Finiquito (Bóveda)`, la persona primero para que no se corte en la lista) con dos `(SELECT … WHERE x.id = documentos.<col>)`. La mig 173 completó con la
misma expresión las filas anteriores de `modulo = 'documentos'` (solo `entidad_tipo`/`entidad_label` vacías).

Los logs manuales (`logManualActivity`) también pasan por el resolver cuando el caller no manda `entidad_tipo`/`entidad_label`
en `extras`: por eso basta una entrada acá para que los eventos de un service (emitir/descargar documento) lleven nombre.

`bodyKeys` puede ser:
- string: nombre de campo a leer del body si es string no vacío.
- function: `(body) => string | null` para combinar campos (ej. `nombres + apellido_paterno`).

Si la resolución falla (módulo desconocido, error de DB, body vacío), el log se guarda con `entidad_label = NULL` y la UI muestra `item_id` como fallback. **El log nunca falla el request.**

### 14.5 Endpoints

| Endpoint | Método | Descripción |
|---|---|---|
| `/api/logs` | GET | Listado paginado con filtros (ver § 14.6) |
| `/api/logs/filtros` | GET | Datos para los dropdowns del panel |
| `/api/logs/resumen` | GET | Cifras de la franja de arriba con los mismos filtros: `{total, borrados, personas, top_usuarios[3]}` |
| `/api/logs/exportar` | GET | Filas en JSON para el Excel (tope 5.000; `{data, truncado, limite}`) |
| `/api/logs/export` | GET | CSV antiguo (sin uso en la pantalla desde 2026-12-16; se conserva) |

Todos requieren `sistema.logs.ver`.

### 14.6 Filtros del endpoint `/api/logs`

| Param | Tipo | Default | Descripción |
|---|---|---|---|
| `q` | string | — | Texto libre en `entidad_label OR detalle OR usuario.nombre` |
| `usuario_id` | int | — | Filtro exacto |
| `modulo` | string / CSV | — | Exacto, o varios slugs (`actividades-sugeridas,sabados-extra`) → `IN(...)`. El panel junta en una opción los slugs que se muestran con el mismo nombre |
| `accion` | CSV | — | `CREATE,UPDATE,DELETE` → `IN(...)`. Pseudo-valor **`DESCARGA`**: los UPDATE con `evento` de lectura (`EVENTOS_LECTURA`: descargado, impreso, solicitud descargada); `UPDATE` excluye esos. Así el chip «Editar» y el badge DESCARGAR cuentan lo mismo |
| `entidad_tipo` | string | — | Filtro exacto |
| `desde` / `hasta` | YYYY-MM-DD | — | Rango (inclusive en ambos extremos) |
| `incluir_logins` | bool | `false` | Si `false`, excluye `accion='LOGIN'` |
| `page` | int | `1` | Página actual |
| `limit` | int | `20` | Tope hard 200 |

Response:
```json
{ "data": [...], "total": 1234, "page": 1, "limit": 20, "total_pages": 62 }
```

**Filas ocultas siempre** (lista, conteo, resumen, Excel y CSV): `FILAS_OCULTAS_SQL` en `log-config.js`. Hoy: las consultas de stock
guardadas por error como `inventario · CREATE` con `{"datos":{"item_ids":…`. Decisión del dueño (2026-12-16): **ocultar,
no borrar** — siguen en `logs_actividad`. **Ojo:** va con `COALESCE(l.detalle, '')`: `NULL NOT LIKE …` es NULL y
ocultaba también las filas sin detalle. Lo mismo en `condEventos()` (busca `"evento":"x"` con LIKE, no `JSON_EXTRACT`:
hay filas antiguas cuyo `detalle` no es JSON).

### 14.7 Por qué los logins están ocultos por default

Decisión del audit (Phase 3). Cada login = 1 fila. Con 100 usuarios × 10 logins/día, los LOGIN ahogan los UPDATEs/DELETEs reales. El default es ocultarlos; el toggle "Incluir accesos" en el panel los muestra cuando se necesita auditar accesos.

Implementado en backend via `NOISY_ACCIONES` (en `log-config.js`) — la query agrega `AND l.accion NOT IN ('LOGIN')` cuando `incluir_logins != 'true'`.

### 14.8 Excel (y el CSV antiguo)

**La pantalla descarga Excel** (2026-12-16): pide `GET /api/logs/exportar?{mismos filtros}` (JSON, tope **5.000** filas;
si hay más, `truncado: true` y el Excel lo avisa en el subtítulo) y arma el libro en el navegador con
`components/historial/excelHistorial.ts` (import dinámico: exceljs pesa ~900 kB). Columnas legibles con los mismos
textos que la pantalla: Fecha · Hora (hora local) · Quién · Qué hizo · Sobre qué · Tipo · Módulo · Resumen · N° registro.
Archivo `Historial_YYYY-MM-DD.xlsx`.

El CSV antiguo sigue en `GET /api/logs/export?{mismos filtros}` (sin uso en la pantalla):
- Stream row-por-row → no carga todo en memoria.
- BOM UTF-8 al inicio para que Excel ES detecte encoding.
- Tope hard **50.000 filas** para evitar dump accidental.
- Header: Fecha · Usuario · Módulo · Acción · Tipo entidad · Entidad · Resumen · IP · Item ID.
- Helper `csvCell()` escapa comillas (`"` → `""`) y envuelve si hay coma, `;` o newline.

Nombre del archivo: `historial_YYYY-MM-DD.csv`.

### 14.9 Cómo se muestra cada registro (frontend)

`frontend/src/pages/Historial.tsx` → `components/historial/` (`HistorialActividad.tsx` pantalla, `FilaRegistro.tsx`
card, `RegistroDetalle.tsx` detalle por tipo, `PanelFiltrosHistorial.tsx`, `BarraResumen.tsx`, `useHistorial.ts` datos,
`historialFiltros.ts` filtros/chips con test) + textos en `frontend/src/utils/historialRegistro.ts` (funciones puras,
con test).

**Pantalla con el lenguaje de Gestiones** (2026-12-16, pedido del dueño: «que se parezca a la Bóveda de ahora» y «pinchar
cualquier parte de la card»):
- **Toda la card abre el detalle** (botón estirado sobre la card; persona, módulo y lupa quedan encima y filtran).
- **Maestro-detalle** (≥1280 px, ajuste del dueño el mismo día: «la lista cortita para mirar rápido, el detalle más
  grande»): columna izquierda angosta (`clamp(440px, 34%, 560px)`) con la barra, las cifras y la lista; el detalle a la
  derecha, a todo el alto y con el resto del ancho. Al llegar una lista nueva se abre solo su primer registro (una vez
  por consulta: si lo cierras, no vuelve hasta cambiar los filtros; `cargadoDe` en `useHistorial` evita abrir uno de la
  lista vieja). Debajo de 1280 px, hoja de abajo (celular) o ventana. «3 de 120», ↑/↓ (o j/k) y Anterior/Siguiente;
  al pasar el último cargado pide la página siguiente. Debajo del detalle: «Todo lo que hizo X», «Todo sobre Y»,
  «Todo en Módulo».
- **Atajos de un clic:** Hoy, 7 días, 30 días, Borrados, Lo que hice yo. **Chips** de cada filtro activo con ×.
- **Franja de resumen** (`/logs/resumen`): total del período, Borrados (clic = filtrar), personas y los 3 más activos
  (clic = filtrar por esa persona).
- Lista de 30 en 30 con «Cargar más» (no paginada), agrupada por día.

Rediseño anterior (misma fecha), que sigue vigente:

- **Verbo real:** `accion` es un ENUM cerrado (una descarga se guarda como UPDATE). `describirAccion()` lee
  `detalle.evento` (`documento_descargado` → DESCARGAR/«Descargó», en gris porque no cambió nada;
  `trabajador_desvinculado` → DESVINCULAR…). **Evento nuevo en un service ⇒ sumarlo a `POR_EVENTO`.**
- **Lista agrupada por día** («Hoy · miércoles 16 de diciembre», «Ayer · …»); la card lleva la hora, el verbo, la
  entidad en negrita, quién y el módulo. **La lupa** de la card → busca el nombre de la entidad (texto libre: encuentra lo
  registrado con ese texto; en logs antiguos un mismo trabajador puede figurar con el nombre en otro orden). Clic en el
  resto de la card → abre el detalle.
- **Detalle con cabecera única** para todos los tipos: qué (badge), sobre qué (entidad y tipo), quién y **cuándo**
  (fecha y hora completas; antes el modal no las mostraba). Debajo, lo propio del tipo (cambios campo a campo, lista de
  asistencia o campos legibles). Al pie, en gris: n° de registro, ids internos (`Trabajador #640`), códigos (`DAS`),
  IP y equipo (`Chrome · Windows`). Las claves internas (`evento`, `type`) nunca se muestran.
- **Textos legados** se traducen al mostrar (no se reescriben filas): `Eliminado recurso ID: 7` → `Eliminado: <nombre> (#7)`;
  «Nuevo registro» en un UPDATE → `Datos enviados: <campos>` (sin estado previo no se sabe si cambió).
- **Filtros en español:** módulos con nombre (y slugs duplicados juntos), «Sobre qué» con tipos legibles, chips de acción
  Crear/Editar/Descargar/Borrar/Subir/Correo (y «Incluir inicios de sesión» aparte). Nombres de módulo: `moduloLabels` en `logNormalizer.ts`; de tipo: `TIPOS_ENTIDAD`.

### 14.10 Errores comunes

| Síntoma | Causa | Fix |
|---|---|---|
| Logs duplicados para una sola acción | Otro middleware o el route handler también llamó `logManualActivity` | Verificar `res._activityLogged` flag o quitar el log manual redundante |
| `entidad_label` siempre NULL para un módulo X | Módulo no está en `ENTIDAD_RESOLVERS` | Agregar entrada en `log-config.js` (ver § 14.4) |
| Aparecen «Crear · <módulo>» que nadie creó | Un POST de solo lectura (consulta con lista en el body) pasa por el logger global | Excluirlo en `logger.js` (regex anclada) y, si ya dejó filas, ocultarlas en `FILAS_OCULTAS_SQL` |
| Una descarga/impresión sale como «Editar» | El service la guarda con `accion='UPDATE'` y un `evento` que el panel no conoce | Sumar el `evento` a `POR_EVENTO` en `historialRegistro.ts` |
| Bulk asistencia no aparece en el panel | Está bien — usa `modulo='asistencias'` y `item_id='obra_X'`, formato JSON `{type:'bulk_asistencia', ...}` | El resolver `BulkAsistenciaViewer` del panel lo renderiza al abrir el modal |
| Export CSV con tildes rotas en Excel | Excel ES no detectó UTF-8 sin BOM | El backend ya emite BOM (`﻿`); si reaparece, verificar que `Content-Type` incluya `charset=utf-8` |
| Filtro por fecha no encuentra logs del mismo día | El backend agrega `00:00:00` a `desde` y `23:59:59` a `hasta`, pero si la zona horaria del cliente difiere de la del server, los rangos pueden quedar corridos | Pasar fechas en zona horaria del server (Chile) o aumentar el rango ±1 día |

### 14.11 Cómo agregar un nuevo `accion` ENUM

Si necesitas un tipo de acción nuevo (ej. `EXPORT`, `APPROVAL`):

1. Crear migración nueva (`042_*.sql`) con `ALTER TABLE logs_actividad MODIFY COLUMN accion ENUM('CREATE','UPDATE','DELETE','LOGIN','UPLOAD','EMAIL','EXPORT','APPROVAL') NOT NULL`.
2. Llamar `logManualActivity(userId, modulo, 'EXPORT', itemId, detalle, req)` desde el código que dispara la acción.
3. Agregar el badge color en `frontend/src/components/settings/ActivityLogsPanel.tsx → getActionDisplay()`.
4. Si querés que sea visible por default sin toggle, NO añadirla a `NOISY_ACCIONES` en `log-config.js`.

---

## 15. Permisos Financieros ($)

> Decisión jefatura mayo-26: sólo personal autorizado debe ver información
> relacionada con dinero. Implementado en migración 043 + módulo `Financiero`
> del catálogo de permisos. Política **deny-by-default**: sólo Super Admin
> recibe estos permisos automáticamente; admin asigna manualmente al resto
> vía la matriz de roles (Configuración › Roles, ajuste fino de la celda) o
> `PermisosUsuarioPanel` (Overrides).

### 15.1 Lista de permisos $

| Clave | Qué gatea |
|---|---|
| `inventario.costos.ver` | Columnas `valor_compra`, `valor_arriendo`, `valor_arriendo_override` en items y ubicaciones |
| `inventario.costos.editar` | Edición de los campos $ anteriores (PUT bulk + form) |
| `inventario.facturas.ver` | Endpoint `GET /api/facturas-inventario` y la pestaña Facturas en UI |
| `inventario.facturas.gestionar` | Crear y anular facturas con precios |
| `inventario.bombas.ver_costos` | Campo `costo` de `RegistroBombaHormigon` + StatCard "Costo Total" |
| `inventario.descuentos.gestionar` | Endpoint `PUT /api/inventario/descuento/obra/:obraId` |
| `inventario.resumen.ver_valores` | `valor_bruto`, `valor_neto`, `subtotal_bruto`, KPI "Valor obras", ranking "Top Obras" |
| `asistencia.horas_extra.ver` | Inputs HE en daily tab + columnas HE en export Excel (quedan vacías sin permiso) |
| `trabajadores.financiero.ver` | (Preventivo) Sueldo base, anticipo, descuento, bono, gratificación, valor hora |
| `trabajadores.financiero.editar` | (Preventivo) Edición de los campos $ del trabajador |

### 15.2 Guía operacional rápida — quién necesita qué

| Permiso | Rol/usuario sugerido |
|---|---|
| `inventario.costos.ver/editar` | Compras, Operaciones senior, Finanzas |
| `inventario.facturas.ver/gestionar` | Finanzas, Tesorería |
| `inventario.bombas.ver_costos` | Operaciones, Compras |
| `inventario.descuentos.gestionar` | Operaciones senior, Finanzas |
| `inventario.resumen.ver_valores` | Gerencia, Operaciones senior |
| `asistencia.horas_extra.ver` | RRHH, Finanzas |
| `trabajadores.financiero.*` | RRHH (cuando se agreguen los campos) |

### 15.3 Cómo asignar a un rol o usuario

**Rol entero** (todos los usuarios con ese rol heredan):
1. Configuración → Usuarios y Roles → editar rol → checkboxes en sección "Datos Financieros".
2. `POST /api/usuarios/roles/:id/permisos` actualiza `permisos_rol_v2`.

**Usuario individual** (override sobre el rol):
1. Configuración → Usuarios → ⋯ → "Permisos Personalizados".
2. Para cada permiso $ elegir Conceder (override grant), Defecto (hereda del rol) o Denegar (override deny).
3. `POST /api/usuarios/user-overrides/:id` actualiza `permisos_usuario_override`.

Tras guardar, el usuario destino verá sus permisos nuevos en su siguiente login (bump automático de `roles.version`).

### 15.4 Defensa en profundidad

| Capa | Implementación |
|---|---|
| Backend | `backend/src/utils/sanitizeFinancialFields.js` — omite campos $ del JSON. Routes usan `sanitizeItemsCosto`, `sanitizeResumenInventario`, `sanitizeRegistroBomba`. PUT/POST gatean con `guardEditCostos` o `checkPermission('inventario.costos.editar')`. |
| Frontend | `useAuth().hasPermission('inventario.costos.ver')` esconde columnas/secciones. Layout responde (grids de 3→1 col cuando se ocultan ambos $). |

Aun si un atacante interceptara el JSON crudo desde DevTools, **no vería los valores monetarios** — el backend nunca los emite.

### 15.5 Agregar un permiso $ nuevo a futuro

1. Añadir entrada en `backend/src/config/permisos.config.js` con `'Financiero'` como módulo (5to argumento = orden visual).
2. Agregar la clave también al array `PERMISOS_FINANCIEROS` del mismo archivo.
3. Crear migración `NNN_permiso_X.sql` con dos `INSERT IGNORE`: uno en `permisos_catalogo`, otro en `permisos_rol_v2` (rol_id=1). Bump `roles.version`.
4. Backend: agregar wrapper en `sanitizeFinancialFields.js` que omita el campo nuevo. Usar en el route correspondiente.
5. Frontend: import `useAuth`, gate el componente con `hasPermission('nuevo.permiso')`.
6. Documentar aquí (15.1 y 15.2).

### 15.6 Migración 043 — operación en producción

Cuando hagas merge a `main` por primera vez con este sprint:

1. cPanel → Setup Node.js App → Run JS script → `migrate`.
2. La migración 043 es idempotente — segura para re-ejecutar.
3. Resultado esperado: las 10 claves en `permisos_catalogo`, las 10 asignaciones en `permisos_rol_v2` para rol_id=1, y `roles.version` incrementado (Super Admin se desloguea automáticamente en próximo request — debe re-loguear).

---

## § 16. Permisos Granulares de Transferencias + SoD

**Contexto:** hasta mayo 2026 el flujo de transferencias (solicitar → aprobar → despachar → recibir) corría bajo 3 permisos genéricos (`inventario.crear`, `inventario.aprobar`, `inventario.editar`). Esto permitía que un mismo usuario solicite y apruebe la misma transferencia (sin Segregation of Duties). Migración 046 introduce 9 permisos atómicos + SoD enforcement en backend.

### 16.1 Los 9 permisos nuevos

| Clave | Qué gatea | Sensible |
|---|---|---|
| `inventario.transferencias.solicitar` | POST `/transferencias`, `/devolucion`, `/intra-obra`, `/:id/crear-faltante` | — |
| `inventario.transferencias.aprobar` | PUT `/:id/aprobar`, `/:id/rechazar`, GET `/pendientes`, GET/PUT `/discrepancias*` | — |
| `inventario.transferencias.recibir` | PUT `/:id/recibir`, `/:id/rechazar-recepcion` | — |
| `inventario.transferencias.cancelar` | PUT `/:id/cancelar` (terceros). Solicitante puede cancelar propia sin permiso. | — |
| `inventario.transferencias.push_directo` | POST `/push-directo` (bodega → obra sin aprobación, consolida 3 roles) | ⚠️ Crítico |
| `inventario.transferencias.intra_bodega` | POST `/intra-bodega` (bodega → bodega instantáneo, consolida 4 roles) | ⚠️ Crítico |
| `inventario.transferencias.orden_gerencia` | POST `/orden-gerencia` (PM bypasa aprobación, consolida 3 roles) | ⚠️ Crítico |
| `inventario.transferencias.sod_bypass` | Permite acciones consecutivas en flujo normal (obras unipersonales / emergencias) | ⚠️ Crítico |

### 16.2 Política SoD (Segregation of Duties)

Backend rechaza con **403** si la misma identidad intenta dos roles consecutivos sobre la misma transferencia:

- `aprobar()` rechaza si `solicitante_id === aprobadorId`
- `recibir()` rechaza si la transferencia está `aprobada` y `aprobador_id === receptorId`
- (`despachar` y la regla del transportista se retiraron el 2026-12-02, mig 167/168)

Override: el permiso `inventario.transferencias.sod_bypass` desactiva las validaciones SoD para ese usuario. **Auditoría obligatoria:** cada uso queda en `logs_actividad` con actor + timestamp.

### 16.3 Flujos especiales (sin SoD aplicado)

`push_directo`, `intra_bodega`, `orden_gerencia` están diseñados para consolidar roles en una sola persona. Su permiso individual ya implica la autoridad — no se aplica SoD adicional. Mantener restringidos a roles con responsabilidad operacional.

### 16.4 Migración 046 — operación en producción

```
cPanel → Setup Node.js App → Run JS script → `migrate`
```

La migración asigna los 9 permisos sólo al **Super Admin (rol_id=1)**. Idempotente — segura para re-ejecutar.

### 16.5 Reasignación manual post-deploy

Por decisión de jefatura, los roles existentes NO heredan automáticamente los nuevos permisos. Admin debe ir a **Configuración → Roles** y reasignar según esta matriz sugerida:

| Rol legacy | Permisos nuevos recomendados |
|---|---|
| En Terreno | `transferencias.solicitar`, `transferencias.recibir` |
| Bodeguero | `transferencias.recibir`, `transferencias.cancelar`, `transferencias.intra_bodega` |
| Jefe Obra | `transferencias.solicitar`, `transferencias.aprobar`, `transferencias.cancelar` |
| Gerencia / PM | `transferencias.aprobar`, `transferencias.orden_gerencia`, `transferencias.sod_bypass` (sólo si crítico) |
| Operaciones | todos los `transferencias.*` salvo `sod_bypass` |

Mientras no se reasignen, **los usuarios de esos roles no podrán ejecutar acciones de transferencias** (default deny). Hacerlo inmediatamente después del deploy minimiza la ventana de impacto operacional.

> ⚠️ **Desde la mig 133 (2026-10-23) esta matriz ya NO vale para `transferencias.aprobar`:** por decisión del dueño solo lo tienen Leonardo López (permiso propio) y el Super Administrador; ningún rol lo trae. No volver a darlo a un rol sin preguntar a Marcos. Ver `docs/reglas/seguridad-rbac.md` § Roles.

### 16.6 Audit log de SoD bypass

Toda acción ejecutada con `sod_bypass` queda en `logs_actividad`. Revisar periódicamente:

```sql
SELECT la.fecha, u.nombre, la.accion, la.detalle
FROM logs_actividad la
JOIN usuarios u ON la.usuario_id = u.id
WHERE la.detalle LIKE '%transferencias%' AND la.detalle LIKE '%sod_bypass%'
ORDER BY la.fecha DESC LIMIT 50;
```

### 16.7 Frontend: identity gates + banner SoD

`TransferenciaDetail.tsx` esconde los botones de acción cuando el usuario tiene rol previo en la TRF (solicitante intentando aprobar, etc.). Un banner amber explica al usuario por qué no aparece el botón ("tú creaste esta solicitud — otro usuario debe aprobarla"). El backend es la fuente de verdad — la UI sólo evita confusión.

`NewMovimientoModal.tsx` filtra los flujos visibles por permiso individual. Si el user no tiene ninguno, muestra mensaje "No tienes permisos para crear movimientos".

`TransferenciasList.tsx` oculta el chip "Discrepancias" si el user no es aprobador.

---

## 17. Recepción Parcial de Transferencias (migración 048)

**Caso de uso:** una transferencia aprobada requiere varios viajes para entregar todos los ítems (capacidad del camión, distancia entre obras). El receptor elige al confirmar la llegada de un cargamento:
- **Recepción Parcial** → registra lo que llegó en este viaje, deja la TRF en estado `recepcion_parcial`, espera próximos viajes. Sin discrepancia.
- **Recepción Total** → cierra la TRF (estado `recibida`). Cualquier gap entre `cantidad_enviada` y `cantidad_recibida` acumulada se registra como discrepancia (merma o sobrante).

### 17.1 Modelo de datos

Migración 048 introduce:
- `transferencias.estado` ENUM agrega `'recepcion_parcial'` entre `en_transito` y `recibida`.
- `transferencia_recepciones` — header por evento de recepción (`receptor_id`, `fecha_recepcion`, `tipo`, `observacion`).
- `transferencia_recepcion_items` — qué llegó en cada evento (`recepcion_id`, `transferencia_item_id`, `cantidad_recibida`).
- `transferencia_item_origenes.cantidad_decrementada` — tracking FIFO para parciales sucesivos en multi-origen.

### 17.2 Reglas de stock

- **Régimen nuevo** (`stock_reconciliado = TRUE`): cada parcial decrementa origen + incrementa destino SOLO por la cantidad de ese viaje. Origen consume splits en orden FIFO (id ASC) via `cantidad_decrementada` por split.
- **Régimen legacy** (`stock_reconciliado = FALSE`): origen ya se descontó al aprobar (FULL). Cada parcial solo incrementa destino. Discrepancia se calcula igual en recepción total.

### 17.3 Estado machine

| Desde | Acción | Destino |
|---|---|---|
| `en_transito` o `aprobada` | `recibir(..., 'parcial')` | `recepcion_parcial` |
| `en_transito` o `aprobada` | `recibir(..., 'total')` | `recibida` |
| `recepcion_parcial` | `recibir(..., 'parcial')` | `recepcion_parcial` |
| `recepcion_parcial` | `recibir(..., 'total')` | `recibida` |

### 17.4 Validaciones

- **Over-receive en parcial**: `cantidad_recibida_acumulada + este_viaje > cantidad_enviada` → 400. El receptor debe usar "Recepción Total" si quiere recibir excedente (que se loguea como sobrante).
- **SoD**: validado en CADA evento de recepción (si está aprobada, receptor ≠ aprobador). Bypass via `inventario.transferencias.sod_bypass`.
- **Rechazar Recepción** solo permitido en `en_transito` (no en `recepcion_parcial`). Si el receptor ya movió stock parcial y quiere "abortar", debe cerrar con "Recepción Total" con cantidad=0 en los pendientes — eso genera discrepancia por lo no llegado.

### 17.5 Header `receptor_id` / `recibido_por` / `fecha_recepcion`

Solo se setea en la recepción TOTAL (el cierre). En parciales sucesivos cada evento se audita en `transferencia_recepciones` con su propio receptor — útil cuando bodegueros distintos reciben viajes distintos.

### 17.6 UI Frontend

`TransferenciaDetail.tsx`:
- Estado `recepcion_parcial` muestra badge "Recibiendo Parcial" (color púrpura, icono `PackageOpen`).
- Botón principal: "Registrar Recepción" (o "Registrar Nuevo Viaje" si ya hay parciales).
- Form de recepción muestra por ítem 3 columnas: Enviada / Recibida previa / Pendiente. Input "este viaje" defaults al pendiente. Quick-fill "todo" setea al pendiente. Validación visual si excede pendiente.
- Dos botones de confirmación: "Recepción Parcial" (púrpura, deshabilitado si over-receive) + "Recepción Total" (verde, siempre habilitado).
- Sección desplegable "Historial de recepciones" — se renderiza si hay eventos. Lista cada uno con fecha, receptor, items + cantidades.

`useTransferencias.ts`: firma `recibir(id, items, tipo)` con `tipo: 'parcial' | 'total'` (default `'total'` por back-compat). Nuevo método `fetchRecepciones(id)`.

### 17.7 Tests

`backend/tests/transferencia_recepcion_parcial.test.js` cubre 9 casos: parcial→parcial→total, stock por evento, FIFO multi-split, over-receive bloqueado, sin discrepancia en parcial, discrepancia en total con merma, SoD en parcial, transiciones desde recepcion_parcial, tipo inválido, y getRecepciones.

### 17.8 Smoke test producción

1. Crear TRF Obra A → Obra B con 3 items (10/10/10 unidades).
2. Aprobar (user distinto al solicitante).
3. **Recepción 1 (parcial):** receptor (≠ aprobador) marca 5/5/0. Click "Recepción Parcial".
4. Verificar: estado `recepcion_parcial`, stock A=-5/-5/0, stock B=+5/+5/0, `transferencia_items.cantidad_recibida`=5/5/0, 1 fila en `transferencia_recepciones`, 0 discrepancias.
5. **Recepción 2 (parcial):** receptor marca 5/0/5. Verificar acumulado=10/5/5, sigue en `recepcion_parcial`.
6. **Intentar over-receive en parcial:** intentar recibir 5 del item 1 (ya tiene 10/10). Backend retorna 400.
7. **Recepción 3 (total):** receptor marca 0/5/5 (cierra pendientes). Verificar estado `recibida`, sin discrepancia.
8. **Caso merma:** crear otra TRF, parcial 8/10, luego total 0/0. Verificar discrepancia tipo merma para item 1 (cantidad_enviada=10, cantidad_recibida=8).

---

## 18. Aislamiento de Datos de Prueba (`es_prueba`) — migración 066

**Qué es:** una bandera booleana `es_prueba` en `obras` y `trabajadores` para marcar
datos creados con fines de prueba/depuración. Cuando `es_prueba = TRUE`, la entidad
queda **excluida de todo lo operativo**: reportes (diario + Excel mensual + reporte
semanal RRHH), inventario (stock, transferencias, discrepancias, movimientos, resumen
ejecutivo, bombas), dashboard/KPIs, asistencia y todos los selectores/dropdowns. Solo
permanece visible en superficies de **administración** para poder revertir el aislamiento.

**Default `FALSE`** → los datos existentes no cambian de comportamiento.

### 18.1 Cómo se usa (UI)
- **Obras:** Configuración → Organización → Obras → editar → checkbox "🧪 Obra de prueba".
  Aislar una obra **arrastra en cascada** a todos sus trabajadores (`es_prueba=1`);
  des-aislarla los revierte.
- **Trabajadores:** formulario de trabajador (módulo Asistencia / Gestiones) → checkbox
  "🧪 Trabajador de prueba". También se pueden aislar individualmente.

### 18.2 Arquitectura del filtro
- **Default-exclude + opt-in:** el CRUD genérico (`crud.service.js`) recibe la opción
  `testFlagColumn: 'es_prueba'` (solo en rutas obras y trabajadores). `getAll` excluye
  por defecto; las superficies de gestión pasan `?incluir_prueba=true` para verlos
  (tabla Obras en Settings, búsqueda de Gestiones, selector de obra en WorkerForm).
- **Queries raw:** ~60 sitios en services llevan el filtro **co-locado junto al
  `activa=1`/`activo=1` existente**. Regla: INNER JOIN/FROM → `AND alias.es_prueba = 0`;
  LEFT JOIN con FK nullable (obra puede ser bodega) → forma **NULL-safe**
  `AND (alias.es_prueba = 0 OR alias.id IS NULL)` o el predicado en el `ON`. Lookups
  por id / batches `IN(...)` post-selección **NO** se filtran (para poder abrir una
  entidad de prueba y revertirla).
- **Transferencias:** se excluyen las que tocan una obra de prueba en origen O destino
  vía subconsulta NULL-safe sobre las columnas base (`origen_obra_id`/`destino_obra_id`),
  para que funcione también en los `COUNT` que no hacen JOIN a obras. Ver constantes
  `EXCLUIR_OBRAS_PRUEBA` (transferencia.service.js) y `_exclTransfPrueba()`
  (inventario.service.js).
- **Cascada obra→trabajadores:** PUT `/obras/:id` tiene un router custom montado **antes**
  del CRUD genérico en `index.js` que, si el body trae `es_prueba`, hace
  `UPDATE trabajadores SET es_prueba=? WHERE obra_id=?`. Herencia al crear trabajador via
  hook `beforeCreate`.

### 18.3 Operación en producción (al mergear a `main`)
1. cPanel → Setup Node.js App → Run JS script → `migrate`. La migración 066 es
   idempotente (`ADD COLUMN IF NOT EXISTS`). Segura de re-ejecutar.
2. No requiere reasignar permisos ni backfill — todo arranca en `FALSE`.

### 18.4 Gotcha al agregar queries nuevas
Cualquier query **nueva** que liste/agregue obras o trabajadores debe recordar el filtro
`es_prueba`. Auditar con: `grep -rn "activa = 1\|activo = 1" backend/src/services` y
confirmar que cada LIST/AGGREGATE tenga el `es_prueba` co-locado. Omitirlo = fuga de
datos de prueba a un reporte.

---

## 19. Datos ficticios en staging (saneo) — 2026-09-15

### El problema

`test.boveda.lols.cl` es una web pública con login y llegó a tener **trabajadores reales**: RUT,
domicilio, fecha de nacimiento, AFP, **salud**, **cuenta bancaria**, imágenes de cédula y causal de
desvinculación. Entraron por el único procedimiento que había para poblar staging: importar tablas
de producción por phpMyAdmin (`§ 1` paso 6 y `TROUBLESHOOTING.md`, ambos ya corregidos).

Producción es el lugar legítimo para esos datos. Staging no.

### La regla

> Un trabajador de staging es legítimo **si y solo si** su RUT está en el bloque ficticio
> **44.000.000 – 44.000.999**.

Ese tramo no está asignado a personas (Chile va por ~28 millones) ni a empresas (60 millones en
adelante), y los RUT que genera el sembrado son **válidos por módulo 11**, así que el QA de los
flujos que validan RUT funciona igual.

**No se usa `es_prueba`** (§ 18) a propósito: esa bandera es aislamiento de *presentación* — una
fila marcada desaparece de reportes, KPIs, asistencia y selectores. Marcar staging entero dejaría el
QA sin datos que mirar. Lo sembrado va con `es_prueba = 0`.

### Qué hace el saneo

`backend/scripts/sanear_staging.js` (núcleo en `src/services/saneoStaging|saneoSiembra|saneoArchivos`):

1. **Purga** los trabajadores fuera del bloque y todo lo que cuelga de ellos: documentos, lotes de
   custodia, asistencias, períodos de ausencia, listas de actividades sugeridas, y —explícitamente, porque su FK es
   `SET NULL` y sobrevivirían con PII— `trabajador_desvinculaciones` (guarda `rut_normalized` y
   `nombre_snapshot`) y `solicitudes_ingreso` (copia íntegra de la ficha, cuenta bancaria incluida).
2. **Borra los archivos**: la carpeta `uploads/<trabajadorId>/` completa, más las huérfanas. Los
   nombres de archivo **llevan el RUT** (`pdf.service.js`), así que borrar solo las filas no basta.
3. **Limpia rastros**: `logs_actividad` entero (`entidad_label` lleva nombres y `detalle` el body
   completo del request, con IP), y los nombres de persona de `obras.encargado_nombre`,
   `empresas.representante_*`, `bodegas.responsable_nombre` y `conductores.nombre`; deja en NULL
   `conductores.telefono` (mig 132: con un celular real, «Avisar» de test le escribiría a esa persona).
4. **Apaga el correo saliente**: vacía `reportes_suscriptores` y `avisos_suscriptores`, anula
   `vehiculo_*.email_alerta` y `usuarios.email_password_enc` (la clave AES del correo corporativo).
   Sin esto, los cron de staging (§ 4.1) le escriben a personas reales. **No toca `usuarios.email`
   ni `password_hash`: el login sigue funcionando.**
5. **Siembra** (con `--sembrar`): 3 empresas, 4 obras, 10 cargos, ~40 trabajadores con ficha
   completa e ingresos escalonados, asistencia de los últimos 30 días y 2 documentos por trabajador
   con un **archivo marcador** real (PDF mínimo válido / `.doc` de Word) para que "Ver documento",
   descargar e imprimir funcionen. Además (2026-10-16) las **3 obras de ejemplo de Presupuestos**
   («Obra demo 1/2/3», con presupuesto y gastos; `saneoCostos.service.js`): **una vez por obra**, y si
   es lo único pendiente el modo `--auto` las siembra solas, sin purga ni siembra general.
   `datos-status.txt` lo dice (`· 3 obras demo de Presupuestos`). Desde la mig 123 se les agrega
   **superficie y cobros** una vez por obra (`· N cobros demo`), también a las que ya existían. Desde la mig 124, 3 meses de gastos con las categorías detalladas (`· N gastos mes a mes demo`).
   Y una **lista de actividades sugeridas** ya cerrada, con tres ausentes, en la semana del 21-12-2026
   (`saneoActividades.service.js`) para probar «Enviar asistencia»: se siembra mientras
   ninguna obra tenga esa semana una lista cerrada con ausentes. `datos-status.txt` dice siempre dónde está
   (`· lista demo de actividades #id en {obra} (asistieron/total)`) o por qué no se pudo sembrar.

### Las tres guardas

El script se niega a correr salvo que se cumplan **todas**:

1. `DB_NAME` **no** es `lolscl_boveda` (la base de producción).
2. `DB_NAME` contiene `test`, `staging` o `dev`.
3. Escribir exige el flag `--aplicar` **y** la variable `SANEO_STAGING=1`.

Si alguna falla → `exit 1` sin tocar ninguna tabla. **Sin flags el default es dry-run**: informa y
no escribe. Si el nombre real de la base de staging no casa con el patrón, el script se niega: es el
fail-safe correcto, no un bug.

### Cómo correrlo a mano (no hay SSH)

cPanel → Cron Jobs → Add New Cron Job, una sola vez, y después borrar la entrada:

```
cd ~/test-boveda && <NODE> scripts/sanear_staging.js >> ~/saneo.log 2>&1          # ver qué haría
cd ~/test-boveda && SANEO_STAGING=1 <NODE> scripts/sanear_staging.js --aplicar --sembrar >> ~/saneo.log 2>&1
```

`<NODE>` sale de cPanel → Setup Node.js App (p. ej. `/home/lolscl/nodevenv/test-boveda/20/bin/node`).
Alias locales: `npm run sanear-staging-dry` y `npm run sanear-staging`.

### Red de seguridad automática

`scripts/cpanel-deploy-staging.sh` trae el bloque `sanear-datos` (calcado de `auto-migrate`: mismo
lock, mismo timeout, jamás tumba el deploy). Corre en cada tick tras el rsync y publica una línea
verificable por HTTP en **`https://test.boveda.lols.cl/datos-status.txt`**:

```
2026-09-15 18:20:01 · OK · 0 foráneos · 40 ficticios
2026-09-15 18:25:03 · LIMPIEZA · 137 purgados · 0 sembrados · 0 foráneos
```

⚠️ **`cpanel-deploy-prod.sh` NO tiene este bloque y no debe tenerlo.**

### Gracia de 48 horas (leer antes de hacer QA)

La red de seguridad ignora los trabajadores creados en las últimas **48 h**: lo que crees a mano
mientras pruebas sobrevive la sesión. Pasado ese plazo, si su RUT no está en el bloque ficticio, el
deploy lo purga. Una importación desde producción llega con `created_at` antiguo y cae de inmediato.

**Si necesitas que un trabajador de prueba sobreviva, créalo con un RUT del bloque 44.000.xxx.**

### Franja de entorno

El frontend de staging muestra una franja ámbar "Entorno de pruebas · los datos son ficticios".
Se enciende con `VITE_ENTORNO=staging` en el build (paso del workflow `deploy-cpanel-staging.yml`);
producción no define la variable y no renderiza nada.

---

*Última actualización: Junio 2026 — § 6: fila nueva "CrudTable: Eliminar/Editar dan 404" (el prop `endpoint` debe ser el recurso REST base, no un alias `/list`; + `useSoftDelete` para que el borrado se note). Previas: "deploy acoplado a migración", "`0` suelto en la UI", caso § 4.1 "Reporte Semanal RRHH".*

# Diseño de enriquecimiento visual de ejercicios

## Estado del diseño

Este documento es la salida técnica de HC-09-01, no una autorización para implementar decisiones pendientes. Las decisiones indicadas como aprobadas vienen de los requisitos de la tarea, los contratos actuales o ADR existentes. Las propuestas para tareas posteriores siguen sujetas a revisión al crear sus fichas; los puntos abiertos requieren decisión antes de tocar los componentes productivos afectados.

## Base inspeccionada

- La rama de trabajo parte de `main` en `6c6e2fd`, igual a `origin/main`. La PR #9 de HC-08 está integrada; su commit de funcionalidad `a14e06c` es ancestro de `main`. El árbol estaba limpio. `origin/HEAD` no está configurado, pero `main` sigue directamente a `origin/main`.
- El catálogo PostgreSQL es propiedad de `exercises`: `exercises` guarda nombre, descripción, categoría, métricas y `external_references` JSONB; `exercise_catalog_keys` relaciona una o varias claves estables con un ejercicio mediante `exercise_id` y `ON DELETE RESTRICT`. HC-07 encontró cero ejercicios/claves en la consulta productiva del 2026-11-24; su catálogo JSON informativo quedó vacío. Esto no prueba que wger carezca de información, ni autoriza a sembrar PostgreSQL desde el catálogo versionado.
- `ExerciseDefinitionSchema` contempla referencias opcionales `wger { externalId: positive integer }` y YouTube `videoUrl`. La definición no contiene campos para imágenes, traducciones, atribución o datos multimedia. `externalId` es actualmente solo un entero, no un contrato que diga explícitamente modelo, endpoint o proveedor de alojamiento.
- La planificación importa definiciones autocontenidas y relaciona apariciones mediante claves estables. `PlannedExerciseSchema` admite `alternatives.max(3)`, cada una con su clave y posibles `targetOverrides`; la principal y alternativas deben ser distintas. `resolveExerciseTargets` resuelve objetivos compatibles usando la alternativa y los ajustes por serie/ronda definidos por el plan. Los ejercicios de fases de intervalos reutilizan el mismo esquema `PlannedExerciseSchema`.
- El snapshot de ejecución conserva sesión y ejercicios. Los resultados identifican bloque, aparición planificada, unidad y `actualExerciseKey`; el servidor valida que el ejercicio realizado sea principal o alternativa permitida y comprueba compatibilidad de métricas. Sin embargo, `WorkoutExecutionStartService.createSnapshot` hoy solo copia `key`, `name`, `category` y `supportedMetrics`: no copia descripción ni `externalReferences`. Para que wger/YouTube siga disponible tras iniciar y recuperar la ejecución sin releer planificación mutable, se necesita proponer una ampliación de `WorkoutExerciseSnapshotSchema` que conserve referencias externas opcionales en el snapshot. Esto requiere un cambio posterior de contrato y revisión de compatibilidad de ejecuciones abiertas; no se implementa aquí. `WorkoutExecutionRecord` persiste snapshot, resultados, temporizadores, pausas y estados en PostgreSQL/JSONB. El snapshot no se debe reescribir para guardar selecciones posteriores.
- Las vistas de ejecución online por modalidad usan flows especializados. Fuerza registra series con el ejercicio principal; los formularios online de circuito y AMRAP hacen lo mismo; el flow de intervalos muestra la fase del snapshot y guarda resultados contra el ejercicio de la fase. Ninguno expone hoy la selección inicial persistida de alternativas. `useWorkoutExecutionSession` calcula opciones y permite cambiar el borrador local en una vista genérica, guardándolo en IndexedDB; no sustituye una operación online durable. La presentación separada de superseries/triseries se apoya en circuitos de rondas fijas según la documentación HC-05-09-05; `PlannedBlockSchema` no tiene un tipo `superset` propio.
- El flujo de ejecución online requiere confirmación de API para resultados, transiciones, pausa/reanudación y cierre; `completed` es terminal. Recuperar una ejecución abierta consulta la API y restituye snapshot, resultados, timer activo y estado. No existe cola offline vigente.
- No se encontró configuración CSP en los archivos de aplicaciones/deploy consultados. Esto no determina los headers efectivos de producción; deben revisarse al integrar medios externos.

## Decisiones funcionales aprobadas

1. **Fuentes:** wger es la fuente principal de información e imágenes. YouTube aporta vídeos mediante las referencias existentes del catálogo. Las referencias externas son opcionales.
2. **Alternativas:** solo se ofrecen las incluidas en la planificación importada y su snapshot; no hay búsqueda ni generación autónoma de alternativas. Se conserva el máximo contractual actual de tres alternativas adicionales por aparición.
3. **Selección inicial:** al comenzar un bloque se resuelve cada aparición planificada del bloque. El ejercicio principal aparece elegido por defecto. Una selección por aparición se mantiene entre series, rondas o ciclos correspondientes a esa aparición.
4. **Cambios posteriores:** son voluntarios y afectan a trabajo futuro. No modifican el ejercicio ni las métricas de resultados ya confirmados. No vuelven a abrir unidades ni exigen reseleccionar otras apariciones del bloque.
5. **Métricas:** cada alternativa usa solo objetivos compatibles con sus métricas. Se respetan los `targetOverrides` de la planificación; objetivos y métricas entre principal y alternativa pueden diferir. Las métricas reales conservan el contrato canónico y se validan contra el ejercicio seleccionado.
6. **Snapshot/historia:** el snapshot original es inmutable. Cada resultado conserva el ejercicio realmente usado. Selecciones futuras no cambian resultados previos ni las correcciones auditables.
7. **Resiliencia:** nombre y planificación suficientes para operar sin red externa ni contenido multimedia. Fallos, ausencia de referencia, imagen, traducción o vídeo solo afectan la consulta opcional.
8. **Ejecución:** cronómetros, descansos, pausas, métricas, resultados y cierre continúan usando las operaciones online existentes. No se añade IA, comportamiento local-first, IndexedDB para la selección, cola offline ni sincronización adicional.

## Diseño de selección y persistencia

### Identidad y estado

La identidad durable debe ser `(executionId, blockKey, plannedExerciseKey)`, donde `plannedExerciseKey` es la clave estable de la aparición dentro del bloque; el contrato ya exige claves de aparición únicas en el bloque. Para los intervalos, la aparición se corresponde con la aparición `phase.exercise` identificada por su clave dentro del bloque. El mismo estado aplica a todas las series/rondas/ciclos de esa aparición, no a cada repetición temporal.

La propuesta es que `workouts` persista en la fila de `workout_executions` un mapa de selecciones por bloque y aparición, por ejemplo `exerciseSelections` JSONB, y lo devuelva al leer/recuperar la ejecución. Puede omitir entradas que equivalen al principal, siempre que al recuperar la vista el default sea determinista. No se modifica `snapshot`. El contrato estricto actual de `WorkoutExecutionSchema` requeriría una ampliación compatible más su correspondiente exportación pública; el almacenamiento actual probablemente requiere una migración aditiva o una forma versionada compatible con filas antiguas. Las referencias wger/YouTube necesarias para recuperar el enriquecimiento sí deben incluirse en el snapshot al iniciar, con una ampliación independiente del esquema de snapshot; son opcionales y no deben afectar la validación deportiva. La decisión exacta de JSONB vs columna/tabla y la forma final de los contratos se toman al planificar HC-09-04–06; no se implementan aquí.

Una operación de selección debe incluir identidad del bloque/aparición y la clave de ejercicio elegida. El servidor valida propietario, estado `in_progress`/`paused` permitido por política, existencia de bloque y aparición en el snapshot y pertenencia estricta al principal o las hasta tres alternativas de esa misma aparición. La actualización debe ejecutarse transaccionalmente con el lock de la ejecución usado por el resto de escrituras. Las ejecuciones `completed` rechazan el cambio. Repetir una selección idéntica debería ser idempotente. Un conflicto devuelve estado vigente sin reescribir resultados. Se puede extender el recurso de ejecución existente; no se propone un servicio separado.

La selección de bloque no es un resultado deportivo y no se inserta en `results`. Al confirmar trabajo, el cliente deriva objetivos y campos de métrica desde la selección recuperada y envía el `actualExerciseKey` correspondiente. El servidor vuelve a validar contra snapshot y compatibilidad. Resultados ya guardados conservan su propio `actualExerciseKey` aunque la elección de trabajo futuro cambie.

### Recuperación y compatibilidad

La consulta de ejecución abierta o por request ID incluye la selección persistida junto al snapshot y resultados. Tras recargar, se usa esa selección para futuras unidades; el resultado confirmado prevalece para el pasado. Las ejecuciones creadas antes del campo nuevo interpretan selección vacía como principal para todas las apariciones. Durante un despliegue, API y cliente deben tolerar filas sin selección y el orden de migración debe evitar leer una columna ausente; se especificará en HC-09-04.

La API es la fuente de verdad online. Ante corte, no se confirma en UI una selección que la API no haya aceptado. La interfaz conserva la selección mostrada para reintentar y ofrece recuperación del servidor, sin persistencia offline nueva.

### Límites de operación

- En fuerza, el cambio afecta series futuras de la aparición. Una serie cuyo timer de trabajo ha comenzado queda vinculada a la selección vigente al iniciarse; no se permite mutar su ejercicio durante el timer ni durante un descanso activo. Ventana segura: después de que la unidad se confirme y antes del inicio de la siguiente unidad.
- En circuito fijo, todas las apariciones se seleccionan al inicio del bloque y se mantienen a través de rondas. Un cambio individual afecta rondas futuras y se aplica en el límite entre rondas, nunca a una ronda ya iniciada.
- En AMRAP, se mantiene una selección por aparición entre rondas. El reloj de ventana es continuo; cambiar entre rondas completas no reinicia ni pausa el reloj. No se cambia una aparición dentro de una ronda que ya comenzó.
- En HIIT/intervalos, selección por aparición de fase, persistida entre ciclos. El temporizador de una fase activa conserva su ejercicio al iniciarse. El cambio se aplica a la siguiente ocurrencia segura de la aparición/fase y no adelanta fases ni reinicia ventanas. Las fases de descanso con ejercicio opcional siguen usando el mismo comportamiento si la planificación las incluye.
- No deben aparecer diálogos/selectores automáticos al terminar una cuenta atrás. Una acción secundaria explícita de cambio solo se muestra en los límites seguros; escribir la selección no modifica la duración o ancla de ningún timer.

Los casos de una unidad iniciada sin resultado confirmado, una ronda parcialmente completada y un cambio de fase automático requieren cierre funcional antes de implementarse. Propuesta conservadora: no alterar una unidad/ronda/fase comenzada; guardar un cambio solicitado para la siguiente unidad completa únicamente si el servidor lo puede representar sin ambigüedad. En caso contrario, deshabilitar el cambio hasta que el límite sea seguro y explicarlo en UI. No descartar borradores ni cambiar retrospectivamente identificadores de resultados.

## Diseño por modalidad

| Modalidad | Selección inicial | Persistencia de la selección | Momento seguro para cambiar | Unidad histórica protegida |
| --- | --- | --- | --- | --- |
| Fuerza individual | Todas las apariciones de fuerza del bloque, en una sola pantalla, principal marcado por defecto | Por aparición; se conserva en todas las series de esa aparición | Entre series, con unidad actual confirmada y sin timer de trabajo/descanso asociado | Serie iniciada/guardada y sus métricas |
| Superseries/triseries | Una tarjeta por cada ejercicio/aparición del bloque | Por aparición, se mantiene entre rondas | Antes de empezar la siguiente ronda completa, tras completar la actual | La ronda iniciada, incluidos ejercicios parciales |
| Circuito de rondas fijas | Igual que superserie; todas las apariciones antes de primera ronda | Por aparición entre las rondas previstas y adicionales, si se admiten | Límite entre rondas | Ejercicios ya registrados en ronda activa |
| AMRAP | Todas las apariciones antes de activar el bloque; principal elegido | Por aparición entre ciclos/rondas del circuito | Entre rondas completas, durante el AMRAP el reloj global sigue sin tocarse | Resultados y ronda parcial ya iniciada |
| HIIT e intervalos | Todas las fases con ejercicio del bloque antes del primer intervalo | Por aparición de fase entre ciclos | Frontera de fases/ciclo antes de empezar la ocurrencia siguiente; una fase activa no se reescribe | Resultado, fase y timer actualmente iniciados |

Una superserie no es un nuevo tipo de contrato: actualmente el catálogo modela el recorrido como un circuito de rondas fijas; el diseño UX puede rotularlo “Superserie” cuando corresponda a esa estructura sin cambiar el formato importado.

### Propuesta de estados de bloque

- **Sin alternativas:** no mostrar pasos de selección; el principal queda resuelto automáticamente. Si el contenido multimedia falta, mostrar nombre y métricas.
- **Bloque preparado:** tarjetas con imagen opcional, nombre y etiqueta inequívoca “Principal” para la opción inicial. Un paso compacto agrupa todas las apariciones de superserie/circuito.
- **Bloque iniciado:** la elección recuperada aparece como activa en cada aparición. “Cambiar ejercicio” es una acción secundaria contextual; cambiar una tarjeta no modifica otras.
- **Unidad en curso:** no sustituir el ejercicio de una unidad ya iniciada; la acción se oculta o se informa que surtirá efecto en la próxima unidad segura. Nunca se abre un modal automáticamente al acabar un contador.
- **Ejecución recuperada:** GET de ejecución abierta restaura selecciones, snapshot, resultados y temporizadores. Se indican opciones vigentes sin pedir volver a elegir.
- **Ejecución cerrada:** selector bloqueado; consulta de resultados conserva el ejercicio que se registró en cada unidad.

## Integración mínima con wger

### API y significado del identificador

La documentación oficial de wger publica una API REST JSON en `/api/v2/`, OpenAPI en `/api/v2/schema` y un endpoint de solo lectura `/api/v2/exerciseinfo/`, descrito por el proyecto como la respuesta recomendada y agrupada con traducciones, imágenes y vídeos relacionados. El detalle aplicable es `GET /api/v2/exerciseinfo/{id}/`; la lista permite filtros/paginación según la documentación REST. No se necesita leer endpoints de creación ni endpoints de escritura.

El serializer oficial modela `ExerciseInfo` sobre `Exercise`, expone `id`, `images`, `translations` y `videos`; por ello el uso propuesto para `externalId` es el ID entero de `Exercise`/recurso `exerciseinfo`, no el ID de traducción, imagen, video, UUID ni la clave interna TRAKIA. Como el contrato no nombra expresamente esa semántica y la instancia es externa/evolutiva, HC-09-02 debe validar un ID conocido contra la versión de instancia antes de codificar la interpretación.

Fuentes oficiales revisadas:

- [Guía de la API REST de wger](https://github.com/wger-project/docs/blob/master/docs/api/api.rst): base `/api/v2/`, lectura pública, formato, paginación, límites y códigos HTTP.
- [Vistas de ejercicios de wger](https://github.com/wger-project/wger/blob/master/wger/exercises/api/views.py): `ExerciseInfoViewset` como lectura recomendada y `ExerciseImageViewSet` con acción `thumbnails`.
- [Serializadores de wger](https://github.com/wger-project/wger/blob/master/wger/exercises/api/serializers.py): campos de `ExerciseInfo`, traducciones, imágenes y URLs de miniatura.
- [Licencias disponibles en fixtures oficiales](https://github.com/wger-project/wger/blob/master/wger/core/fixtures/licenses.json): ejemplos CC-BY-SA 3.0/4.0, CC0, CC-BY 4.0 y ODbL. La licencia se debe leer por recurso; la licencia AGPL del software wger no sustituye la licencia de cada imagen o traducción.
- [Modelo oficial ExerciseImage](https://github.com/wger-project/wger/blob/master/wger/exercises/models/image.py): semántica de imagen principal y cache invalidation.

### Datos e imágenes

`exerciseinfo` contiene una lista `images`; cada imagen puede proporcionar `image`, `thumbnails` (`small`, `medium`), `is_main`, `style` y campos de licencia/atribución (`license_title`, `license_object_url`, `license_author`, `license_author_url`, `license_derivative_source_url`). Preferir `medium` para tarjeta/detalle y no pedir el original si la miniatura basta. El endpoint de detalle `exerciseimage/{id}/thumbnails/` es posible si se requiere, pero la respuesta de `exerciseinfo` ya incluye miniaturas, así que no es necesario para el mínimo.

`translations` contiene `language`, `name` y `description`, además de licencia/atribución y metadatos. Preferencia propuesta: `es`, después `en`, después una traducción disponible; usar el nombre local de TRAKIA como fallback cuando no haya traducción y presentar la descripción como contenido opcional. YouTube sigue viniendo de `ExerciseExternalReferenceSchema` y no se sustituye por el array `videos` de wger.

Mostrar atribución junto al detalle de imagen, con autor, nombre/URL de licencia y fuente derivada si están presentes. Construir el contenido con texto escapado y enlaces validados; no renderizar `attribution_link` ni descripciones HTML sin sanitización. El proyecto wger incluye campos de atribución controlados por contribuyentes; su [advisory de seguridad sobre XSS en campos de atribución](https://github.com/wger-project/wger/security/advisories/GHSA-6f54-qjvm-wwq3) refuerza esta precaución. Ante licencia o metadatos obligatorios ausentes, la política exacta de ocultar el medio queda pendiente de aprobación; propuesta: no mostrar sin atribución suficiente hasta verificar el requisito legal por objeto. No copiar ni cachear binarios propios en HC-09.

### Autenticación, límites, caché y errores

- La lectura de recursos públicos, incluido el catálogo de ejercicios, no requiere autenticación. No almacenar credenciales wger ni compartir credenciales de usuario; mantener solicitudes en el servidor para una capa de transporte controlable.
- La documentación indica que límites por IP/usuario se aplican a rutas sensibles; ejercicio/translation/submission restringen creación (`POST`, 20 solicitudes/hora), y “all other endpoints” no están limitados en su documentación actual. No asumir que ausencia de límite documentado es garantía de capacidad. Ejecutar consultas bajo demanda, una por referencia y no una lista completa/N+1.
- El `exerciseinfo` se cachea ya en wger. En TRAKIA, empezar con cache HTTP/proceso en memoria de vida corta respetando `Cache-Control`/`ETag` si se exponen; no añadir Redis. TTL configurable y métrica/registro sin datos personales son decisiones de HC-09-02. Un proceso reiniciado simplemente vuelve a consultar.
- Usar timeout corto y acotado. Tratar timeout, error de red, 5xx, 429, respuesta inválida, imagen inaccesible y 404 de referencia eliminada como contenido no disponible. No reintentar en bucle; `429` puede respetar `Retry-After` en consultas posteriores. Devolver al cliente el resumen local y una señal opcional de proveedor ausente, sin convertir la indisponibilidad externa en error de inicio o registro deportivo.
- La respuesta externa es cambiante y no modifica el catálogo o snapshot. Limitar los datos mapeados a traducción, descripción, miniatura, atribución y URL YouTube local; no persistir una copia en PostgreSQL.

### Integración TRAKIA propuesta

Mantener la responsabilidad dentro de `exercises`: una operación pública de consulta enriquecida por la referencia wger, un servicio pequeño basado en `fetch` nativo/configurado que valida y mapea una lista blanca de campos, y un controlador de lectura. La búsqueda en `apps/api/src` no encontró un cliente HTTP Nest ya integrado; no asumir `HttpModule` ni instalar una dependencia para esta tarea. Usar configuración de TRAKIA para el origen con default `https://wger.de`; no crear un módulo genérico de integraciones ni acoplar `workouts` a URLs de wger. `workouts` puede consultar una capacidad pública exportada de `exercises` solo si la pantalla de ejecución requiere resolver contenido; la planificación y ejecución deben seguir funcionando sin esa llamada. La web accede mediante la API TRAKIA usando su cliente compartido.

Las referencias wger/YouTube opcionales deben quedar en el catálogo/snapshot disponible de ejecución para identificar qué consultar. Las relaciones actuales del catálogo PostgreSQL no contienen tablas de media ni proveedor separado: el enriquecimiento es una lectura remota transitoria, no escritura de catálogo ni migración para metadatos multimedia. La operación debe asociar respuesta con la clave local solicitada para evitar confundir nombres homónimos.

### Seguridad y CSP

- Aceptar solo `https`, hostname del origen wger configurado y ruta esperada bajo `/media/` para URLs de imagen; rechazar esquemas, puertos, hosts alternativos y redirecciones a destinos no aprobados. No crear un proxy de descarga abierto ni permitir que el usuario suministre una URL arbitraria.
- Al cargar imágenes en navegador, usar `loading="lazy"`, dimensiones/relación de aspecto reservadas, `referrerpolicy="no-referrer"` y texto alternativo de nombre. Considerar bloqueo/tracking del proveedor externo al decidir entre carga directa o proxy; cualquier proxy requiere límite de bytes, mime type de imagen, timeout y destinos permitidos.
- No crear `<iframe>` de YouTube automáticamente al cargar la pantalla. La acción opcional de vídeo abre enlace externo o carga explícita `youtube-nocookie.com/embed/{id}`. Escapar la URL mediante el ID validado por el contrato.
- El repo no define CSP. Antes de desplegar, inspeccionar los headers públicos de la app y añadir dominios mínimos de `img-src` (incluido el host efectivo de media wger) y `frame-src`/`connect-src` solo si se integra iframe/API. Evitar `*` y `unsafe-inline`. La configuración de Railway/web no forma parte de HC-09-01.

## Responsabilidades arquitectónicas

- `exercises`: catálogo PostgreSQL y referencias externas; consulta/adaptación de información wger opcional y sanitización/normalización de su forma externa.
- `training-plans`: dueño de planificación importada, alternativas, claves por aparición, objetivos y métricas; no busca alternativas ni reescribe el plan desde ejecución.
- `workouts`: snapshot inmutable, selección efectiva por ejecución/bloque/aparición, autorizaciones/transiciones, temporizadores, resultados reales, correcciones e historial de ejecución online.
- `packages/contracts`: contratos externos de lectura enriquecida y operaciones/estado de selección cuando se autoricen; no importa TypeORM ni expone entidades. El contrato actual de catálogo no se amplía en esta tarea.
- `features/workout-execution`: selección, recuperación y estado interactivo por modalidad usando contratos/calls públicos; no accede a APIs privadas de otra feature.
- componentes multimedia reutilizables: presentar contenido nullable, atribución y errores; las consultas y reglas de negocio pertenecen a su feature/cliente API.

Se siguen ADR-003/004 (identidad propia, wger opcional), ADR-005 (planificación separada de ejecución), ADR-006/007 (API confirma escrituras, sin cola offline), ADR-009 (servicios externos desacoplados), ADR-012 (contratos Zod), ADR-014 (entidades en módulos y migraciones explícitas) y ADR-015 (dependencias públicas, sin capas vacías). No se requiere Redis, almacenamiento de objetos ni servicio Railway nuevo.

## UX que debe cubrir la propuesta visual futura

- Pantalla/hoja compacta al comenzar bloque: tarjetas táctiles con miniatura opcional, nombre, objetivos ajustados y marca de principal preseleccionado.
- Una entrada para cada aparición (incluidos cada ejercicio de superserie/circuito y las fases de intervalos con ejercicio). No combinar ejercicios homónimos si sus claves de aparición son distintas.
- Estados explícitos sin alternativas, sin imagen, sin información wger, vídeo no disponible/error de proveedor y selección aún no confirmada. La acción primaria permite iniciar/continuar siempre que planificación y servicio online lo permitan.
- Acción secundaria “Cambiar ejercicio” junto al ejercicio actual. No ubicar la selección en el camino de cierre ni bloquear controles de pausa/descanso.
- Información ampliada/atribución y vídeo opcionales bajo demanda; vídeo no autoplay.
- Recuperación tras reload muestra selección de servidor y resultados previos. Si la API no confirma la selección, UI explica que no se guardó y mantiene el camino de reintento.
- Móvil primero, columna simple, botones al menos 44 px, área de contenido compacta, títulos y objetivos legibles y mínimo toque durante cronómetro. Respetar `DESIGN.md` y no rediseñar otras pantallas.

Toda tarea posterior con interfaz prepara HTML/CSS aislado o demostración sin conexión real con estados relevantes y móvil (incluidos 375/390 px donde correspondan), registra decisiones pendientes y obtiene aprobación específica del propietario antes de modificar componentes de producción. HC-09-03 es el primer candidato a maqueta; la aprobación del rumbo general no reemplaza la aprobación de esa superficie.

## Desglose propuesto de HC-09

| Tarea | Responsabilidad | Dependencias / notas |
| --- | --- | --- |
| HC-09-01 | Este diseño y revisión de código/contratos; no funcional | Base de todas las tareas siguientes; termina en revisión y requiere auditoría arquitectónica independiente. |
| HC-09-02 | Integración backend de lectura wger dentro de `exercises`, mapeo, controles de URL, caché mínima y fallos opcionales | HC-09-01; confirmar semántica de `externalId`, contrato y política de licencia. Sin nuevos servicios/Redis. |
| HC-09-03 | Componentes de imagen/info/YouTube reutilizables y sus estados | HC-09-02; requiere maqueta aislada y aprobación visual específica antes de código productivo. |
| HC-09-04 | Selección online por aparición para fuerza y superseries | HC-09-01 y probablemente contratos/operación/migración compartidos; UX aprobada. La elección se conserva entre series/rondas. Superserie actualmente se ejecuta como circuito de rondas fijas. |
| HC-09-05 | Selección en circuitos fijos y AMRAP | Reutiliza contrato/operación/persistencia de HC-09-04; seleccionar por ronda completa, no alterar timer global AMRAP. |
| HC-09-06 | Selección en HIIT/intervalos | Reutiliza persistencia de HC-09-04; unidades son fases/ciclos y respetan anclas de timers existentes. |
| HC-09-07 | Regresión integral, recuperación, edge cases, accesibilidad, móvil y cierre del bloque | HC-09-02 a HC-09-06; ejecutar controles locales y auditorías. Integración/CI se define al aprobar sus fichas. |

### Ajustes recomendados al desglose

La selección de bloque y su persistencia son una capacidad común previa a los tres flujos. HC-09-04 debe ser propietaria del contrato, endpoint/operación, migración aditiva y regla de autorización compartida, dejando las tareas HC-09-05/06 a reutilizarlos. Si HC-09-04 queda solo con fuerza, añadir una subtarea explícita de base común o renombrar su alcance antes de aprobar sus fichas. HC-09-03 puede empezar tras aprobar la maqueta y API de enriquecimiento, en paralelo con persistencia solo si no comparte archivos. No crear ahora fichas individuales posteriores.

## Decisiones pendientes antes de implementación

1. Semántica formal de `wger.externalId` en el contrato y verificación de un registro real contra la instancia seleccionada.
2. Contrato de snapshot con referencias externas opcionales, compatible con ejecuciones abiertas previas; contrato de respuesta enriquecida y selección; endpoint exacto; representación de selecciones por omisión/principal y estrategia de migración/compatibilidad.
3. Comportamiento cuando hay una unidad iniciada sin resultado confirmado; capacidad de “aplicar desde la próxima unidad” frente a deshabilitar el cambio.
4. Cómo definir la frontera de selección si la ejecución permite ronda parcial, ronda adicional o cambio automático de fase, especialmente AMRAP/HIIT.
5. Qué atribución mínima se exige por imagen y qué hacer si faltan metadatos de licencia. Verificación legal por medio concreto.
6. Hostnames efectivos de media wger, CSP desplegada y decisión entre carga directa o proxy limitado.
7. TTL, uso de ETag/Cache-Control, tratamiento de 429/`Retry-After` y telemetría mínima sin datos personales.
8. Superficie exacta de selección inicial y cambio voluntario por modalidad, que requiere revisión visual específica conforme a `AGENTS.md`.

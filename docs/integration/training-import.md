# Contrato de importación de planes de entrenamiento

Este documento describe el formato que acepta actualmente el importador de TRAKIA. Es una especificación de entrada autocontenida para generadores externos. El contrato se identifica como **`trakia.training-plan`, versión `1`**. El ejemplo completo está en [training-import.example.json](training-import.example.json) y el esquema estructural en [training-import.schema.json](training-import.schema.json).

El documento JSON contiene cuatro propiedades obligatorias en la raíz: `format`, `version`, `exercises` y `plan`. El importador valida el documento completo antes de proponer una importación. Un JSON Schema valida las formas locales que puede expresar, pero no sustituye las validaciones cruzadas descritas aquí.

## Sobre y campos raíz

| Campo | Obligatorio | Tipo y restricciones |
| --- | --- | --- |
| `format` | Sí | Cadena literal `trakia.training-plan`. |
| `version` | Sí | Número entero literal `1`. |
| `exercises` | Sí | Array de definiciones de ejercicios. Puede estar vacío, aunque cualquier referencia usada por el plan debe tener definición. Las claves deben ser únicas. |
| `plan` | Sí | Definición del plan. |

Todos los objetos son estrictos: no se aceptan propiedades que no se describen en esta versión. Los campos opcionales se omiten cuando no se necesitan; no se deben emitir como `null` salvo `targetOverrides`, donde `null` tiene el significado explícito de borrar un objetivo heredado.

## Identificadores y referencias

`key` es una clave estable externa al almacenamiento, en minúsculas ASCII, con segmentos alfanuméricos separados por guiones: `^[a-z0-9]+(?:-[a-z0-9]+)*$`. No es un UUID ni un ID de base de datos. Se usa para identificar entidades al revisar y reconciliar importaciones, y debe permanecer igual si solo cambian la fecha, el nombre o la posición en un array.

- `plan.key` identifica el plan.
- `days[].key` identifica una sesión o un día de descanso; las claves se comparten y son únicas entre ambos tipos dentro del plan.
- `blocks[].key` identifica un bloque dentro de una sesión.
- Las claves de apariciones de ejercicio identifican la posición planificada del ejercicio, no el ejercicio del catálogo. En una aparición, cada alternativa también tiene una clave propia.
- `exercises[].key` identifica la definición local de catálogo. Cada `exerciseKey` debe apuntar a una de estas claves del mismo documento, incluso para alternativas, fases de trabajo y recuperaciones activas.

Las claves son sensibles a mayúsculas y no se deduplican por nombre. Los UUID internos de TRAKIA no forman parte del formato.

Las referencias externas son metadatos de proveedores y no sustituyen `exerciseKey`. **Nunca inventes identificadores wger ni URL de YouTube.** Incluye una referencia solo cuando puedas verificar que existe y corresponde al ejercicio. Si no puedes verificarla, omite `externalReferences` o la referencia no verificada; no uses valores ficticios ni placeholders.

| Proveedor | Forma | Validación |
| --- | --- | --- |
| wger | Objeto con `provider: "wger"` y `externalId`. | `externalId` entero positivo. Máximo una referencia wger por ejercicio. Verifica que el ID resuelva al ejercicio correcto. |
| YouTube | Objeto con `provider: "youtube"` y `videoUrl`. | URL reconocida de `youtube.com`, `m.youtube.com`, `youtube-nocookie.com` o `youtu.be`; debe contener un ID de vídeo de 11 caracteres. No se repite el mismo vídeo en un ejercicio. Verifica que la URL resuelva a un vídeo pertinente. |

`externalReferences` es opcional; si se incluye, es un array. No se consulta el proveedor al validar el JSON.

## Ejercicios del catálogo incluidos

Cada elemento de `exercises` tiene esta forma:

| Campo | Obligatorio | Tipo y restricciones |
| --- | --- | --- |
| `key` | Sí | Clave estable. |
| `name` | Sí | Cadena no vacía tras quitar espacios al principio/final. |
| `description` | No | Cadena. |
| `category` | Sí | `strength`, `cardio`, `functional`, `mobility` o `other`. |
| `supportedMetrics` | Sí | Array no vacío, sin valores repetidos; enum de métricas descrito abajo. |
| `externalReferences` | No | Array de referencias externas. |

Métricas admitidas: `reps`, `weight`, `duration`, `distance`, `rpe` y `calories`. Las unidades canónicas son repeticiones, kilogramos (`weight`), segundos (`duration`), metros (`distance`) y kilocalorías (`calories`); `rpe` no lleva unidad. El contrato solo exige que los objetivos sean números positivos: no define límites máximos, precisión decimal, ni un rango de RPE.

## Plan, calendario y semanas

`plan` es un objeto estricto con estos campos:

| Campo | Obligatorio | Tipo y restricciones |
| --- | --- | --- |
| `key` | Sí | Clave estable. |
| `name` | Sí | Cadena no vacía tras recortar espacios. |
| `description` | No | Cadena. |
| `startDate` | Sí | Fecha de calendario real `YYYY-MM-DD`. |
| `endDate` | Sí | Fecha real `YYYY-MM-DD`, igual o posterior a `startDate`. |
| `days` | Sí | Array de sesiones y/o descansos. Puede estar vacío. |

Una semana natural se entiende de lunes a domingo en `Europe/Madrid`, pero v1 no incluye un objeto `week`: el calendario se expresa mediante fechas en `days`. Todas las fechas deben caer dentro del periodo inclusivo del plan. Las claves de los días son únicas dentro del plan. Se permiten varias sesiones en una fecha. Puede haber como máximo un día de descanso por fecha, y un descanso no puede coincidir con ninguna sesión en esa fecha.

Cada día es una de estas dos variantes:

### Sesión

```json
{"type":"session","key":"sesion-fuerza-1","date":"2026-12-14","blocks":[...]}
```

`type`, `key`, `date` y `blocks` son obligatorios. `blocks` debe contener al menos un bloque. Los bloques se ejecutan según el orden del array.

### Día de descanso

```json
{"type":"rest","key":"descanso-1","date":"2026-12-15"}
```

No lleva `blocks` ni otros campos.

## Bloques de sesión

Solo se admiten tres valores para `type`: `sets`, `circuit` e `intervals`. Las superseries e hiperseries se expresan como circuitos; no existe un tipo independiente. Cada bloque tiene una `key` estable, única dentro de su sesión. Cada array conserva el orden planificado.

### `sets`: series por ejercicio

Campos obligatorios: `type: "sets"`, `key`, `exercises` y `restBetweenSetsSeconds`. `exercises` no puede estar vacío. Cada aparición contiene los campos comunes de ejercicio planificado, además de `sets` obligatorio (entero positivo) y `overridesBySet` opcional.

`restBetweenSetsSeconds` es un entero positivo. `restAfterSeconds`, si aparece, es un entero positivo que expresa el descanso orientativo después del bloque.

### `circuit` en modo `rounds`: circuito de rondas fijas

Campos obligatorios: `type: "circuit"`, `key`, `mode: "rounds"`, `rounds` (entero positivo) y `exercises` no vacío. `restBetweenRoundsSeconds` es opcional y, si está, debe ser entero positivo. Cada ejercicio puede tener `overridesByRound` opcional. Superseries y circuitos de varios ejercicios usan esta estructura.

### `circuit` en modo `amrap`

Campos obligatorios: `type: "circuit"`, `key`, `mode: "amrap"`, `maxDurationSeconds` (entero positivo) y `exercises` no vacío. Las apariciones admiten objetivos y alternativas; no admiten series ni ajustes por ronda. El límite es una duración planificada, no una declaración del resultado real.

### `intervals`: intervalos, HIIT y EMOM

Campos obligatorios: `type: "intervals"`, `key`, `cycles` (entero positivo) y `phases` no vacío. El array de fases es la secuencia repetida para cada ciclo. Cada fase tiene `key` única en el bloque y `windowSeconds` entero positivo.

- Fase `work`: requiere `exercise` (aparición planificada completa). Sus objetivos son opcionales.
- Fase `rest`: puede incluir `exercise` para recuperación activa; si se omite, el descanso es pasivo. Si existe, es una aparición planificada completa.

La duración de una ventana asigna tiempo; no afirma cuánto trabajo se completó. Las ocurrencias se identifican con bloque, índice de ciclo (desde 1) y clave de fase. EMOM se representa con intervalos.

## Apariciones planificadas, alternativas y objetivos

Una aparición base tiene:

| Campo | Obligatorio | Tipo y restricciones |
| --- | --- | --- |
| `key` | Sí | Clave estable de esta aparición. |
| `exerciseKey` | Sí | Clave de una definición en `exercises`. |
| `targets` | No | Objeto parcial métrica → número positivo. |
| `alternatives` | No | Hasta tres alternativas. |

Una alternativa tiene `key` y `exerciseKey` obligatorios y `targetOverrides` opcional. La alternativa debe referirse a un ejercicio distinto del principal; las alternativas de una aparición deben ser distintas entre sí. En el contexto de un bloque, las claves de apariciones principales y alternativas no se repiten.

Las métricas de los objetivos heredados se filtran para que solo se usen con ejercicios que las admiten. La precedencia al escoger una opción es: objetivos compatibles de la aparición principal, `targetOverrides` de la alternativa elegida y, al final, ajustes por serie o ronda. Dentro de un override:

- propiedad omitida: conserva/hereda el valor previo;
- número positivo: establece o sustituye el valor;
- `null`: elimina el objetivo.

Una métrica con `null` no se considera objetivo explícito para compatibilidad. Un ajuste numérico por serie/ronda debe ser compatible con el ejercicio principal y todas las alternativas de esa aparición, porque la selección puede cambiar.

Los overrides indexados tienen forma `[{"index":1,"targetOverrides":{"reps":8}}]`. `index` es entero positivo, empieza en 1, debe ser único dentro del array y apuntar a una serie/ronda existente. `overridesBySet` solo corresponde a `sets`; `overridesByRound` solo a circuitos `rounds`. AMRAP no admite ajustes indexados. Los índices de ciclos de intervalos no llevan overrides.

## Reglas adicionales que requieren el validador TRAKIA

JSON Schema no representa por completo estas comprobaciones semánticas. Además de validar el Schema, el documento debe superar `TrainingPlanImportV1Schema` de `@trakia/contracts` o el validador real del importador:

1. Fechas de calendario reales, orden del periodo y pertenencia de cada día al periodo.
2. Claves únicas en sus ámbitos: definiciones de ejercicio, días, bloques, fases y apariciones/alternativas dentro de cada bloque.
3. Referencias `exerciseKey` resueltas a `exercises` en todo lugar donde se usan.
4. Compatibilidad entre `targets`, los overrides numéricos de alternativas y las métricas soportadas por cada ejercicio.
5. Compatibilidad de ajustes por serie/ronda con las métricas de todas las opciones elegibles.
6. Alternativas distintas del ejercicio principal y entre sí, con un máximo de tres.
7. Fechas de descanso sin solaparse con sesiones y un único descanso por fecha.
8. Aceptación de solo propiedades conocidas; v1 rechaza campos extra en cualquier nivel.

La validación de estructura no confirma que la revisión de importación pueda aplicar el plan: esa revisión también considera el catálogo y los planes/ejecuciones persistidos, conflictos de claves existentes y protección de sesiones pasadas o en ejecución. La ausencia de entradas en el JSON no significa eliminarlas.

## Errores que debe evitar un generador

- Emitir otra pareja `format`/`version`, omitir `exercises`/`plan` o agregar propiedades “útiles” no definidas.
- Inventar un ID wger o construir una URL de YouTube para completar el documento. Omite las referencias que no puedas verificar.
- Usar UUIDs o nombres de ejercicios como `exerciseKey`; las referencias deben coincidir exactamente con `exercises[].key`.
- Repetir claves de catálogo, días, bloques, fases o apariciones en el mismo ámbito.
- Crear fecha inexistente (por ejemplo, `2026-02-30`), fecha fuera del periodo, fin anterior al inicio o descanso junto a una sesión el mismo día.
- Usar listas vacías para los bloques de una sesión, los ejercicios de un bloque o las fases de intervalos.
- Usar cero, negativos, cadenas numéricas o fracciones en campos contadores/segundos que exigen enteros positivos.
- Confundir descanso pasivo con activo: un descanso pasivo no lleva `exercise`; el activo lleva una referencia completa.
- Incluir `restAfterSeconds` en un tipo de bloque que no lo admite o usar `overridesByRound` en AMRAP.
- Reutilizar la métrica `weight` con una unidad distinta de kg, o confundir la ventana temporal de intervalos con trabajo efectivamente realizado.
- Sobrescribir una métrica que una alternativa no soporta, o asignar un override indexado incompatible con cualquiera de las opciones.
- Usar `null` en `targets` (no está permitido); `null` solo es válido dentro de `targetOverrides` y elimina el objetivo.
- Suponer que el JSON Schema detecta claves duplicadas, referencias sin definir o fechas imposibles. Para eso se requiere el validador TRAKIA.

El validador normaliza las incidencias con `code`, `path` y `message`; `path` es una lista de nombres de propiedad e índices numéricos. Los códigos estables actuales son `INVALID_FORMAT`, `UNSUPPORTED_VERSION`, `INVALID_STRUCTURE`, `DUPLICATE_EXERCISE_KEY`, `EXERCISE_NOT_DEFINED`, `INCOMPATIBLE_METRIC` e `INVALID_PLAN`. Una incidencia indica por dónde empezar a corregir; pueden aparecer varias para un mismo documento.

## Mantenimiento del contrato

La fuente de verdad es el contrato Zod versionado en `packages/contracts/src/training-plan-imports/training-plan-import.ts`, junto con `training-plans/training-plan.ts`, `exercises/exercise.ts`, `training-plans/validate-exercise-compatibility.ts` y sus pruebas. Ante una evolución, revisar también `docs/domain/training-plans.md` y `docs/domain/training-plan-imports.md`; actualizar este documento, el JSON Schema, el ejemplo y sus validaciones. Para regenerar el Schema desde la raíz, compilar primero contracts con `pnpm --filter @trakia/contracts build` y después ejecutar:

```sh
pnpm --filter @trakia/contracts exec node --input-type=module -e 'import { writeFileSync } from "node:fs"; import { z } from "zod"; import { TrainingPlanImportV1Schema } from "./dist/index.js"; const schema = z.toJSONSchema(TrainingPlanImportV1Schema, { target: "draft-2020-12", unrepresentable: "any" }); schema.$id = "https://trakia.local/schemas/training-import-v1.schema.json"; schema.title = "TRAKIA Training Plan Import v1"; schema.description = "Generated from @trakia/contracts TrainingPlanImportV1Schema. Custom refinements are documented in training-import.md."; writeFileSync("../../docs/integration/training-import.schema.json", `${JSON.stringify(schema, null, 2)}\n`)'
```

El argumento `unrepresentable: "any"` mantiene la estructura de Zod y omite sus refinamientos personalizados no traducibles; por ello deben mantenerse sincronizadas la sección de validaciones adicionales y las pruebas. Comprueba el JSON de ejemplo con `TrainingPlanImportV1Schema` después de regenerar. Si una modificación no es retrocompatible, crear una versión nueva del formato y documentarla sin reinterpretar silenciosamente v1.

## Referencias de implementación

El contrato publicado reside en `@trakia/contracts`; el endpoint y flujo de revisión son responsabilidad del módulo `training-plan-imports`. Este documento permite generar y revisar un JSON sin abrir el código, pero estas referencias indican la fuente que deben consultar quienes mantienen TRAKIA.

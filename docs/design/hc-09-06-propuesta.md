# HC-09-06 — Propuesta visual de selección HIIT

Propuesta aprobada por el propietario el 2026-12-08, con encabezado simple «HIIT», sin explicación redundante ni contador inferior, botón de información independiente en cada tarjeta y «Confirmar y empezar» como única acción principal. Se conserva la separación visual entre trabajo, descanso activo y descanso pasivo.

La maqueta usa datos ficticios solo para ilustrar la jerarquía. Las tarjetas conservan el control informativo propio del componente existente; no se añaden proveedores ni activos de producción.

## Capturas móviles

- 375 px: [seleccion-375.png](evidence/hc-09-06/seleccion-375.png)
- 390 px: [seleccion-390.png](evidence/hc-09-06/seleccion-390.png)

## Archivos y módulos previstos

Alcance previsto y revisado tras la inspección:

- `apps/web/src/features/workout-execution/exercise-selection.ts`: incluir las apariciones de fases HIIT con ejercicio y resolver los objetivos efectivos de sus alternativas.
- `apps/web/src/features/workout-execution/online-interval-flow.ts` y `views/OnlineIntervalExecutionView.vue`: insertar la confirmación inicial antes de la primera transición; después, presentar el ejercicio y objetivos de la fase activa usando la selección persistida, sin alterar el temporizador ni las transiciones.
- `apps/web/src/features/workout-execution/components/WorkoutExerciseSelectionPanel.vue`, `ExerciseMediaCard.vue`, `ExerciseMediaDetail.vue`: reutilización esperada sin componentes multimedia específicos de HIIT; posibles ajustes compartidos solo si la integración los requiere.
- `apps/api/src/modules/workouts/workout-execution-start.service.ts`: validar selección por snapshot/estado y usarla al generar resultados HIIT, únicamente si las operaciones existentes no cubren la modalidad.
- `packages/contracts/src/workout-executions/*`: contratos de selección y resultados solo si se demuestra que los actuales no expresan las apariciones/fases HIIT.
- Pruebas existentes de contracts, `workouts` API, integración y frontend bajo `packages/contracts`, `apps/api` y `apps/web`.
- `docs/tasks/HC-09/HC-09-06.md`, `docs/tasks/HC-09/README.md` y `docs/progress.md` para alcance, evidencia y estado.

Persistencia prevista: endpoint y almacenamiento JSONB de selecciones existentes, sin tabla ni migración salvo necesidad demostrada. No se modificarán superficies productivas antes de la aprobación visual.

## Decisiones pendientes para revisión

- Grupos de fases con ejercicio y sus duraciones; descanso pasivo en fila propia sin tarjeta ni selección.
- El detalle multimedia conserva navegación de ida y vuelta al botón informativo de su tarjeta y no confirma ni altera selecciones.
- La propuesta elimina textos explicativos redundantes y el contador inferior.

El prototipo no incluye el ejecutor activo: su jerarquía y controles permanecen como están. La maqueta simplificada conserva la paleta y tipografía documentadas. La revisión final de Impeccable detectó y corrigió el padding del pie; dos valores de color calculados desde mezclas de tokens semánticos tienen ignores exactos en `.impeccable/config.json`. El detector no encontró anti-patrones restantes en la maqueta; para las vistas Vue aplicó solo reglas regex.

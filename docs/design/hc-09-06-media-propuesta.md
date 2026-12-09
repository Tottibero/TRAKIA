# HC-09-06 — Multimedia dentro del ejecutor

## Hallazgo

La prueba manual confirmó que el ejecutor HIIT abre directamente cuando el bloque carece de alternativas, pero en ese recorrido no muestra multimedia ni ofrece el botón de información. La inspección encontró la misma carencia en fuerza, superseries, circuitos y AMRAP: `ExerciseMediaCard` y `ExerciseMediaDetail` solo se montan desde el panel de selección, y las vistas productivas no los muestran durante la ejecución.

## Propuesta

- Mantener el acceso directo actual si no hay alternativas.
- Mostrar una tarjeta compacta, de solo lectura, junto al ejercicio activo. En HIIT y fuerza aparece para la fase o serie actual; circuitos y AMRAP muestran una por ejercicio que ya figura en sus listas.
- Usar la imagen disponible y el fallback de categoría existentes, junto con un botón de información independiente por ejercicio.
- Al abrir información, reutilizar `ExerciseMediaDetail`, el enriquecimiento/caché de HC-09 y su retorno al botón. La lectura no cambia selecciones ni estado del ejecutor; el timer continúa.
- En descanso pasivo HIIT no se muestra ejercicio ni botón de información.

La maqueta mantiene el timer y las acciones actuales y muestra el contenido multimedia debajo de ejercicio y objetivos. Incluye la vista con el detalle abierto para revisar que el timer sigue visible y cambia mientras se consulta.

Impeccable detectó padding insuficiente en el tile de vídeo; se corrigió. Se conservaron la escala de 72 px y la fuente mono existentes en el ejecutor mediante ignores exactos de valor, sin dejar anti-patrones detectados.

## Capturas móviles

- 375 px: [ejecutor multimedia](evidence/hc-09-06-media/media-375.png)
- 390 px: [ejecutor multimedia](evidence/hc-09-06-media/media-390.png)
- 390 px: [detalle abierto](evidence/hc-09-06-media/media-detail-390.png)

## Implementación

La propuesta fue aprobada expresamente por el propietario el 2026-12-09. Se implementó reutilizando `ExerciseMediaCard`, `ExerciseMediaDetail`, `useExecutionExerciseEnrichment` y las claves de consulta existentes. La tarjeta admite lectura sin selección y `WorkoutExecutionExerciseMedia.vue` ofrece consulta/detalle compartidos para HIIT, fuerza, listas de circuito/superserie y AMRAP. El acceso directo sin alternativas se conserva, y la máquina de estados y los temporizadores no cambiaron.

## Estado y límites de evidencia

La aprobación visual y la implementación están completas. Las capturas enlazadas son de una maqueta aislada. La prueba manual de las superficies productivas y la auditoría arquitectónica independiente siguen pendientes; la tarea continúa en revisión.

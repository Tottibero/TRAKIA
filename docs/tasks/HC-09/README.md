# HC-09 — Enriquecimiento visual de ejercicios

Este bloque incorpora información e imágenes externas de ejercicios y selección de alternativas durante la ejecución. La planificación importada conserva la autoridad sobre las alternativas; el ejecutor online y sus resultados siguen siendo la fuente de verdad de la sesión.

| Tarea | Estado | Objetivo |
| --- | --- | --- |
| [HC-09-01](HC-09-01.md) | Completada | Diseño técnico/funcional; verificaciones documentales y auditoría arquitectónica sin hallazgos bloqueantes; aceptación registrada. |
| [HC-09-02](HC-09-02.md) | Completada | Integración backend autenticada con wger; verificaciones locales y auditoría arquitectónica sin bloqueos. Recomendación no bloqueante aceptada; revisión legal de atribución pendiente. |
| [HC-09-03](HC-09-03.md) | Completada | Componentes multimedia reutilizables y consultas separadas catálogo/snapshot; `pnpm check`, smoke Chrome y auditoría arquitectónica sin hallazgos. Aceptación registrada en el commit local. |
| [HC-09-04](HC-09-04.md) | Completada | Selección persistida de alternativas en fuerza y superseries; `pnpm check`, integración `trakia_test` y auditoría arquitectónica sin hallazgos. Aceptación registrada en el cierre local. |
| [HC-09-05](HC-09-05.md) | Completada | Aceptación funcional/visual, `pnpm check`, integración `trakia_test` y auditoría arquitectónica sin hallazgos; cierre local registrado. |
| [HC-09-05b](HC-09-05b.md) | Completada | Registro AMRAP simplificado, objetivos editables en un envío y reconciliación idempotente; `pnpm check`, integración `trakia_test` y auditoría arquitectónica favorables. La repetición manual posterior al último cambio queda como seguimiento. |
| [HC-09-06](HC-09-06.md) | Completada | Alternativas HIIT, RPE en descansos activos y multimedia compartida de ejecución para cinco modalidades; verificaciones automáticas y auditoría arquitectónica satisfactorias. Prueba manual aceptada por el propietario; cierre local registrado. |
| [HC-09-07](HC-09-07.md) | Completada | Suites completas e integración `trakia_test` satisfactorias; auditoría arquitectónica sin impacto ni hallazgos. Aceptación funcional/visual y limitaciones no bloqueantes registradas; cierre local autorizado. |

Las dependencias y decisiones abiertas están en [el diseño](exercise-enrichment-design.md). HC-09-07 completa la verificación integral del bloque: las pruebas locales e integración pasan, la auditoría arquitectónica concluye «sin impacto arquitectónico» y el propietario acepta funcional y visualmente HC-09 tras las pruebas manuales realizadas durante sus tareas. Las limitaciones listadas en HC-09-07 quedan aceptadas como no bloqueantes. El cierre se registra en un commit local; la publicación, PR y merge siguen pendientes.

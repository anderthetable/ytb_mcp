# Plan de Implementación — YouTube Intelligence MCP

Estados de tarea permitidos: `Pendiente` | `En progreso` | `Completada` | `Bloqueada`.

---

## Fase 0 — Auditoría inicial y planificación

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 0.1 | Inventariar archivos, dependencias y estado de Git | Completada | Verificado Node 24.21.0, MCP SDK 1.30.0, `@googleapis/youtube` 34.0.0, Express 5.2.1, Zod 4.4.3. |
| 0.2 | Auditar flujo de peticiones, transporte MCP, cuota, seguridad y Vercel | Completada | Documentado en `docs/AUDIT.md`. |
| 0.3 | Definir pruebas de regresión para herramientas existentes | Completada | Especificadas en `docs/AUDIT.md`. |
| 0.4 | Crear `docs/AUDIT.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md` | Completada | Documentación inicial creada. |

---

## Fase 1 — Refactorización y arquitectura

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 1.1 | Centralizar configuración y validación de entorno (`src/config/env.js`, `.env.example`) | Completada | Soporta configuración inyectable para tests y validación estricta de `YOUTUBE_API_KEY`. |
| 1.2 | Crear sistema de respuestas MCP (`src/mcp/responses.js`) y factoría de servidor (`src/mcp/createServer.js`) | Completada | Incluye `isError` consistente y respuestas JSON compatibles. |
| 1.3 | Separar aplicación Express (`src/createApp.js`) del arranque HTTP (`src/server.js`) y compatibilidad serverless (`api/index.js`, `vercel.json`) | Completada | `src/createApp.js` exporta `createApp`; `src/server.js` arranca servidor local; `api/index.js` + `vercel.json` enrutan Vercel sin ambigüedad de autodetección. |
| 1.4 | Centralizar cliente y peticiones a YouTube (`src/services/youtube.js`) | Completada | Encapsula `search.list`, `videos.list`, `channels.list`, `playlistItems.list`, con soporte de inyección para mocks. |
| 1.5 | Implementar normalizadores reutilizables (`src/normalizers/common.js`, `src/normalizers/video.js`, `src/normalizers/channel.js`) | Completada | Elimina la triple duplicación de normalización de vídeos. |
| 1.6 | Modularizar herramientas existentes en `src/tools/` (`index.js`, `videos/`, `channels/`) | Completada | Conserva nombres y parámetros exactos de las 4 herramientas existentes. |

---

## Fase 2 — Correcciones y robustez

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 2.1 | Implementar sistema consistente de errores (`src/utils/errors.js`) y middleware (`src/middleware/errorHandler.js`) | Completada | Códigos: `INVALID_INPUT`, `NOT_FOUND`, `UNAUTHORIZED`, `FORBIDDEN`, `QUOTA_EXCEEDED`, `RATE_LIMITED`, `UPSTREAM_ERROR`, `TIMEOUT`, `INTERNAL_ERROR`. Sin fuga de credenciales ni stack traces. |
| 2.2 | Mejorar extracción y validación estricta de identificadores (`src/utils/identifiers.js`) | Completada | Vídeos (`watch`, `youtu.be`, `shorts`, `embed`, `live`, ID), canales (`UC...`, `@handle`, URLs), playlists (`list=`, ID). Rechaza parciales. |
| 2.3 | Mejorar parser de duración ISO 8601 (`src/utils/duration.js`) | Completada | Soporta días y >24h; valores ausentes o inválidos devuelven `null` en `seconds`/`formatted` en vez de `0`. |
| 2.4 | Corregir estadísticas ausentes/ocultas (`null` en vez de `0`) y preservar `hiddenSubscriberCount` | Completada | Aplicado en normalizadores de vídeo y canal. |
| 2.5 | Añadir timeouts y reintentos limitados con backoff exponencial solo para errores transitorios | Completada | Reintenta solo 429/5xx/red/timeout; nunca reintenta 400/401/403 `quotaExceeded`/404. |
| 2.6 | Optimizar resolución de canales para evitar llamada redundante de cuota | Completada | Resolución por `@handle` obtiene `snippet,statistics,contentDetails` en 1 llamada. |
| 2.7 | Implementar pruebas unitarias y de integración con mocks (`node:test`) y actualizar documentación | Completada | 25/25 pruebas pasando (`tests/unit/*.test.js` + `tests/integration/mcpTools.test.js`) con mocks e integración HTTP MCP; sin consumo real de cuota. |

---

## Fase 3 — Seguridad y eficiencia

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 3.1 | Implementar autenticación Bearer opcional / compatibilidad remota (`src/middleware/auth.js`) | Completada | Verificación en tiempo constante (`MCP_AUTH_TOKEN`); requisitos OAuth 2.1 documentados en ADR-009. |
| 3.2 | Implementar rate limiting configurable y presupuestos por invocación (`src/middleware/rateLimit.js`) | Completada | Límites por IP, concurrencia, `MAX_YT_REQUESTS_PER_CALL`, `MAX_QUOTA_PER_CALL`, `MAX_PAGES_PER_OPERATION`. |
| 3.3 | Implementar abstracción de caché en memoria con TTL y deduplicación (`src/services/cache.js`) | Completada | Caché LRU+TTL con claves deterministas, deduplicación en vuelo e interfaz intercambiable. |
| 3.4 | Centralizar estimación y registro de cuota (`src/services/quota.js`) y logs estructurados (`src/utils/logger.js`) | Completada | Contexto `AsyncLocalStorage`, diferenciación explícita de cuota estimada vs reportada por Google, redacción de secretos. |

---

## Fase 4 — Mejora de herramientas MCP existentes

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 4.1 | Añadir `pageToken`/`nextPageToken` y filtros oficiales adicionales donde corresponda | Completada | Filtros oficiales en `search_youtube_videos` + `src/utils/dates.js`. |
| 4.2 | Implementar `detailLevel` (`minimal`, `standard`, `full`) para control de tamaño de respuesta | Completada | Integrado en `normalizeVideo`, `normalizeChannel` y herramientas. |
| 4.3 | Añadir `outputSchema`, `structuredContent` y `annotations` MCP | Completada | Esquemas Zod en `src/normalizers/schemas.js` manteniendo `content` textual compatible. |
| 4.4 | Gestionar vídeos eliminados/privados y preservar orden original de búsqueda | Completada | `mapOrderedVideos` preserva orden y reporta `unavailableVideoIds` / `unavailableCount`. |

---

## Fase 5 — Nuevas herramientas de recopilación

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 5.1 | `get_videos_batch` | Completada | Batching de 50 IDs, deduplicación, orden preservado y reporte de `notFoundIds`. |
| 5.2 | `search_youtube_channels` | Completada | Búsqueda + enriquecimiento por lotes con `channels.list`. |
| 5.3 | `get_video_comments` | Completada | Hilos principales, `includeReplies` con `repliesTruncated`, gestión de comentarios deshabilitados. |
| 5.4 | `get_playlist_info` y `get_playlist_videos` | Completada | Paginación, estadísticas y normalizador `src/normalizers/playlist.js`. |
| 5.5 | Investigar e implementar `get_trending_videos` (`videos.list` `chart=mostPopular`) | Completada | Expone `regionCode` y `scopeNote` explícito aclarando alcance regional. |
| 5.6 | Investigar transcripciones y crear `docs/TRANSCRIPTS_RESEARCH.md` | Completada | Herramienta `get_video_transcript` dejada pendiente por restricciones oficiales de OAuth 2.0 en `captions.download`. |

---

## Fase 6 — Motor de análisis estadístico

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 6.1 | Revisar políticas de YouTube API sobre almacenamiento, combinación y presentación de métricas | Completada | Documentado en `docs/DECISIONS.md` (ADR-011) y `docs/HISTORICAL_STORAGE_DESIGN.md`. |
| 6.2 | Implementar funciones puras estadísticas (`src/analytics/statistics.js`, `metrics.js`, `outliers.js`) | Completada | Media, mediana, percentiles, IQR, desviación estándar, agrupación temporal, métricas derivadas sin datos inventados. |

---

## Fase 7 — Herramientas MCP analíticas

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 7.1 | `analyze_channel` | Completada | Frecuencia, distribuciones, top/bottom vídeos y limitaciones de muestra. |
| 7.2 | `find_outlier_videos` | Completada | Detección por buckets de duración o mediana global con guarda de muestra mínima. |
| 7.3 | `compare_channels` | Completada | Comparación homogénea con normalización temporal y advertencias de comparabilidad. |
| 7.4 | `analyze_niche` | Completada | Investigación exploratoria con presupuesto de cuota y sesgos declarados, sin métricas inventadas. |

---

## Fase 8 — Almacenamiento histórico

| ID | Tarea | Estado | Notas |
| --- | --- | --- | --- |
| 8.1 | Investigar políticas de retención/actualización de YouTube y diseñar esquema (`docs/HISTORICAL_STORAGE_DESIGN.md`) | Completada | Diseño documentado; implementación de BD **Bloqueada / Pendiente de aprobación explícita**. |
| 8.2 | Implementar capa de persistencia histórica (`SQLite` local / BD serverless) | Bloqueada | Requiere aprobación explícita antes de introducir base de datos o infraestructura externa. |

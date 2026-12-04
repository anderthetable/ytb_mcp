# Roadmap — YouTube Intelligence MCP

## Capacidades implementadas (Fases 0–7)

### Núcleo, Seguridad y Eficiencia (Fases 1–3)
- Transporte MCP Streamable HTTP stateless (`POST /mcp`) + healthcheck (`GET /health`).
- Arquitectura modular (`config`, `mcp`, `middleware`, `services`, `normalizers`, `analytics`, `tools`, `utils`).
- Validación estricta de identificadores, parser ISO 8601 completo y valores desconocidos/ocultos como `null`.
- Taxonomía consistente de errores (`isError: true`), timeouts y reintentos con backoff exponencial en errores transitorios.
- Autenticación Bearer opcional (`MCP_AUTH_TOKEN`), rate limiting y control de concurrencia, presupuestos de llamadas/cuota por invocación, caché LRU+TTL con deduplicación en vuelo, tracker de cuota estimada y logs JSON estructurados sin secretos.

### Herramientas de Recopilación (Fases 4–5)
- `search_youtube_videos`: búsqueda paginada con filtros oficiales, `detailLevel`, `structuredContent` y reporte de vídeos no disponibles.
- `get_youtube_video`: obtención de metadatos y estadísticas por ID o URL con `detailLevel`.
- `get_videos_batch`: lotes de hasta 100 entradas (agrupadas de 50 en 50), deduplicación, orden preservado y reporte de `notFoundIds`.
- `get_trending_videos`: listado regional oficial (`chart=mostPopular`) con nota explícita de alcance regional.
- `get_youtube_channel`: obtención de canal por ID, `@handle` o URL en 1 unidad de cuota.
- `get_channel_videos`: publicaciones del canal con paginación y detección de elementos omitidos.
- `search_youtube_channels`: búsqueda de canales enriquecida por lotes con estadísticas.
- `get_video_comments`: hilos de comentarios con soporte opcional de respuestas parciales y gestión de comentarios deshabilitados.
- `get_playlist_info` y `get_playlist_videos`: metadatos y vídeos de playlist paginados y enriquecidos.

### Motor Estadístico y Herramientas Analíticas (Fases 6–7)
- Motor estadístico puro (`statistics.js`, `metrics.js`, `outliers.js`) independiente de MCP.
- `analyze_channel`: cadencia de publicación, distribución de duraciones/vistas/interacción y limitaciones de muestra.
- `find_outlier_videos`: detección de vídeos atípicos frente a comparables con guarda de muestra mínima.
- `compare_channels`: comparación homogénea entre 2–5 canales con advertencias explícitas de comparabilidad.
- `analyze_niche`: investigación exploratoria dentro de presupuesto de cuota sin métricas inventadas.

---

## Pendiente / Sujeto a decisión

- **`get_video_transcript`** (Fase 5.6): documentada en [`docs/TRANSCRIPTS_RESEARCH.md`](TRANSCRIPTS_RESEARCH.md). Dejada pendiente porque `captions.download` exige OAuth 2.0 del propietario del vídeo y no existe acceso oficial con API Key para vídeos públicos de terceros.
- **Almacenamiento histórico** (Fase 8): diseño documentado en [`docs/HISTORICAL_STORAGE_DESIGN.md`](HISTORICAL_STORAGE_DESIGN.md); requiere aprobación explícita antes de introducir SQLite/BD externa.
- **OAuth 2.1 MCP y Redis distribuido**: recomendados si se evoluciona hacia un servicio público multiusuario o multi-instancia de alto tráfico.

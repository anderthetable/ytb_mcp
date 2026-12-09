# Registro de Decisiones Arquitectónicas (ADR) — YouTube Intelligence MCP

## ADR-001: Mantener JavaScript (ESM), Node.js y Express 5
- **Estado**: Aceptada
- **Contexto**: El proyecto parte de Node.js con `"type": "module"`, Express `5.2.1` y `@modelcontextprotocol/sdk` `1.30.0`.
- **Decisión**: Conservar JavaScript ESM y Express 5 sin migrar a TypeScript ni introducir frameworks alternativos.
- **Consecuencias**: Cero sobrecarga de compilación/transpilación en local y Vercel; validación de contratos mediante Zod en tiempo de ejecución y pruebas con `node:test`.

## ADR-002: Transporte MCP Streamable HTTP stateless como modo base
- **Estado**: Aceptada
- **Contexto**: `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` crea una instancia ligera de `McpServer` y transporte por petición POST `/mcp`.
- **Decisión**: Mantener el modo stateless por defecto para garantizar compatibilidad directa con entornos serverless como Vercel, encapsulado en `src/createApp.js` y `src/mcp/createServer.js`.
- **Consecuencias**: No depende de estado en memoria entre invocaciones HTTP; facilita pruebas de integración por HTTP sin sesiones acopladas.

## ADR-003: Separar aplicación Express (`src/createApp.js`) del arranque (`src/server.js`) y entrypoint Vercel (`server.js`)
- **Estado**: Aceptada
- **Contexto**: `server.js` ejecutaba `app.listen()` al nivel superior, bloqueando despliegues serverless. Además, el detector zero-config de Express en Vercel requiere que el entrypoint (`server.js`) importe `express` directamente y exporte `default app`, y colisionaba cuando existía `src/app.js` sin exportación por defecto.
- **Decisión**: Exponer `createApp()` en `src/createApp.js` (evitando el nombre reservado `src/app.js`), arrancar el servidor local en `src/server.js`, y hacer que `server.js` importe `express`, configure la app mediante `createApp({ app, config })` y haga `export default app` sin llamar a `listen()` cuando corre bajo serverless (`VERCEL`).
- **Consecuencias**: Compatibilidad total con `node server.js`, `npm start`, tests automatizados e importación serverless.

## ADR-004: Separación de extracción sintáctica de identificadores vs resolución remota
- **Estado**: Aceptada
- **Contexto**: `utils.js` mezclaba parsing de URLs con llamadas `yt.channels.list` en `resolveYouTubeChannel`.
- **Decisión**:
  - `src/utils/identifiers.js` realiza parsing y validación estricta de formato de forma pura y síncrona (vídeos, canales, playlists), devolviendo estructuras tipadas `{ kind, value, ... }` o `null`.
  - `src/services/youtube.js` ejecuta las llamadas HTTP necesarias para resolver `@handle` o `forUsername` (cuando aplique) usando `channels.list` con todos los `part` requeridos en una única petición siempre que sea posible.
- **Consecuencias**: Ahorra 1 unidad de cuota en `get_youtube_channel` y `get_channel_videos` al resolver `@handle`; permite pruebas unitarias exhaustivas de parsing sin red.

## ADR-005: Representación explícita de valores desconocidos como `null`
- **Estado**: Aceptada
- **Contexto**: El código original convertía duraciones inválidas/ausentes en `0` / `"0:00"` y estadísticas ausentes/ocultas (`commentCount`, `subscriberCount` con `hiddenSubscriberCount: true`) en `0`.
- **Decisión**:
  - Las estadísticas ausentes, ocultas o no numéricas se representan como `null`. En canales se expone explícitamente `hiddenSubscriberCount` (`boolean | null`).
  - `parseYouTubeDuration(duration)` devuelve `{ iso: duration ?? null, seconds: null, formatted: null }` cuando el valor falta o es inválido, reservando `0` / `"0:00"` únicamente para duraciones válidas de cero segundos (p. ej. `PT0S`, `P0D`).
- **Consecuencias**: Evita sesgos en analíticas futuras (Fases 6–7) y evita confundir "datos ocultos/no disponibles" con "cero".

## ADR-006: Taxonomía unificada de errores y uso de `isError: true` en MCP
- **Estado**: Aceptada
- **Contexto**: Los errores de validación o de API devolvían JSON normal sin `isError: true` o propagaban excepciones brutas de `googleapis`.
- **Decisión**: Definir `AppError` en `src/utils/errors.js` con códigos cerrados (`INVALID_INPUT`, `NOT_FOUND`, `UNAUTHORIZED`, `FORBIDDEN`, `QUOTA_EXCEEDED`, `RATE_LIMITED`, `UPSTREAM_ERROR`, `TIMEOUT`, `INTERNAL_ERROR`), mapear errores de Gaxios/YouTube API sin exponer claves ni stack traces, y responder en herramientas MCP con `isError: true` vía `src/mcp/responses.js`.
- **Consecuencias**: Los agentes IA distinguen inequívocamente un fallo de entrada, un recurso inexistente o un límite de cuota sin filtrar secretos.

## ADR-007: Timeouts y reintentos limitados únicamente para errores transitorios
- **Estado**: Aceptada
- **Contexto**: Las llamadas a YouTube no tenían límite de tiempo ni tolerancia ante fallos temporales de red/5xx.
- **Decisión**: Aplicar un timeout configurable por petición (`YOUTUBE_TIMEOUT_MS`, por defecto 10000 ms) y reintentos limitados (`YOUTUBE_MAX_RETRIES`, por defecto 2) con backoff exponencial y jitter únicamente para errores transitorios (timeouts, errores de red transitorios, HTTP `429` no por cuota diaria o `5xx`). Nunca reintentar `400`, `401`, `403` (`quotaExceeded` / `accessNotConfigured`) ni `404`.
- **Consecuencias**: Mayor resiliencia ante microcortes de YouTube API sin desperdiciar cuota ni bloquear indefinidamente invocaciones serverless.

## ADR-008: Uso del runner nativo `node:test`
- **Estado**: Aceptada
- **Contexto**: Node.js `v24.21.0` incluye `node:test` y `node:assert/strict`.
- **Decisión**: Usar `node:test` y `node:assert/strict` para pruebas unitarias y de integración con mocks, evitando añadir dependencias externas de testing.
- **Consecuencias**: Cero dependencias extra y ejecución rápida (`npm test`).

## ADR-009: Autenticación Bearer opcional para uso privado vs OAuth 2.1 MCP
- **Estado**: Aceptada
- **Contexto**: La especificación MCP de autorización contempla OAuth 2.1 con *Protected Resource Metadata* (RFC 9728) para integraciones públicas multiusuario. Sin embargo, para despliegues privados de un único operador resulta excesivo exigir un servidor de autorización OAuth externo.
- **Decisión**: Implementar middleware Bearer opcional (`MCP_AUTH_TOKEN` verificado con `crypto.timingSafeEqual` sobre hash SHA-256) para proteger `/mcp` en despliegues privados, dejando documentado que integraciones públicas multiusuario requerirán OAuth 2.1 conforme a la especificación MCP.
- **Consecuencias**: Seguridad inmediata en despliegues privados sin complejidad criptográfica propia ni dependencias externas.

## ADR-010: Caché en memoria LRU+TTL con deduplicación en vuelo
- **Estado**: Aceptada
- **Contexto**: Las búsquedas (`search.list`, 100 unidades) y consultas repetidas consumen cuota rápidamente. En serverless la memoria no persiste entre instancias, pero sí amortigua ráfagas dentro de instancias calientes y evita llamadas duplicadas concurrentes.
- **Decisión**: Diseñar `src/services/cache.js` con interfaz asíncrona (`get`, `set`, `getOrSet`), claves deterministas, expiración por tipo de recurso, expulsión LRU y deduplicación de promesas en vuelo (`inflight`). Cachear también vídeos individuales en `getVideosByIds` y `getChannelsByIds`.
- **Consecuencias**: Reutilización transversal de caché entre herramientas y posibilidad de sustituir el adaptador por Redis sin cambiar los servicios.

## ADR-011: Cumplimiento de políticas de YouTube API en analíticas y transcripciones
- **Estado**: Aceptada
- **Contexto**: YouTube API Services prohíbe presentar datos engañosos, ocultar limitaciones o eludir controles de autorización (como `captions.download` sobre vídeos ajenos).
- **Decisión**:
  - Dejar `get_video_transcript` pendiente hasta contar con autorización OAuth o método oficial autorizado (`docs/TRANSCRIPTS_RESEARCH.md`).
  - No inventar volumen de búsqueda, ingresos ni rentabilidad en `analyze_niche`.
  - No etiquetar automáticamente vídeos `<60s` como Shorts (usar buckets de duración neutrales).
  - Dejar la Fase 8 (base de datos histórica) en fase de diseño (`docs/HISTORICAL_STORAGE_DESIGN.md`) hasta aprobación explícita del usuario.
- **Consecuencias**: Base analítica honesta, auditable y compatible con los términos de servicio de YouTube.


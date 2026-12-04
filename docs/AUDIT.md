# Auditoría Técnica Inicial — YouTube Intelligence MCP

Fecha de auditoría: 2026-12-04  
Estado del repositorio al inicio: rama `master` (último commit `033ecc8 fix wrong site for return nextpagetoken`).

---

## 1. Inventario del repositorio

Archivos fuente existentes al inicio de la auditoría:

- `server.js` (530 líneas): servidor Express + definición completa del servidor MCP + registro de las 4 herramientas + transporte HTTP + arranque `app.listen`.
- `utils.js` (146 líneas): utilidades `parseYouTubeDuration`, `extractYouTubeVideoId` y `resolveYouTubeChannel`.
- `package.json`: paquete `"youtube-mcp"`, `"version": "1.0.0"`, `"type": "module"`, script `"start": "node server.js"`.
- `package-lock.json`: lockfile v3 (al instalar dependencias con `npm install`, `name` se alineó de `ytbd` a `youtube-mcp`).
- `.gitignore`: ignora `node_modules/` y `.env`.

### Versiones instaladas y entorno verificado

- **Node.js**: `v24.21.0` (gestionado con `fnm`), `npm` `11.19.0`.
- **`@modelcontextprotocol/sdk`**: `1.30.0` (incluye `McpServer`, `StreamableHTTPServerTransport`, soporte de `structuredContent`, `outputSchema`, `annotations`, `isError`, compatibilidad Zod v3/v4 vía `zod-compat.js`).
- **`@googleapis/youtube`**: `34.0.0` (cliente `youtube({ version: "v3", auth })`, tipado `youtube_v3`).
- **`express`**: `5.2.1` (Express 5 propaga automáticamente errores rechazados en handlers `async` al middleware de errores).
- **`zod`**: `4.4.3` (Zod v4).
- **`dotenv`**: `17.4.2`.

---

## 2. Funcionalidades existentes

### Endpoints HTTP (`server.js`)

| Método y ruta | Comportamiento actual | Observaciones |
| --- | --- | --- |
| `POST /mcp` | Instancia `McpServer` + `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` por petición, conecta y delega en `transport.handleRequest(req, res, req.body)`. | Modo stateless adecuado para serverless. Falta gestión explícita de errores y cierre seguro ante fallos. |
| `GET /health` | Devuelve `{ status: "ok", service: "youtube-mcp" }`. | Funcional como healthcheck básico. |

### Herramientas MCP registradas

1. **`search_youtube_videos`** (`server.js:26-159`):
   - Parámetros: `query`, `maxResults` (1..50, default 20), `order` (`relevance | date | viewCount | rating`), `publishedAfter` (ISO datetime), `publishedBefore` (ISO datetime), `videoDuration` (`any | short | medium | long`), `regionCode` (2 letras), `language`.
   - Flujo: `yt.search.list` -> extrae `videoIds` -> si hay resultados, llama a `yt.videos.list` -> devuelve JSON serializado en `content[0].text`.
2. **`get_youtube_video`** (`server.js:161-249`):
   - Parámetros: `video` (ID o URL).
   - Flujo: `extractYouTubeVideoId(video)` -> `yt.videos.list` -> devuelve metadatos y estadísticas.
3. **`get_youtube_channel`** (`server.js:251-347`):
   - Parámetros: `channel` (ID `UC...`, `@handle` o URL).
   - Flujo: `resolveYouTubeChannel(yt, channel)` -> `yt.channels.list` -> devuelve datos del canal, estadísticas y `uploadsPlaylistId`.
4. **`get_channel_videos`** (`server.js:349-499`):
   - Parámetros: `channel`, `maxResults` (1..50, default 10), `pageToken` (opcional).
   - Flujo: `resolveYouTubeChannel` -> `yt.channels.list` (`contentDetails`) -> `yt.playlistItems.list` -> `yt.videos.list`.

---

## 3. Problemas de arquitectura y duplicación

1. **Monolito en `server.js`**:
   - Mezcla configuración (`dotenv`, `PORT`), cliente de YouTube, definiciones de herramientas MCP, normalización de datos, aplicación Express, transporte MCP y arranque (`app.listen`).
   - Imposibilita probar herramientas de forma aislada o reutilizar el cliente de YouTube con mocks.
2. **Normalización de vídeos duplicada 3 veces**:
   - `search_youtube_videos` (líneas 127-144), `get_youtube_video` (líneas 220-244) y `get_channel_videos` (líneas 457-483) repiten manualmente el mismo mapeo de `snippet`, `contentDetails` y `statistics`.
3. **Acoplamiento directo al cliente `@googleapis/youtube`**:
   - No existe capa de servicio (`services/youtube.js`), lo que impide centralizar timeouts, reintentos, mapeo de errores, métricas de cuota y futura caché.
4. **Respuestas MCP sin formato centralizado ni `structuredContent`**:
   - Aunque `@modelcontextprotocol/sdk@1.30.0` soporta `isError`, `structuredContent`, `outputSchema` y `annotations`, las herramientas devuelven únicamente `content: [{ type: "text", text: JSON.stringify(...) }]`.

---

## 4. Bugs y debilidades funcionales detectadas

### 4.1. Identificadores y URLs (`utils.js`)

- **`extractYouTubeVideoId`**:
  - No valida el tipo de entrada (`input.trim()` lanzaría `TypeError` si no fuera string).
  - No valida protocolo (`http:` / `https:`), aceptando esquemas arbitrarios si son parseables por `new URL()`.
  - No soporta URLs de directos (`/live/<id>`), ni dominios legítimos adicionales como `music.youtube.com` o `www.youtube-nocookie.com` (embed).
  - **Aceptación parcial de IDs inválidos**: las expresiones `/^\/shorts\/([a-zA-Z0-9_-]{11})/` y `/^\/embed\/([a-zA-Z0-9_-]{11})/` carecen de ancla final, por lo que `https://www.youtube.com/shorts/dQw4w9WgXcQEXTRA` extrae erróneamente `dQw4w9WgXcQ`.
  - En `/watch`, no comprueba el `pathname`, aceptando `https://www.youtube.com/cualquiercosa?v=dQw4w9WgXcQ`.
  - En `youtu.be/<id>/extra`, ignora segmentos extra en lugar de rechazar rutas malformadas o distinguir claramente.
- **`resolveYouTubeChannel`**:
  - En `/channel/(UC...)`, falta ancla final en el regex (`/channel/UC...EXTRA` sería aceptado parcialmente).
  - `@handle` no se valida sintácticamente antes de enviarlo a la API y una URL `/@handle` no valida segmentos inválidos posteriores.
  - No separa la extracción/validación sintáctica (pura y testeable sin red) de la resolución remota vía API (`forHandle`, `forUsername`).
  - No diferencia identificador inválido de recurso inexistente ni de error de red/cuota (si `yt.channels.list` falla, la excepción se propaga sin clasificar).
- **Playlists**:
  - No existe extracción ni validación de IDs o URLs de playlists.

### 4.2. Duraciones (`parseYouTubeDuration`)

- Solo contempla `PT...H...M...S`; falla con duraciones que incluyen días (`P1DT2H3M4S`, `P2D`), devolviendo `seconds: 0` y `formatted: "0:00"`.
- `"PT"` sin componentes coincide con el regex porque los tres grupos son opcionales.
- Si `duration` falta (`undefined`, `null`, `""`, p. ej. directos en curso) o es inválido, devuelve silenciosamente `seconds: 0` y `formatted: "0:00"`, confundiendo dato desconocido con duración cero.

### 4.3. Estadísticas y valores desconocidos

- `search_youtube_videos`, `get_youtube_video` y `get_channel_videos` usan `Number(video.statistics?.commentCount ?? 0)` y similares:
  - Cuando un vídeo tiene comentarios deshabilitados o una estadística no está presente, la API de YouTube omite el campo y el servidor devuelve `0` en lugar de `null`.
- `get_youtube_channel` usa `Number(channelData.statistics?.subscriberCount ?? 0)`:
  - Cuando `hiddenSubscriberCount` es `true`, devuelve `0` suscriptores y oculta el indicador `hiddenSubscriberCount`, induciendo conclusiones falsas.

### 4.4. Manejo de errores y respuestas MCP

- Los errores de entrada inválida o recurso no encontrado devuelven `{ error: ... }` **sin `isError: true`**, por lo que el cliente MCP los interpreta como éxito.
- Las excepciones de `@googleapis/youtube` (cuota agotada `403`, clave inválida `400/401/403`, rate limit `429`, errores 5xx, timeouts) no se capturan ni se normalizan; el SDK devuelve el `error.message` bruto, con riesgo de exponer detalles internos o URLs de petición.
- No hay timeouts configurados ni reintentos con backoff exponencial para errores transitorios.

### 4.5. Inconsistencias en respuestas

- `search_youtube_videos` devuelve `{ query, videos: [] }` cuando no hay resultados, pero `{ query, count, videos }` cuando sí hay (falta `count: 0` y `nextPageToken`).
- `get_channel_videos` ignora silenciosamente vídeos privados/eliminados que aparecen en `playlistItems` pero no en `videos.list`, y devuelve `count: videos.length` sin indicar si hubo omisiones.

---

## 5. Análisis de consumo de cuota (YouTube Data API v3)

Costes oficiales por llamada de lectura relevantes:

- `search.list`: **100 unidades**
- `videos.list`: **1 unidad**
- `channels.list`: **1 unidad**
- `playlistItems.list`: **1 unidad**

Consumo actual por herramienta:

| Herramienta | Llamadas ejecutadas | Coste estimado | Desperdicio detectado |
| --- | --- | --- | --- |
| `search_youtube_videos` | `search.list` (100) + `videos.list` (1) | **101 unidades** (100 si vacío) | Ninguno en flujo básico; sin caché ni presupuesto máximo. |
| `get_youtube_video` | `videos.list` (1) | **1 unidad** | Ninguno si el ID es válido. |
| `get_youtube_channel` | `UC...`: `channels.list` (1). `@handle`/URL: `channels.list(forHandle)` (1) + `channels.list(id)` (1) | **1–2 unidades** | **Llamada redundante**: al resolver `@handle`, puede solicitar `part: ["snippet", "statistics", "contentDetails"]` en la primera llamada (1 unidad en lugar de 2). |
| `get_channel_videos` | `resolve` (0–1) + `channels.list` (1) + `playlistItems.list` (1) + `videos.list` (1) | **3–4 unidades** | **Llamada redundante** al resolver `@handle` (puede obtener `contentDetails` en la misma llamada `forHandle`: ahorro de 1 unidad). |

---

## 6. Seguridad y compatibilidad con Vercel / Serverless

### Seguridad

1. **Sin validación de `YOUTUBE_API_KEY` al inicio**: si falta la variable, el servidor arranca igualmente y falla en tiempo de ejecución.
2. **Sin autenticación en `/mcp`**: cualquier cliente que alcance el endpoint puede consumir la cuota de YouTube del propietario (previsto para Fase 3).
3. **Sin rate limiting ni límites de concurrencia** (previsto para Fase 3).
4. **Riesgo de fuga de detalles internos**: `@googleapis/youtube` / `gaxios` puede incluir metadatos HTTP en errores no sanitizados si no se interceptan y normalizan antes de responder.
5. **Sin protección explícita contra DNS rebinding** en entornos locales (previsto evaluar/integrar en Fase 3).

### Compatibilidad con Vercel / Serverless

1. **`app.listen(PORT)` ejecutado incondicionalmente** al importar `server.js`: en funciones serverless (como Vercel), la plataforma importa el handler Express y gestiona el puerto por sí misma; ejecutar `listen()` en el módulo de la app provoca conflictos o comportamientos indebidos.
2. **Falta separación `app` vs `server`** (necesaria para exportar `app` hacia `api/index.js` o similar y para tests HTTP).
3. **Transporte stateless**: el uso actual de `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` **sí es compatible** con serverless y debe conservarse como comportamiento por defecto.
4. **Cierre en `POST /mcp`**: actualmente `res.on("close", ...)` cierra `transport` y `server`, lo cual es correcto para stateless, pero debe manejar errores de `server.connect()` / `transport.handleRequest()` antes de enviar cabeceras o cerrarse en `finish`/`error`.

---

## 7. Pruebas de regresión definidas para herramientas existentes

Antes de añadir nuevas herramientas (Fases 4+), la refactorización de Fases 1 y 2 debe garantizar mediante pruebas automatizadas con mocks (sin consumir cuota real):

1. **`search_youtube_videos`**:
   - Búsqueda con resultados válidos devuelve `videos` con campos compatibles (`id`, `title`, `url`, `channel`, `channelId`, `publishedAt`, `description`, `thumbnail`, `tags`, `duration`, `statistics`).
   - Búsqueda sin resultados devuelve `count: 0` y `videos: []` sin llamar a `videos.list`.
   - Estadísticas ausentes (p. ej. `commentCount` omitido) se representan como `null`, no `0`.
   - Preserva compatibilidad de parámetros actuales (`query`, `maxResults`, `order`, `publishedAfter`, `publishedBefore`, `videoDuration`, `regionCode`, `language`).
2. **`get_youtube_video`**:
   - Acepta ID directo, `youtube.com/watch?v=...`, `youtu.be/...`, `youtube.com/shorts/...`, `youtube.com/embed/...` y `youtube.com/live/...`.
   - Rechaza IDs parcialmente válidos con `isError: true` y código `INVALID_INPUT`.
   - Vídeo inexistente devuelve `isError: true` y código `NOT_FOUND`.
   - Duración ausente/inválida no se convierte en `0` ni `"0:00"`.
3. **`get_youtube_channel`**:
   - Acepta ID `UC...`, `@handle`, URL `/channel/UC...` y URL `/@handle`.
   - Resuelve `@handle` en 1 sola llamada `channels.list` (optimización de cuota).
   - Suscriptores ocultos (`hiddenSubscriberCount: true`) devuelven `subscribers: null` y preservan `hiddenSubscriberCount: true`.
   - Entrada inválida -> `INVALID_INPUT`; canal inexistente -> `NOT_FOUND`.
4. **`get_channel_videos`**:
   - Devuelve `channelId`, `count`, `nextPageToken`, `videos` manteniendo compatibilidad y paginación con `pageToken`.
   - Si el canal no tiene playlist `uploads` o no devuelve vídeos, responde de forma controlada.
5. **Transporte HTTP `/mcp` y `/health`**:
   - `GET /health` responde `200 OK` con `{ status: "ok", service: "youtube-mcp" }`.
   - `POST /mcp` permite `initialize`, `tools/list` y `tools/call` mediante `StreamableHTTPServerTransport` stateless.
   - Errores internos o de YouTube (403 cuota, 429, 500, timeout) no exponen API keys ni stack traces.

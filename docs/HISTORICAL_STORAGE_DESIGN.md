# Diseño de Almacenamiento Histórico (Fase 8 — Pendiente de Aprobación)

> **Estado**: Diseño arquitectónico previo. No se ha introducido ninguna base de datos ni dependencia de infraestructura externa, en cumplimiento de la restricción de aprobación previa.

---

## 1. Restricciones y políticas de YouTube API Services

Antes de almacenar datos de YouTube Data API v3 de forma persistente deben observarse las políticas vigentes de Google / YouTube API Services Developer Policies:

1. **Frescura y retención (Caching / Refresh / Deletion)**:
   - Los datos obtenidos de la API de YouTube no deben conservarse indefinidamente de forma obsoleta: la política estándar exige refrescar periódicamente los metadatos/estadísticas almacenados (típicamente ventanas máximas de 30 días para datos autorizados de API, o eliminación si dejan de actualizarse o se revoca el acceso).
   - Cuando un recurso se vuelve privado o se elimina en YouTube (`videos.list` deja de devolverlo), el registro histórico no debe seguir presentándose como vídeo público activo ni exponer contenido eliminado; debe marcarse como `unavailable` / purgarse según política.
2. **Transparencia entre datos observados y estimaciones**:
   - Cada captura (`video_snapshots`, `channel_snapshots`) debe guardar el `captured_at` exacto en UTC.
   - Los incrementos entre capturas (`delta_views`, `delta_subscribers`, `growth_rate`) son **deltas observados entre dos instantes**, no mediciones en tiempo real ni estimaciones de ingresos/audiencia futura.
3. **Prohibición de reconstrucción de datos no autorizados o reemplazo de YouTube Analytics**:
   - No derivar métricas monetarias ni demográficas privadas.

---

## 2. Entidades candidatas

```text
videos
  - video_id (PK)
  - channel_id (FK -> channels.channel_id)
  - title, published_at, duration_seconds
  - status ('public' | 'unavailable')
  - first_seen_at, last_refreshed_at

channels
  - channel_id (PK)
  - title, custom_url, uploads_playlist_id, published_at
  - hidden_subscriber_count (boolean)
  - first_seen_at, last_refreshed_at

video_snapshots
  - id (PK)
  - video_id (FK -> videos.video_id)
  - captured_at (UTC timestamp, indexado)
  - view_count, like_count, comment_count (nullable)

channel_snapshots
  - id (PK)
  - channel_id (FK -> channels.channel_id)
  - captured_at (UTC timestamp, indexado)
  - subscriber_count (nullable si hidden), view_count, video_count

search_queries
  - id (PK)
  - query_hash, query_text, filters_json, executed_at

search_results
  - id (PK)
  - search_query_id (FK), rank_position, video_id, channel_id

tracked_resources
  - id (PK)
  - resource_type ('video' | 'channel' | 'playlist')
  - resource_id, refresh_interval_minutes, active, retention_days, last_synced_at
```

---

## 3. Métricas habilitadas tras la aprobación

Con al menos dos snapshots separados en el tiempo (`t1 < t2`) para un mismo recurso:

- **Delta observado de visualizaciones**: `views(t2) - views(t1)` y tasa media del intervalo `(views(t2) - views(t1)) / days(t2 - t1)`.
- **Crecimiento observado de suscriptores**: solo si `hidden_subscriber_count` es `false` en ambos instantes.
- **Evolución de interacción**: cambios en `like_count`, `comment_count` y `engagementRate` entre capturas.
- **Aceleración**: comparación de velocidad media entre el intervalo reciente `[t2, t3]` y el previo `[t1, t2]` (requiere `>= 3` capturas).

---

## 4. Opciones de persistencia evaluadas

| Entorno | Tecnología recomendada | Pros | Contras / Consideraciones |
| --- | --- | --- | --- |
| **Desarrollo local** | SQLite (`node:sqlite` integrado en Node 24 o `better-sqlite3`) | Cero infraestructura externa, rápido, transaccional | Archivo local no persistente en funciones serverless efímeras como Vercel |
| **Producción Serverless (Vercel)** | Turso / libSQL o PostgreSQL gestionado (Neon / Supabase) | Compatible con serverless HTTP/edge, persistencia real entre cold starts | Requiere servicio externo gestionado y credenciales; sujeto a aprobación del usuario |

### Próximo paso cuando se apruebe
1. Definir interfaz `StorageRepository` en `src/services/storage.js` con adaptador local SQLite (`node:sqlite` en Node 24) y migraciones SQL.
2. Añadir política automática de TTL/purga de snapshots caducados conforme a las políticas de YouTube.
3. Incorporar herramientas MCP de seguimiento (`track_resource`, `get_resource_history`, `get_growth_report`).

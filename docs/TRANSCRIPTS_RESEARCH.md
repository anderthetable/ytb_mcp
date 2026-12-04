# Investigación de Transcripciones y Subtítulos (`get_video_transcript`)

Estado de la herramienta `get_video_transcript`: **Pendiente / No implementada por limitaciones de autorización oficial y fiabilidad en serverless**.

---

## 1. Análisis de la API oficial de YouTube Data API v3

La API oficial expone el recurso `captions` (`node_modules/@googleapis/youtube/build/v3.d.ts`):

- **`captions.list`** (`part: ["id", "snippet"]`, `videoId`): lista pistas de subtítulos disponibles (idioma, si son automáticos `ASR` o manuales), **con un coste aproximado de 50 unidades de cuota**.
- **`captions.download`** (`id`): descarga el contenido de la pista de subtítulos (**coste aproximado de 200 unidades de cuota**).

### Restricciones críticas de autorización

Según la documentación oficial de YouTube Data API v3:

1. **No funciona con `API Key` sobre vídeos públicos de terceros**: `captions.download` requiere autorización **OAuth 2.0** con el scope `https://www.googleapis.com/auth/youtube.force-ssl` (o `youtubepartner` para CMS).
2. **Permiso de propietario requerido**: solo el propietario del vídeo (o un Content Partner CMS autorizado sobre ese vídeo) puede descargar sus pistas mediante `captions.download`. Intentar descargar subtítulos de cualquier vídeo público arbitrario devuelve `403 Forbidden`.
3. Incluso `captions.list` puede consultar metadatos de pistas públicas, pero **no devuelve el texto de la transcripción**.

---

## 2. Evaluación de bibliotecas y métodos alternativos

| Enfoque | Mecanismo | Fiabilidad | Compatibilidad Vercel / Serverless | Riesgos / Condiciones de uso |
| --- | --- | --- | --- | --- |
| **API oficial `captions.download`** | OAuth 2.0 + `youtube.force-ssl` | Alta (solo vídeos propios) | Alta | **Inviable** para vídeos públicos de terceros con API Key. |
| **Paquetes tipo `youtube-transcript` / scraping de HTML + `timedtext`** | Extrae `ytInitialPlayerResponse` de la página web de Watch y consulta `/api/timedtext` con firma/parámetros temporales | **Baja–Media** (se rompe cuando YouTube cambia el HTML, exige PO tokens o cookies) | **Baja** (las IPs compartidas de AWS/Vercel suelen recibir bloqueos `429` o pantallas de verificación/consentimiento de Google) | Potencial incumplimiento de los Términos de Servicio de YouTube (acceso automatizado no oficial fuera de la API). |
| **Binarios externos (`yt-dlp`)** | Ejecuta extractor Python/binario para descargar `.vtt`/`.srt` | Media | **Incompatible** en funciones serverless ligeras (tamaño de bundle, ejecución de subprocesos, bloqueos de IP datacenter) | Mismo riesgo de bloqueo de IP y dependencia externa pesada. |
| **Servicios SaaS de terceros / proxies residenciales** | APIs comerciales de scraping o transcripción de audio | Variable | Alta | **Coste económico** y restricciones explícitas del proyecto ("no contratar servicios de pago" ni scraping frágil). |

---

## 3. Idiomas, subtítulos automáticos y costes

- **Idiomas y pistas ASR**: cuando están disponibles en YouTube, los vídeos pueden tener múltiples idiomas, pistas manuales (`standard`) y pistas generadas automáticamente (`ASR` — Automatic Speech Recognition), que presentan errores en nombres propios y puntuación.
- **Costes potenciales**:
  - En la API oficial (solo vídeos propios vía OAuth): `captions.list` (~50 unidades) + `captions.download` (~200 unidades) = **~250 unidades por vídeo** (de un límite diario estándar de 10 000 unidades).
  - En transcripción por audio (Speech-to-Text): requeriría descargar medios (prohibido por ToS sin autorización) y pagar APIs de inferencia de audio.

---

## 4. Conclusión y recomendación

De acuerdo con los principios del proyecto (*"utilizar preferentemente la API oficial"*, *"no implementar scraping frágil ni servicios externos de pago sin aprobación"* y *"si no existe un método suficientemente fiable y autorizado, dejar la herramienta pendiente y documentar el motivo"*):

1. **No se implementa `get_video_transcript`** mediante scraping HTML/InnerTube ni proxies de pago.
2. **Alternativas futuras viables (si el usuario las aprueba)**:
   - **Opción A (100% oficial para canales propios)**: implementar flujo OAuth 2.0 (`youtube.force-ssl`) para canales gestionados por el propio usuario.
   - **Opción B (solo metadatos de disponibilidad)**: usar `videos.list(part=["contentDetails"])` (`contentDetails.caption === "true" | "false"`) o `search.list(videoCaption="closedCaption")` para saber si un vídeo tiene subtítulos sin descargar su texto.
   - **Opción C (integración explícita aprobada)**: conectar un proveedor externo autorizado si el caso de uso lo requiere en el futuro.

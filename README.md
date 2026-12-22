# NOTICIAS DEL MUNDO 🌍: informativo diario en YouTube Shorts

## Reglas fijas
1. **Formato Shorts:** vertical 9:16, 1080×1920, 30 fps. **Duración: 1:30.** El guion ronda las 200 palabras y `voz.py` ajusta el ritmo automáticamente hasta un 10 %.
2. **Siempre las noticias del día anterior:** el lunes se cubre el domingo, el miércoles el martes, y así sucesivamente.
3. **Exactamente 3 noticias:** 2 de España y 1 internacional.
4. Nada de rumores. Cada cifra se contrasta en al menos dos medios y las fuentes van enlazadas en la descripción.
5. La etiqueta ÚLTIMA HORA no se usa, porque las noticias son de ayer.
6. Humor breve e inteligente, nunca sobre víctimas ni personas vulnerables.
7. No se fabrican imágenes de hechos reales: solo mapas, infografías, o fotos reales con licencia.
8. La identidad es fija y no se cambia de un episodio a otro:
   - Presentador ilustrado, de traje oscuro y corbata roja, con la insignia del canal.
   - Voz humana neuronal **Chatterbox Multilingual** (licencia MIT), con el timbre fijo de `motor/voces/ref/presentador_ref.wav`.
   - Logotipo.
   - Paleta azul marino, rojo y blanco.
   - Sintonía en Re menor a 120 BPM, con semilla fija.

## Criterio editorial: noticias que enganchen (a partir del episodio 2)
- **Solo noticias llamativas:** curiosas, sorprendentes, virales, de tecnología, ciencia, espacio, récords, famosos, deporte épico, giros insólitos o dinero. Tienen que provocar «¿en serio?».
- **Fuera los temas aburridos o de puro trámite:** partes del tiempo rutinarios, burocracia y política de despacho, salvo que tengan un giro sorprendente.
- **Las reglas no cambian:** 2 de España y 1 internacional, del día anterior, verificadas y con fuentes.
- **Retención: que se vea entero**
  - **Gancho en los 2 primeros segundos.** La frase más impactante va antes de la cabecera, y la cabecera se acorta.
  - **Adelanto de lo que viene:** «…y quédate, porque la tercera es de locos».
  - **La más loca, al final,** para que la gente aguante.
  - **Frases cortas y ritmo alto.** Humor en cada noticia, salvo tragedias.
  - **Cierre que enlace con el principio,** para que el Short se vea en bucle.

## Estructura
```
motor/
  voz.py        voz (Chatterbox), control de calidad con Whisper, ajuste a 1:30, línea de tiempo y subtítulos (.srt)
  voz_piper.py  voz alternativa rápida (Piper), por si se necesita urgencia
  .venv-voz/    entorno Python con Chatterbox, PyTorch y faster-whisper
  cache_voz/    frases ya sintetizadas (no se repiten)
  musica.py     sintonía, cama musical, golpes y barridos, mezcla con ducking
  render.mjs    cabecera, plató, presentador, mapas, globo, gráficos, rótulos y render final
  voces/        referencia de timbre del presentador y modelo Piper
episodios/AAAA-MM-DD/      (fecha = día de las noticias)
  episodio.json   guion y gráficos del episodio  <- lo único que se escribe cada día
  NDM_AAAA-MM-DD_short.mp4, miniatura.png, subtitulos.srt, ENTREGA.md
```

## Producir el episodio de cada día
```bash
EP=episodios/2026-12-21          # carpeta con la fecha de AYER
mkdir -p $EP && cp episodios/2026-12-20/episodio.json $EP/   # plantilla; reescribir el contenido
cd motor
.venv-voz/bin/python -W ignore voz.py ../$EP   # voz humana + control de calidad (~15 min en CPU)
python3 -W ignore musica.py ../$EP       # música y mezcla (~20 s)
node render.mjs ../$EP --png 20,40,80    # (opcional) fotogramas de prueba en build/
node render.mjs ../$EP                   # vídeo final (~4-5 min)
node render.mjs ../$EP --thumb           # miniatura
```

### Gráficos disponibles en `episodio.json` (campo `g`)
| type | Parámetros | Uso |
|---|---|---|
| `spainmap` | `region` (código INE de la CCAA: 01 Andalucía … 13 Madrid … 03 Asturias), `label`, `sub`, `cyber` | Mapa 3D de España con zoom a la comunidad |
| `globe` | `flight:1` (vuelo España→país), `zoomEast` | Globo terráqueo con el país resaltado (ahora configurado para el Congo; para otro país, cambiar `COD`/`CD` en `render.mjs`) |
| `stats` | `title`, `src`, `items:[{v,u,l}]` (4) | Tarjetas con contadores animados |
| `checklist` | `title`, `items` (3) | Puntos clave con check |
| `quote` | `text`, `who`, `role` | Cita destacada |
| `wave`, `forecast`, `network`, `provinces` | — | Gráficos específicos de este episodio (se pueden reutilizar como plantilla) |

Planos (`shot`): `anchor` (general), `close` (primer plano), `split` (gráfico arriba y presentador abajo) y `full` (gráfico a pantalla completa). Los campos `gesto:1` y `humor:1` animan las manos y la sonrisa del presentador.

## Dependencias
- Python (sistema): `numpy`, `scipy`, `piper-tts`.
- Python (`.venv-voz`): `chatterbox-tts`, `faster-whisper`, `librosa`, `setuptools<81`. Hay que exportar `HF_HUB_DISABLE_XET=1` (el propio script lo hace).
- Node 22: `@napi-rs/canvas`, `d3-geo`, `topojson-client`, `world-atlas`, `es-atlas`, `d3-composite-projections`.
- `ffmpeg` y las fuentes Inter / Inter Display instaladas en el sistema.


### Gancho antes de la cabecera
Si el primer bloque de `episodio.json` es un bloque de frases (p. ej. `"id": "gancho"`) colocado antes de `{"tipo": "cabecera"}`, se locuta primero y la sintonía arranca después (la marca `cab0` del timeline). Los textos de la miniatura van en `"miniatura": {"titulo": [..2..], "chips": [..3..]}`.
Gráficos nuevos: `cinema`, `list` (items `{t, s?, n?}`), `parcel` (`teaser`, `hold`, `stats`). En `spainmap`: `cities: [...]` y `waves: 1`.

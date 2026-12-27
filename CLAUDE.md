# Mi Dashboard — Constitución del Proyecto

Dashboard personalizado para Home Assistant, construido en React + TypeScript. Funciona en dos modos: como app web independiente (dev/preview) y como custom panel embebido dentro de HA (`ha-panel-custom`).

---

## Stack

| Capa | Tecnología |
|---|---|
| UI | React 19, TypeScript |
| Estilos | Tailwind CSS 3 (CSS variables para theming) |
| Estado | Zustand 5 |
| Grid | react-grid-layout 2 (`ResponsiveGridLayout`) |
| Charts | Recharts 3 |
| 3D | three.js (plano del apto, sin react-three-fiber) |
| Iconos | lucide-react |
| HA WebSocket | home-assistant-js-websocket 9 |
| Build | Vite 8 + vite-plugin-css-injected-by-js |

---

## Modos de ejecución

### Dev web (`npm run dev`)
- Entry: `src/main.tsx`
- Lee `VITE_HA_URL` y `VITE_HA_TOKEN` de `.env.local`
- Dark mode: sigue `prefers-color-scheme` del sistema
- El error de conexión se muestra inline con botón "Reintentar"

### Panel HA (`npm run build:panel`)
- Entry: `src/panel-main.ts` → `src/panel-element.ts` → `App.tsx`
- Emite un único `dist/main.js` (no code-splitting) y, en un segundo build (`PANEL=plano`), `dist/plano.js`: el panel aparte del Plano 3D (`src/plano-main.ts` → `PlanoApp.tsx`), para que three.js, texturas y renders no carguen con el dashboard. Ambos usan `panel-element.ts`; cada entry llama `definePanel(tag, view)`
- `VITE_BUILD_PANEL=true` activa en `vite.config.ts`:
  - `cssInjectedByJs`: bundlea el CSS en el JS; lo guarda en `window.__miDashCss[<tag del panel>]` (cada bundle el suyo: el del dashboard trae además el CSS de react-grid-layout)
  - `define`: shimea `process` y `process.env.NODE_ENV` (ausentes en browser)
- `panel-element.ts` (`MiDashboardPanel extends HTMLElement`):
  - En `connectedCallback`: inyecta un `<style id="mi-dash-styles">` con el CSS de su panel directamente en el shadow root de `ha-panel-custom` (los estilos en `document.head` no atraviesan el shadow DOM). HA **reutiliza** ese shadow root al pasar de un panel al otro: el `<style>` lleva `data-panel` y se reemplaza si es del otro panel
  - `definePanel`: si el tag ya está registrado en la página es un build anterior (tras un deploy HA reinicia y la app se reconecta **sin recargar**; un custom element no se puede redefinir), así que recarga una vez (guarda de 30 s en `sessionStorage` contra loops)
  - Recibe el objeto `hass` de HA vía setter; llama `useHAStore.getState().injectConnection()` una sola vez
  - Menú de HA: un custom panel no tiene la barra de HA, así que en el teléfono no hay forma de abrir el menú lateral. Con `narrow` (lo setea HA) o `hass.dockedSidebar === 'always_hidden'` la vista recibe `showMenuButton` y muestra `<HAMenuButton>` (`components/ui/`), que dispara `hass-toggle-menu` con `composed: true` (como el botón propio de HA)
  - Dark mode: aplica/quita la clase `.dark` en `document.documentElement` según `hass.themes.darkMode`

**Por qué el CSS requiere inyección manual en el shadow root:**
`ha-panel-custom` es un LitElement con shadow DOM. `document.head` no cruza esa barrera. La solución almacena el CSS compilado en `window.__miDashCss` y lo reinyecta en `this.getRootNode()` (el shadow root padre) al conectar el elemento.

---

## Estructura de archivos

```
src/
├── main.tsx                    # Entry dev — dark mode por OS, renderiza <App>
├── panel-main.ts               # Entry panel — importa index.css + registra custom element
├── plano-main.ts               # Entry del panel Plano 3D (`mi-plano` → dist/plano.js); en dev: plano.html → plano.tsx
├── PlanoApp.tsx                # Shell del panel Plano 3D: solo <FloorplanCard> a pantalla completa
├── panel-element.ts            # Custom element MiDashboardPanel — shadow DOM injection
├── App.tsx                     # Shell — header, ResponsiveGridLayout, conexión
├── index.css                   # Tailwind + CSS variables light/dark + resize handles
├── floorplan.config.ts         # Plano 3D: habitaciones, paredes/aberturas y posición de cada dispositivo (metros). Gitignored; ver floorplan.config.example.ts
│
├── lib/
│   ├── commute.ts              # Lógica pura de viajes con paradas: tramos Waze, salida según arriveBy, ETAs, estado del chip (tests en commute.test.ts)
│   ├── ha-client.ts            # Conexión WS, subscribeEntities, callService, fetchAllStates, callRestAPI
│   ├── ha-types.ts             # Interfaces tipadas: LightEntity, CoverEntity, ClimateEntity…
│   ├── vacuum.ts               # Lógica pura del robot Dreame: opciones, slots→schedule, config de script/automatización (tests en vacuum.test.ts)
│   ├── health.ts               # Salud: métricas de Bodymiscale y estadísticas por hora de HA → un registro por pesaje
│   ├── floorplan.ts            # Lógica pura del plano 3D: cortar paredes en tramos/aberturas, robot→plano, estado activo (tests en floorplan.test.ts)
│   └── pan-zoom.ts             # Encuadre y zoom de la vista fija: recorte, zoom alrededor de un punto, límites (tests en pan-zoom.test.ts)
│
├── store/
│   ├── ha-store.ts             # Zustand: connection, entities, isConnected, error, entityCount
│   ├── layout-store.ts         # Zustand: layouts (RGL), editMode, localStorage (LS_KEY v3)
│   └── vacuum-store.ts         # Zustand: horarios del robot + vista del mapa; sincroniza schedule/script/automatización en HA
│
├── hooks/
│   ├── useHA.ts                # Conecta/desconecta al montar; retorna estado del store
│   ├── useEntity.ts            # Lee entidad del store; expone state, attributes, isOn, toggle…
│   ├── useNow.ts               # Hora actual refrescada cada 30 s (cuentas regresivas)
│   ├── useTripPlan.ts          # Sensores de un viaje con paradas → plan (salida, llegadas, si corre hoy)
│   ├── usePanZoom.ts           # Pellizco/arrastre/rueda/doble toque sobre la vista fija del plano
│   └── useService.ts           # Wrappers tipados de callService por dominio
│
├── areas/                      # Un componente por habitación; usan <AreaCard> + controles
│   ├── Living.tsx
│   ├── Cocina.tsx              # Incluye <LeakSensor> inline
│   ├── Oficina.tsx
│   ├── CuartoPrincipal.tsx
│   ├── Bano.tsx
│   ├── EntradaPasillo.tsx
│   ├── Balcon.tsx
│   └── Lavadero.tsx
│
├── components/
│   ├── ui/
│   │   ├── Card.tsx            # Contenedor genérico con header opcional
│   │   ├── Tile.tsx            # Botón de control (icon + nombre + estado + color activo)
│   │   ├── Button.tsx          # Botón utilitario
│   │   └── MetricChip.tsx      # Chip inline de temp/humedad en cabecera de AreaCard
│   │
│   ├── controls/
│   │   ├── SwitchTile.tsx      # Switch on/off usando <Tile>
│   │   ├── LightTile.tsx       # Luz: toggle + slider brightness + colores RGB (10 presets + color picker)
│   │   ├── CoverTile.tsx       # Persiana/cortina: abrir/detener/cerrar + barra de posición
│   │   ├── ClimateCard.tsx     # Clima: temp actual, temp objetivo (+/-0.5°), modos HVAC
│   │   ├── MediaPlayerCard.tsx # Reproductor: play/pause/prev/next/power
│   │   ├── WasherCard.tsx      # Lavarropas (LocalThings): programa, avance, iniciar/pausar/detener; en Lavadero y en el Plano 3D
│   │   ├── VacuumCard.tsx      # Robot: estado/stats, tabs Mapa·Habitaciones·Consumibles, limpieza multi-habitación con overrides
│   │   ├── VacuumScheduleModal.tsx # Horarios (días, hora, solo aspirado, succión/pasadas) + pausar/reanudar la automatización
│   │   └── vacuum/             # ChipGroup, SwitchTrack, RoomSettingsList (selects room_N_*), ConsumablesPanel, RunOptionsModal
│   │
│   └── widgets/
│       ├── AreaCard.tsx        # Wrapper de habitación: icono, temp/hum, scroll vertical
│       ├── WeatherWidget.tsx   # Clima: actual + hourly SVG curve + weekly range bars
│       ├── EnergyChart.tsx     # UTE: consumo punta/llano/valle + gasto/deuda + historial Recharts
│       ├── HealthCard.tsx      # Pestaña Salud: indicadores, curva y tabla de pesajes por persona (`healthProfiles`)
│       ├── BatteryWidget.tsx   # Nivel de batería de sensores Zigbee/BLE agrupados por área
│       ├── SceneButtons.tsx    # Botones de escenas HA (Buen día, Modo sueño…)
│       ├── FloorplanCard.tsx   # Plano 3D interactivo: marcadores HTML por dispositivo + panel de control
│       └── floorplan/FloorplanScene.ts # Escena three.js imperativa (pisos, paredes, persianas, robot); render bajo demanda
```

---

## Theming

CSS variables definidas en `src/index.css`, consumidas en `tailwind.config.js`:

| Variable | Light | Dark |
|---|---|---|
| `--color-bg-primary` | `#f8fafc` | `#0a0a0a` |
| `--color-bg-secondary` | `#ffffff` | `#171717` |
| `--color-bg-tertiary` | `#f1f5f9` | `#262626` |
| `--color-text-primary` | `#0f172a` | `#ffffff` |
| `--color-text-secondary` | `#475569` | `#9ca3af` |
| `--color-border` | `#e2e8f0` | `#262626` |

Las variables CSS **sí** se heredan a través del shadow DOM (a diferencia de los selectores de clase), por lo que el dark mode funciona en el panel aunque `.dark` esté en `<html>` fuera del shadow root.

Colores de acento fijos en Tailwind: `accent-blue`, `accent-green`, `accent-yellow`, `accent-orange`, `accent-red`, `accent-purple`.

---

## Grid layout (react-grid-layout v2)

- **Breakpoints**: `{ lg: 1280, md: 768, sm: 0 }` — cols: `{ lg: 4, md: 2, sm: 1 }`
- **rowHeight**: 1 px | **margin**: `[16, 0]` — `y`/`h` están en px; cada item reserva `GRID_GAP` (16 px) abajo como separación vertical
- **Alto según contenido**: `GridItem` (App.tsx) mide la card con un `ResizeObserver` y la achica a su contenido; el `h` guardado es el **máximo** (lo que no entra scrollea). Excepción: `FILL_ITEMS` (`vacuum`, el mapa crece con la card) usa siempre el `h` guardado
  - Al redimensionar en edit mode, el alto soltado pasa a ser el máximo de ese breakpoint (estirar más allá del contenido vuelve al contenido)
  - Fuera de edit mode no se persiste nada: los cambios de alto por contenido no escriben en HA
- Layout persistido en HA (`frontend/set_user_data`) bajo `mi-dashboard-tabs-v2` (px). Si no existe, se migra desde `mi-dashboard-tabs-v1` (filas de 100 + 16 px → ×116), que queda intacto para builds viejos del panel
- Una card nueva en los defaults (`MAIN_ITEM_IDS` + layouts) se suma sola a los layouts ya guardados (`addNewCards`: abajo de la columna más corta); no hace falta subir `TABS_VERSION`, que los reinicia
- **Edit mode**: botón "Editar / Listo" en el header activa `editMode` en `layout-store`
  - En edit mode se muestra overlay azul punteado sobre cada card (bloquea clics a los controles)
  - El handle de resize (esquina SE) aparece mediante `.layout-edit-mode .react-resizable-handle { opacity: 1 }`
  - Botón "Restablecer" revierte al layout por defecto y borra localStorage

**IDs de grid y componentes por defecto** (en `layout-store.ts` se escriben en filas legacy y se convierten a px):

| id | Componente | lg x,y,w,h (filas) |
|---|---|---|
| `living` | `<Living>` | 0,0,1,5 |
| `cocina` | `<Cocina>` | 1,0,1,4 |
| `oficina` | `<Oficina>` | 2,0,1,6 |
| `cuarto` | `<CuartoPrincipal>` | 3,0,1,5 |
| `bano` | `<Bano>` | 0,5,1,2 |
| `pasillo` | `<EntradaPasillo>` | 1,4,1,3 |
| `balcon` | `<Balcon>` | 2,6,1,2 |
| `lavadero` | `<Lavadero>` | 2,8,1,4 |
| `vacuum` | `<VacuumCard>` | 3,5,1,3 |
| `weather` | `<WeatherWidget>` | 0,8,4,3 |
| `energy` | `<EnergyChart>` | 0,11,2,5 |
| `battery` | `<BatteryWidget>` | 2,11,2,5 |

---

## Capa HA WebSocket

**`lib/ha-client.ts`** — singleton de conexión:
- `connectHA(url, token)` — usa `createLongLivedTokenAuth` + `createConnection` de la librería oficial
- `subscribeAllEntities(conn, cb)` — callback con el mapa completo de entidades en cada cambio
- `callService(conn, domain, service, data?, target?)` — llama servicios HA
- `fetchAllStates(conn)` — carga inicial de todas las entidades
- `disconnectHA()` — cierra la conexión y limpia el singleton

**`store/ha-store.ts`** — Zustand:
- `connect(url, token)`: flujo dev — fetchAllStates inicial + subscribeEntities
- `injectConnection(conn)`: flujo panel — HA ya conectó, solo subscribimos entidades
- `entities`: `Record<string, HassEntity>` actualizado en tiempo real por WS

**`hooks/useEntity(entityId)`** — interfaz principal de los controles:
- Retorna `{ entity, state, attributes, isOn, turnOn, turnOff, toggle, exists, loading }`
- Los controles (`LightTile`, `CoverTile`, etc.) llaman `callService` directamente para tener control más fino (brightness, rgb_color, temperature, etc.)

---

## Trampas conocidas y soluciones

### `process is not defined` en el panel build
- **Causa**: dependencias usan `process.env.NODE_ENV` y el objeto `process` desnudo, ausentes en browser
- **Fix**: `vite.config.ts` → `define: { 'process.env.NODE_ENV': '"production"', 'process': '{ env: { NODE_ENV: "production" } }' }`

### Estilos no aplicados en el panel HA
- **Causa**: `ha-panel-custom` tiene shadow DOM; `document.head` no penetra
- **Fix**: `cssInjectedByJs` con `injectCode` custom guarda CSS en `window.__miDashCss[tag]`; `panel-element.ts` inyecta `<style>` en `this.getRootNode()` (el shadow root padre)

### La app de HA sigue mostrando el panel viejo / el plano sin alto
- **Causa**: tras un deploy HA reinicia y la app se reconecta sin recargar la página: el build anterior sigue registrado (`customElements.define` falla con "the name has already been used") y, como ambos paneles comparten el shadow root de `ha-panel-custom`, uno podía quedarse con el CSS del otro (el plano sin `h-screen`, el dashboard sin el CSS de la grilla)
- **Fix**: `definePanel` recarga la página una vez; el `<style>` se cambia según `data-panel`. Los errores de JS de la app aparecen en el log de HA (`system_log/list`, `frontend.js.*`)

### TypeScript con react-grid-layout v4 (tipos)
- `Layout` (item individual) → `LayoutItem`
- `Layouts` (colección) → `ResponsiveLayouts`
- Props `isDraggable`/`isResizable`/`resizeHandles` → `dragConfig`/`resizeConfig` (objetos)

### Opacidad sobre colores de token (`bg-bg-secondary/95`, `text-text-secondary/60`…)
- **Causa**: los tokens `bg-*`, `text-*` y `border-main` son `var(--color-…)` sin canal alfa, así que Tailwind 3 **no genera** la clase con `/NN`: el elemento queda sin fondo/color (un overlay `bg-bg-secondary/95 backdrop-blur-sm` termina siendo solo blur sobre lo de abajo)
- **Fix**: superficies sólidas (`bg-bg-secondary`, `bg-bg-tertiary`) y `border-border-main` para separar; la opacidad `/NN` solo sobre `accent-*` (hex fijos)

### Luces Zigbee/Philips: estado intermedio off+brightness=null
- Al cambiar brillo/color, HA reporta brevemente `state=off, brightness=null`
- **Fix en `LightTile`**: debounce de 400 ms antes de ocultar los controles (`offDebounceRef`)

### Robot Dreame (integración Tasshack `dreame_vacuum`)
- **Limpieza personalizada ON** (`switch.<slug>_customized_cleaning`) → los selects globales `cleaning_mode` / `suction_level` / `mop_pad_humidity` quedan `unavailable`. El dashboard edita solo los selects por habitación `select.<slug>_room_<id>_*` (id = segment id del mapa activo).
- `dreame_vacuum.vacuum_clean_segment` exige ints (succión 0–3, humedad 1–3). Una lista vacía `[]` en `repeats`/`suction_level`/`water_volume` = usar la config de cada habitación; omitirlos usa la succión global y 1 pasada.
- Los helpers `schedule.*` son de colección (no config entries): se escriben con WS `schedule/update` (requiere `name`). Cada bloque lleva `data` (`sweep_only`, `suction`, `passes`) que HA expone como atributos mientras está activo.
- El dashboard provisiona `script.mi_dashboard_limpieza_robot` y reescribe la automatización `automation.limpieza_robot_schedule` (REST `/api/config/...`, solo si cambiaron). "Solo aspirado" pasa por el script para que HA restaure los modos por habitación al volver a la base.
- El robot también tiene horarios nativos de la app (atributo `schedule` del vacuum) que corren independientes de HA.

### Lavarropas Samsung (integración LocalThings)
- Control local; reemplaza a SmartThings, que desde 12/2026 exige un plan pago. `WasherCard` recibe `sensor.<slug>_estado` (`idle`/`active`/`pause`) y arma el resto con el slug.
- Con `binary_sensor.<slug>_smart_control` en `off` el equipo ignora las órdenes: se activa en el propio lavarropas. Mientras está en `on` la puerta queda trabada (confirmado en la máquina), así que se carga la ropa antes.
- `binary_sensor.<slug>_bloqueo_infantil` es `device_class: lock`: `on` = desbloqueado, `off` = bloqueado. Solo lectura.
- "Programar" usa `input_datetime.<slug>_hora_programada` + `input_boolean.<slug>_lavado_programado_activo`; el arranque y el aviso si falla los hace una automatización de HA.
- El programa llega como código (`34`); los nombres están en `PROGRAMS`.

### Plano 3D (panel aparte `mi-plano`, `dist/plano.js`)
- Es otra entrada del menú lateral de HA, no una pestaña del dashboard: HA solo baja `plano.js` al abrir ese panel. En dev: `http://localhost:5173/plano.html`.
- Por defecto la card muestra una **vista fija pre-renderizada** (`floorplan/StillView.tsx`, sin WebGL): una imagen base de día o de noche (según `sun.sun`; si no existe, según el tema) más una imagen por lámpara con solo lo que esa lámpara aporta, que se tiñe con su color y se suma (modo `screen`, para que varias luces juntas no quemen las paredes) en un canvas 2D. Los marcadores se ubican con `projectStill` (la misma cámara, `STILL`). El 3D interactivo (three.js) solo se crea al pulsar el botón **3D** (o con `?plano3d` en la URL) y se destruye al apagarlo. Persianas, cortinas y robot solo se mueven en el 3D.
- Encuadre de la vista fija (`fitImage` en `lib/pan-zoom.ts` + `stillBounds()` de la escena): la imagen (2400×1500) se recorta al apto y sus marcadores, para que el zoom por defecto llene la pantalla (en el teléfono en vertical, todo el ancho). No se gira.
- Objetos de pared: un `Device` puede tener `facing` (hacia dónde mira: aire, tira LED, proyector) y `length` (largo de la tira); el espejo es un mueble (`mirror`).
- Zoom de la vista fija (`hooks/usePanZoom.ts` + la matemática pura en `lib/pan-zoom.ts`): pellizco y arrastre con el dedo, rueda del mouse, doble toque (acerca ×2,5 o vuelve) y el botón "Ajustar", hasta `MAX_STILL_ZOOM` (×4). La vista vive en un ref: se aplica como `transform` a la capa de la imagen y `placeMarkers` la suma a la proyección, sin estado React por cuadro. La capa que toma los gestos tiene `touch-action: none` y en el 3D pasa a `pointer-events-none` (el 3D tiene su propia cámara). Un arrastre que empieza sobre un marcador captura el puntero, así que no lo abre; un toque sí.
- Las imágenes de `floorplan/still/` las renderiza Blender (Cycles) a partir del mismo modelo: en dev, con el 3D activo (`/plano.html?plano3d`), `await __floorplanScene.exportGLB()` devuelve el GLB (cámara fija y lámparas con nombre incluidas) y `blender --background --factory-startup --python scripts/render_floorplan.py -- <glb> src/components/widgets/floorplan/still` genera `day.webp`, `night.webp` y `light-<device>.jpg`. Para probar rápido: `-- <glb> <outdir> day,night 50` (solo esos pases, a mitad de tamaño y con menos muestras; `all` = todos). El GLB pesa ~20 MB: sacarlo del navegador con un `fetch` POST a un servidor local, no por CDP en base64. **Hay que regenerarlas cada vez que cambie la geometría, los muebles, las texturas o la posición de una luz.**
- Geometría en `src/floorplan.config.ts`, en metros: `x` a lo ancho, `y` a lo largo (0 = fondo del cuarto principal). El perímetro sale del plano de mensura; los tabiques, del mapa del robot. El archivo es personal (IDs de entidades y medidas reales) y está en `.gitignore`, igual que `dashboard.config.ts`: se parte de `src/floorplan.config.example.ts`. El runner lo toma del secret `FLOORPLAN_CONFIG_B64` (sin él despliega el apartamento de ejemplo): después de cambiar el archivo, `base64 -w0 src/floorplan.config.ts | gh secret set FLOORPLAN_CONFIG_B64`. Los tipos (`Room`, `Device`, `Furniture`, `Cove`) viven en `lib/floorplan.ts`.
- El mapa del robot muestra el living ~0,8 m más ancho y con una "pata" hacia el pallier: es lidar que ve a través de la puerta/espejo, no piso real. El plano manda.
- `vacuumTransform` convierte mm del robot → metros del plano (el `x` del robot corre a lo largo del apto). Si se rehace el mapa del robot hay que recalibrar el origen.
- La escena no tiene loop de animación: renderiza al cambiar cámara/estado y avisa a la card, que reubica los marcadores HTML por `transform` (sin estado React por frame).
- Los `switch.*` se conmutan directo desde el marcador; el resto abre un panel centrado sobre el plano con el control existente (`LightTile`, `CoverTile`, `ClimateCard`, `MediaPlayerCard`).
- Iluminación: de día modela el sol (sombras); en dark mode casi todo viene de la lámpara de cada habitación, que toma el `rgb_color` de la luz encendida. Solo las lámparas encendidas generan shadow map. De noche el fondo de la card es un degradado azul oscuro y cada lámpara/bombilla encendida lleva un halo (sprite aditivo, en vez de bloom por post-proceso).
- Materiales: mapas PBR (color/normal/rugosidad) en JPEG en `floorplan/tex/`, generados con Blender: `blender --background --factory-startup --python scripts/bake_textures.py -- src/components/widgets/floorplan/tex <cache>`. Pisos, revoque, tela y veta son escaneos fotográficos CC0 de Poly Haven (el script los baja a 1k la primera vez y los reduce; los de detalle se pasan a gris casi blanco para modular el color del material); la piedra de las mesadas es procedural (`bake_textures.osl`, Cycles + OSL). El tamaño real de cada escaneo está en `PBR_SPAN` y en el `perMetre` de cada material. Se importan desde `textures.ts` y Vite los incrusta. Mientras cargan se ven las texturas dibujadas en canvas (fallback). Pisos: `loadFloorMaps`; detalle de paredes/muebles/cortina: `createSurfaceTexture` + `createSurfaceNormal` (el canvas se repinta al cargar). Lo que sigue describe el dibujo de respaldo. Pisos (`floor` de cada habitación): parquet en espiga dibujado alineado a los ejes para que repita sin costura y rotado 45°, baldosas con borde suavizado. Muebles, paredes y cortina llevan texturas de detalle casi blancas (tela, veta, revoque, piedra) que modulan el color del material y hacen de `bumpMap`; para que no se estiren, las cajas pasan sus UV a metros (`boxUVsInMetres`). Los muebles usan `RoundedBoxGeometry` (tapizados bien redondeados, carpintería apenas matada) y la escena tiene un `RoomEnvironment` tenue para reflejos suaves. La sombra bajo el edificio es una textura dibujada: un `ShadowMaterial` también recibía la sombra de cada lámpara y manchaba el fondo.
- Paredes: cada una es 0,4 mm más fina y baja que la anterior. Donde se cruzan, dos caras en el mismo plano parpadean en WebGL y salen negras en Cycles.
- Sombreado del piso junto a paredes y muebles: textura dibujada (`createFloorShadeTexture`), en vez de SSAO; no va en el GLB, Cycles lo calcula.
- Sensores y detectores de movimiento sin `h` se pegan a la pared maciza más cercana (`nearestWallFace`, hasta 0,7 m); con `h` quedan apoyados a esa altura. Un `climate` con `standing` va en el piso (deshumidificador). Un dispositivo con `hidden` está dentro de un mueble: solo se ve su marcador (calefón en el closet).
- Terminaciones: paredes blanco cálido; marcos de ventana, contramarcos de puerta (`addCasing`) y zócalos (`addSkirting`) blancos. El zócalo solo se pone en las caras que dan a una habitación, no en el exterior del edificio.
- Ventanas: corredizas de dos hojas (`addWindow`); la persiana (`cover` de la abertura) va por fuera y la cortina de tela (`curtain`) por dentro, ambas siguen `current_position`. "Afuera" se deduce como el lado opuesto al centro del apto. El antepecho por defecto es `SILL_HEIGHT`; una abertura puede fijar el suyo con `sill` (el ventanal del balcón cerrado arranca a media altura).
- Cenefas: lista `coves` en `floorplan.config.ts` (rectángulo exterior, ancho, separación de bombillas). Se dibujan como un anillo casi invisible con el contorno marcado, a la altura del corte de las paredes, con 2 bombillas por lado; reemplazan al objeto del dispositivo indicado en `deviceId`. Las bombillas no generan sombras (serían 8 shadow maps). Cada bombilla que tiene una pared maciza al lado dibuja sobre ella un bañado de luz (plano aditivo con textura de abanico, `buildWallWash`); en puertas, ventanas y el lado abierto no hay bañado. Con `edges` en vez de bombillas es una tira escondida en los cuatro bordes de un cielo: `'out'` = techo en isla (placa semitransparente en el 3D, la luz sale hacia las paredes), `'in'` = borde interior de una cenefa. Esas tiras solo se ven encendidas. Una lámpara con `ceiling` (redonda o cuadrada, medida y posiciones) se dibuja empotrada en vez de colgante; un solo interruptor puede manejar varias.
- Muebles decorativos: lista `furniture` en `floorplan.config.ts` (`kind`, `pos` = centro, `facing` = hacia dónde mira el frente, `size` opcional); las formas están en `floorplan/furniture.ts`. Un `counter` o `worktop` acepta `fixtures` (anafe o pileta, a cierta distancia de su centro) y `wood` (puertas de madera y granito negro). `fridge`, `oven`, `closet` y `closetDoors` (frente de un placard empotrado) llegan al techo: se cortan a la altura de las paredes. Las alacenas (`wallUnits`) van más bajas que en la realidad para quedar cerca del corte (igual que el espejo de `vanity`, el estante de `shower` y `towel`); las vigas no se dibujan. `wallTiles` reviste un tramo de pared (azulejos claros, u oscuros con `dark`): va a 1 cm de la cara y tapa el zócalo. Una abertura con `bare` no lleva marco; el zócalo es negro donde el piso es `dark`. Cada mueble se fusiona en una malla por material (`mergeByMaterial`), así que agregar detalle no suma draw calls. Las telas (almohadones, acolchado) son grillas deformadas, no cajas.

### Balanza Xiaomi S400 (Bodymiscale)
- `xiaomi_ble` descifra los pesajes y Bodymiscale los reparte por el número de perfil de la balanza. El historial se lee de las estadísticas de largo plazo de HA (`recorder/statistics_during_period`), que no vencen; no hay otra base.
- Entre pesajes HA repite el último valor cada hora, y la hora del pesaje promedia el valor viejo con el nuevo: `toWeighIns` lo resuelve.
- El puntaje corporal de Bodymiscale no es comparable con el de Xiaomi Home; por eso no se muestra.

### Forecast del tiempo (API HA)
- `weather.get_forecasts` requiere `return_response: true` en el mensaje WS; se llama con `conn.sendMessagePromise()` ya que la librería no tiene un wrapper tipado para esto

### Commute con paradas (`commuteTrips`)
- Waze Travel Time no soporta waypoints: cada tramo es su propio sensor y cada parada lleva el sensor del tramo que **llega** a ella. El total es la suma de tramos + `dwellMin` de las paradas intermedias.
- La salida se calcula hacia atrás desde la parada con `arriveBy` (redondeada hacia abajo al minuto) con el tráfico **actual**: Waze no predice el tráfico de la hora de salida.
- Días con `days` (0=Lun, como el robot) + `workdayEntityId` (integración Workday, `off` en feriados). Las vacaciones escolares no son feriados: se cargan en las opciones de Workday si hacen falta.
- El chip del header solo aparece con la persona en casa y en horario de salida (si no, no ocupa lugar). Una ruta suelta va al chip dentro de su `chipHours` y sus `days`/`workdayEntityId` (`routeInChip`); sin `chipHours` queda solo en Detalle. Un viaje que corre hoy ocupa el chip toda su `chipHours` (las rutas no se muestran), pero con hora fija solo se ve desde `leadMin` (60) antes de la salida calculada hasta la `arriveBy` (`inDepartureWindow`): como la salida sigue al tráfico, la ventana también.
- El chip del viaje muestra cuenta regresiva ("Salir en N min", "Hora de salir", "N min tarde") + "llegás H:MM" + una barra de ahora a la llegada (`tripBar`): hueco = lo que falta para salir, azul = manejo, gris = parada, marca = `arriveBy`; todo en rojo si se llega tarde. "Pronto" es un punto azul que titila: el naranja/amarillo del design system es solo identidad, no estado.
- `dashboard.config.ts` no está en git: el runner lo toma del secret `DASHBOARD_CONFIG_B64`. Un export nuevo en la config (como `commuteTrips`) requiere actualizar el secret **antes** de mergear, o el build del deploy falla. El check "Build con las configs reales" del PR lo avisa.

---

## Scripts

```bash
npm run dev           # Servidor de desarrollo (HMR)
npm run build         # Build web estándar
npm run build:panel   # Build de los custom panels → dist/main.js + dist/plano.js
npm run lint          # ESLint
npm run test          # Vitest (run once; solo src/**, ver test.include en vite.config.ts)
npm run test:watch    # Vitest (watch)
```

## Despliegue del panel en HA

1. `npm run build:panel` → genera `dist/main.js` y `dist/plano.js`
2. Copiar ambos a `<HA config>/www/mi-dashboard/` (el workflow `deploy-panel.yml` lo hace al mergear a `main`, versiona cada `module_url` con `?v=<sha>` y reinicia HA con `scripts/ha-restart.mjs`)
3. En `configuration.yaml`:
   ```yaml
   panel_custom:
     - name: mi-dashboard
       url_path: mi-dashboard
       sidebar_title: Dashboard
       sidebar_icon: mdi:view-dashboard
       js_url: /local/mi-dashboard/main.js
     - name: mi-plano
       url_path: mi-plano
       sidebar_title: Plano 3D
       sidebar_icon: mdi:floor-plan
       module_url: /local/mi-dashboard/plano.js
   ```
4. GitHub (el repo es **público**, igual que sus logs de Actions):
   - **Checks obligatorios para mergear a `main`**, ambos en `ubuntu-latest` (nunca el runner propio, porque ejecutan el código del PR):
     - `ci.yml` → "Lint, tests y build": lint, `npm test` y `build:panel` con las configs de ejemplo.
     - `config-check.yml` → "Build con configs reales": compila con los secrets de las configs. Solo PRs del mismo repo y no de Dependabot (no reciben los secrets): para ellos el job se saltea y cuenta como aprobado.
   - **Salida oculta**: con las configs reales, un error de `tsc`/`vite` puede citar IDs de entidades. El deploy y `config-check.yml` compilan con `scripts/quiet-build.mjs`, que muestra solo archivo, línea y código de cada error de TypeScript, y los tamaños si pasa. El mensaje completo: `npm run build:panel` localmente.
   - **Deploy** (`deploy-panel.yml`, runner propio `[self-hosted, Linux]`): solo con push a `main` que toque `src/**`, dependencias, configs de build o los scripts del deploy (un merge de docs no reinicia HA); uno a la vez (`concurrency`); si `main.js` y `plano.js` salen idénticos a los que ya sirve HA (el build es determinista), no copia ni reinicia. Correrlo a mano (Actions → Run workflow) copia y reinicia siempre: sirve si un deploy anterior copió pero no llegó a reiniciar. Las actions están fijadas a un commit (`@<sha> # vX.Y.Z`).
   - **Dependabot** (`.github/dependabot.yml`): PRs semanales (menores y parches agrupados, mayores de a una) y las de seguridad apenas aparecen. Nada se mergea solo. Si la actualización no cambia los archivos compilados (vitest, eslint, jsdom…), el deploy no copia ni reinicia; las de vite, tailwind o react sí pueden cambiarlos.
   - **Ajustes del repo** (no están en git): aprobación manual de workflows para PRs de cualquier colaborador externo; CodeQL en modo "default setup" (JS/TS, Python y los workflows, en runners de GitHub); alertas y actualizaciones de seguridad de Dependabot.
5. Reiniciar HA o hacer "Check & Restart". Un "recargar configuración" no alcanza: `panel_custom` solo lee `module_url` al arrancar, así que sin reinicio HA sigue anunciando el `?v=` viejo y las apps usan su copia en caché (`/local` se sirve con `max-age` de 31 días). Por eso el workflow reinicia: valida la config (`check_config`; si es inválida no reinicia y el job falla) y pide el reinicio, sin esperar a que HA vuelva (puede tardar 6-7 min en arrancar). `HA_TOKEN` tiene que ser de un admin. Para validar sin reiniciar: `DRY_RUN=1 HA_URL=… HA_TOKEN=… node scripts/ha-restart.mjs`

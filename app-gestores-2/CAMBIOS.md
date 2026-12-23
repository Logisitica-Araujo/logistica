# Registro de cambios · App Gestores 2

## App 2.16.2 · 23-dic-2026 · Arreglo: después de "Entrar" se quedaba en la pantalla de entrar
- Si alguien entraba con usuario y contraseña el mismo día en que ya había elegido vehículo (o "Solo voy a revisar"), la app no pasaba al inicio. Ahora sí (`decidirPrimeraVista` → `primeraPantalla`). Venía desde antes de la 2.16; se notó al probar el botón nuevo de cerrar sesión.

## App 2.16.1 · 23-dic-2026 · Colores BOTICAN/FADERMEX, cerrar sesión, sesión que no se pierde
- **Colores** (adiós azul marino): Logística turquesa con Escanear azul claro; Facturación olivo con Escanear naranja. Se cambian con una palabra en `perfiles.js` (`PALETA`): olivo, turquesa o morado.
- **Cerrar sesión**: botón arriba a la derecha del inicio (Logística y Facturación), con confirmación; no deja cerrar si hay algo por subir.
- **La sesión no se pierde**: el pase (token) se guarda también en IndexedDB y se recupera si se borra de localStorage; se pide al celular almacenamiento persistente; la captura a medias se guarda 3 días (antes 12 h). El servidor no caduca sesiones por tiempo (`02_SESION`).
- Solo celular: no hay nada que pegar en el servidor.

## App 2.16.0 + servidor 0.6.2 · 23-dic-2026 · Más rápida, diseño nuevo, "Solo voy a revisar", sonidos nuevos
- **Rapidez (celular):** al entregar ya no espera al GPS (se pide al abrir la pantalla; máximo 2 s); el borrador se guarda 0.7 s después de la última letra (antes en cada letra, con foto y firma); la firma se convierte en imagen solo si cambió; la foto se muestra con un enlace interno (blob); la revisión de cada 45 s no redibuja si nada cambió ni mientras tocas; botones que responden al toque.
- **Servidor 0.6.2 (`06_GESTOR` `_syncRapido`):** si la llamada rápida a OPERACIONES falla (403 desde la app), no se reintenta en 10 min salvo con ↻ Refrescar. El robot sigue cada minuto.
- **Servidor 0.6.1 (`07_ROBOT`):** la copia "-OPS" de "Lo dejé en sucursal" que no existe en Operaciones queda LOCAL con nota a los 3 días; buscar en Operaciones ya no cuenta como intento si tarda.
- **Servidor 0.6.0:** `07_ROBOT` ya no repite el aviso DIS-02; `06_GESTOR` `_problema` lee solo los últimos 300 y no duplica; `14_LIMPIEZA` (vista previa y archivo de APP_Problemas).
- **Diseño:** tarjetas con sombra, encabezado con degradado, barra de abajo flotante, transición de "hoja" al cambiar de pantalla y animación al cerrar un pedido (sin animación con "reducir movimiento").
- **Entrada e ícono nuevos (opción C · Crema):** mano FADERMEX y BOTICAN sobre crema; íconos en `v2/iconos/` (la app vieja no cambia).
- **Solo voy a revisar:** entrar sin vehículo solo ese día; bloquea escanear, recolectar, entregar, dejar varios, registrar entrega y apartar; "Salir a ruta" desde el inicio sin cerrar sesión.
- **Ruta del momento:** solo la ruta (horario, paradas, quién, qué lleva); los pendientes siguen en la pestaña Pendientes.
- **Sonidos nuevos** (Web Audio): sube = bien, baja = no se pudo, melodía = llegó algo. Nuevos: cancelado y salir a ruta.
- Archivos del servidor: `00_CONFIG`, `06_GESTOR` (necesita **versión nueva de la implementación**), `07_ROBOT`, `14_LIMPIEZA`.

## 0.5.9 · 26-nov-2026 · "Dejar camioneta" · "GESTOR ENTREGÓ A SUCURSAL" en Operaciones
- **Dejar camioneta (salida normal):** en su inicio dice "🚐 Traes … desde … · Salida normal · destino" con el botón **Dejar camioneta**: foto del tablero, dónde la dejó y dónde quedaron las llaves (los tres obligatorios) y una nota opcional. WhatsApp **"DEJA CAMIONETA"**. En la bitácora queda `DEJADA` con hora, foto, lugar (GPS), dónde y llaves. Si la vuelve a tomar el mismo día, vuelve a pedir foto y destino (`13_CAMIONETA` `_dejarNormal`, `_salidaNormalAbierta`).
- **Operaciones · ESTATUS (P4):** los pedidos con Dirección (E) "Sucursal …" y Fecha de Entrega (V) dicen **GESTOR ENTREGÓ A SUCURSAL (ENTREGADO)**. Sigue conteniendo "ENTREGADO" (colores, página de Operaciones, plazos y la app lo cuentan como entregado). Fórmula anterior en el repositorio OPERACIONES `docs/ESTATUS_formula.md`.
- **"Lo dejé en sucursal"** de un pedido que va a esa sucursal: además de BOTICAN (AF–AI), el robot lo pone a su nombre en Operaciones y lo marca entregado (como la entrega SOS), así el estatus cambia solo.
- **Entregar desde la ruta un pedido de sucursal:** la pantalla es la de sucursal (sucursal ya elegida, foto obligatoria, quién recibió opcional, sin firma).
- **"Quitar" (lo escaneé por error):** en la lista del escáner y en "Lo que llevo", con confirmación. Sale de su lista al momento (APP_Recolecciones `QUITADO POR GESTOR`, con nota de quién y cuándo) y el robot deshace lo que puso la app (paso `quitados`): en Traspasos regresa el folio al estatus que tenía (de `RES_Movimientos`), anota el movimiento y avisa al destino; en BOTICAN borra H, AD y AE solo si son los que escribió la app. Si lo quita antes de que el robot lo pase, no se toca nada. Si sí era, lo puede volver a escanear. Si no se puede deshacer: `ROB-08`. En Operaciones queda la anotación de la recolección como historial (no cambia el estatus de los pedidos a domicilio).
- Datos!AB: se agregó "Error de BOTICAN: producto equivocado" a la lista de Tipos de Problemas.
- Archivos (todo junto, **una sola versión nueva de la implementación**): `00_CONFIG`, `03_API`, `06_GESTOR`, `07_ROBOT`, `10_BOTICAN`, `13_CAMIONETA`. App 2.14.1.

## 0.5.8 · 26-nov-2026 · "Lo que llevo" se limpia solo · entregas de sucursal desde la ruta
- **"Lo que llevo" se actualiza con el estatus de Operaciones** (`07_ROBOT` paso limpieza). Antes solo se quitaba al quedar ENTREGADO, CANCELADO o RETORNADO; por eso #16280 seguía ahí aunque ya decía "ENVIADO POR PAQUETERÍA EXTERNA". Ahora también se quita cuando dice "ENVIADO POR…" y: cambió después de escanearlo, o ya está asignado al mismo gestor (lo ve en Pedidos a domicilio), o lo escaneó otro día. Si lo escaneó hoy ya asignado a otro gestor, se queda (lo trae él: "Lo dejé en sucursal" o SOS).
- **Pedido BOTICAN que va a sucursal y se asignó en la ruta:** al marcarlo **Entregado** también se llenan AF–AI en Envios (**🏪 Gestor entregó a sucursal**): fecha y hora, sucursal (de la dirección "Sucursal …") y quién recibió, gestor y foto. Una sola vez por cierre (`10_BOTICAN` `_botSucursalRuta`, propiedad `BOT_SUC_PED`).
- Manuales: `MANUAL_GESTOR` (cuándo se quita algo de "Lo que llevo", sucursales, sección 9 Vehículo) y `README` (dónde está cada cosa).
- Archivos: `00_CONFIG` (versión), `07_ROBOT`, `10_BOTICAN`. Los usa el robot: **no** necesita versión nueva de la implementación.

## 0.5.7 · 23-nov-2026 · Camioneta normal: foto del tablero + "¿A dónde vas?" + WhatsApp
- Al tomar la **camioneta** (vehículo tipo AUTO) **sin** "Salida especial": la lista de siempre + **foto del tablero** (que se vean km y gasolina; no se teclea el km) + **"¿A dónde vas?"** (destino o ruta). Los dos son obligatorios (CAP-04 / CAP-01). Si ya es suya hoy, no vuelve a pedirlos. Al regresar no pide nada.
- Al guardar: WhatsApp **"SALE CAMIONETA"** con la foto, destino, hora, lo que falta de la lista, lugar (Maps) y gestor.
- Queda en **APP_Bitacora_Vehiculo** con Estado `SALIDA` (Motivo "Normal", Destino, Faltantes, FotoSalida, lugar). La foto va a la carpeta `CARPETA_TABLERO`. No cuenta como "sin entregar".
- Administración → Vehículos → **"Bitácora de la camioneta"**: salidas normales (etiqueta SALIDA NORMAL, destino, foto del tablero y lugar) junto con las especiales.
- Las motos y "Sin vehículo" no cambian. Archivos: `06_GESTOR`, `13_CAMIONETA` (y `00_CONFIG` por la versión). App 2.13.0.

## 0.5.6 · 20-nov-2026 · BOTICAN: "Gestor entregó a sucursal" y evidencia de la app en Envios
- **LOGISTICA BOTICAN 2026 / Envios**: columnas nuevas AD–AI (App · Recolectó fecha y gestor · Entregó en sucursal fecha · Sucursal (recibió) · Gestor · Foto) y estatus nuevo **🏪 GESTOR ENTREGÓ A SUCURSAL** (fórmula de A3; la anterior está en `2-MANUALES/BOTICAN_formula_estatus.md`).
- Al recolectar un pedido BOTICAN, el robot escribe H (como antes) y AD/AE.
- **"Lo dejé en sucursal"** de un pedido BOTICAN que va a sucursal: sucursal ya elegida (obligatoria), foto obligatoria, quién recibió (opcional) y WhatsApp "ENTREGADO EN SUCURSAL". El robot escribe AF–AI (paso nuevo `botSucursal`). Los pedidos a domicilio no cambian. App 2.12.0.

## App 2.11.1 · 18-nov-2026 · La pantalla ya no se sube
- Al tocar algo dentro de una pantalla (gasolina, "Detalle", qué lleva, filtros, motivos…) la pantalla se queda a la misma altura; solo al cambiar de pantalla empieza arriba (`app.js` `pintar`).

## 0.5.5 · 18-nov-2026 · "Entrega a domicilio" SOS
- **"Lo que llevo"**: cada pedido recolectado muestra cliente, dirección y si está asignado (de Operaciones; si no está capturado, de LOGISTICA BOTICAN 2026 o de Pedidos Logistica-Fadermex 2026). El robot lo deja en memoria cada minuto (paso `llevaInfo`).
- Dos opciones por pedido: **"Lo dejé en sucursal"** (lo normal: sale de su lista y tú asignas la ruta) y **🆘 "Entrega a domicilio"** (cuando no alcanzaste a asignarlo): misma pantalla de entrega + dirección con Maps, llamar y WhatsApp; si no hay dirección, la escribe.
- El robot lo pone en Operaciones como **Logística Interna · gestor · vehículo** y lo marca entregado (acción nueva `autoasignar`). Si estaba asignado a otro, el gestor confirma y se avisa (SOS-01). Si aún no está capturado, espera y avisa "Captura #…" (SOS-02); en cuanto lo capturan, se completa solo.
- OPERACIONES `04_Backend_App`: acciones nuevas `buscarPedidos` y `autoasignar`. App 2.11.0.

## 0.5.4 · 18-nov-2026 · Vehículos como antes + "Salida especial" · la app no se cae si falta un archivo
- **Si falta pegar un archivo** (como pasó con 13_CAMIONETA): la app sigue funcionando sin esa parte y avisa en Problemas qué archivo pegar (`APP-03`). El robot revisa cada vuelta que estén todos (`00_CONFIG` `_hay/_opc`, `03_API`, `06_GESTOR`, `07_ROBOT`, `08_ADMIN`).
- **Elegir vehículo es como antes:** la lista de siempre (CHECK_AUTO / CHECK_MOTO) y sales. Se quitan los niveles por vehículo y las excepciones por persona.
- **"🚐 Salida especial"** (Foráneo · Carga · Todo el día · Otro + destino): solo si el gestor lo toca. Pide la revisión completa (fotos, qué lleva, cómo está, tablero, km, gasolina, notas, día, hora y lugar) al salir y al entregar, con WhatsApp en los dos.
- **Alguien sin app:** Administración → Vehículos → "Prestar vehículo a alguien sin app" (nombre, teléfono, para qué + revisión) y "Recibir de vuelta". Queda en la bitácora quién registró y quién lo recibió.
- Bitácora: columnas nuevas Motivo, Destino, Telefono, RegistroPor, RecibioPor. App 2.10.0.

## 0.5.3 · 17-nov-2026 · Revisión de vehículo por niveles, todo documentado
- **Qué revisión pide cada vehículo** (APP_Vehiculos → `Revision`, se cambia en Administración → Vehículos): COMPLETA (siempre) · CAMBIO (completa solo si cambia de conductor; la camioneta queda así) · BASICA · NINGUNA. Botón "Pedir completa la próxima vez" (`CompletaProxima`, una sola vez).
- **Excepciones por persona** (APP_Usuarios → `RevisionVehiculo`): siempre completa · siempre básica · nunca.
- **Completa:** 5 fotos (frente, atrás, lado piloto, lado copiloto, interior), qué lleva (TAG, refacción, gato, llave de cruz, cables, tarjeta de circulación, tarjeta gasolina, póliza, permiso de carga, triángulos, extintor, botiquín, herramientas, llaves) y cómo está (Bien / Detalle con foto). Las listas se editan en Ajustes (`REV_FOTOS`, `REV_LLEVA`, `REV_ESTADO`).
- **Confirmar:** con "siempre completa", quien la recibe ve cómo la dejaron y toca "Sí, está igual" o "Encontré algo nuevo" (foto + qué es).
- **Básica:** "¿Lleva todo y está bien?" (Sí / Hay algo).
- **Siempre:** foto del tablero, km, gasolina, día, hora y lugar (GPS), observaciones; al entregar, dónde la dejó y a quién le dejó las llaves. WhatsApp al grupo al recibirla y al entregarla (con faltantes, detalles, notas y enlace de Maps).
- Lo que alguien encuentra al recibirla avisa en Problemas (`VEH-03`) y en la bitácora dice quién la usó antes.
- Bitácora en Administración: todas las fotos, lugar (Maps), faltantes, detalles, notas, km y gasolina. App 2.9.0.

## 0.5.2 · 17-nov-2026 · Pendientes solo para ver y bitácora de la camioneta
- **Pendientes por recoger, solo para ver:** se quitan "Lo recojo yo", las casillas y "Voy por…". Lo escaneado o lo que cambia de estatus desaparece solo para todos (`11_PENDIENTES`, `perfiles.js`).
- **Traspasos:** de dónde → a dónde, fecha y hora de creación, bultos y antigüedad (gris hoy · amarillo 2–6 días · rojo 7+) (`06_GESTOR` `_calcularPorRecoger`).
- **FADERMEX listos para recolectar** ahora salen de "Pedidos Logistica-Fadermex 2026" / Envios (APP_Config → `ID_FADERMEX`): H "Pedido listo para recolección" con fecha y sin J "Ingreso a logística" ni L "Fecha salida". Siguen saliendo los de Operaciones "PENDIENTE PARA RECOLECTAR".
- **Bitácora de vehículo** (nuevo `13_CAMIONETA.gs`, pestaña nueva `APP_Bitacora_Vehiculo`, columna nueva `PideTablero` en APP_Vehiculos): al tomar y al entregar, foto del tablero + km + gasolina; calcula km recorridos y tiempo; WhatsApp al grupo. INSTALAR la prende solo en los AUTO (la camioneta); la administradora la prende/apaga por vehículo en Administración → Vehículos. Administración → Vehículos → "Bitácora de km y gasolina" (en rojo: sin entregar o km que no cuadra). Avisos `VEH-01`, `VEH-02`.
- App 2.8.0.

## 0.5.1 · 12-nov-2026 · Pedidos que no salían
- **Pedido recolectado y después asignado no salía** (#16165 de José Luis): la recolección en BOTICAN quedaba como cierre "LOCAL" y escondía el pedido para siempre. Ahora una RECOLECCIÓN ya no esconde el pedido de "Pedidos a domicilio" ni del resumen de Administración (`06_GESTOR`, `08_ADMIN`). Prueba nueva en `prueba-integrada.js`.
- **Gestor escrito distinto en Operaciones** ("antonio" en vez de 'Antonio "A"'): el robot lo reconoce, sin importar mayúsculas, acentos, espacios ni signos, por su NombreEnOperaciones, ese nombre sin la letra entre comillas, su Usuario o su Nombre (`07_ROBOT`, `11_PENDIENTES`).
- **Correcciones que OPERACIONES no recibe** (error 403): ya no sale error; la corrección queda en la app y el robot la pasa en su siguiente vuelta (paso nuevo `correcciones`, aviso `ROB-07` si no puede) (`08_ADMIN`, `07_ROBOT`).
- **Botón ↻ Refrescar** junto a la campana (Gestoría, Traslados y Administrador): trae lo nuevo de Operaciones al momento y dice cuántos pedidos nuevos llegaron. App 2.7.0 (`app.js`, `perfiles.js`, `estilos.css`, `sw.js`). El servidor acepta `inicio` con `forzar` (`06_GESTOR`).
- **BOTICAN "Disponible en sucursal"** (#16153 en Doctores) ya no sale como "por recolectar": se descartan ese estatus y los que tienen fecha en la columna Q (Sucursales) (`10_BOTICAN`).
- **"Entrega sin asignar" sin número de pedido** (#16169, 13-nov): si la dirección que escribió el gestor se parece a la de UNO SOLO de sus pedidos abiertos, el robot la pasa a ese pedido y lo marca en Operaciones (`07_ROBOT`).
- Si la app no alcanza a OPERACIONES al abrir, se anota `SYNC_RAPIDO` en APP_Log (máx. 1 vez cada 10 min).

## 0.5.0 · 11-nov-2026 · Reglas de Logística del 7-nov, pendientes, rutas y avisos
- **Nuevo `10_BOTICAN.gs`:** lee "LOGISTICA BOTICAN 2026" (APP_Config → `ID_BOTICAN`): Envios, Feriados y Rutas. Horarios y feriados NO están en el código.
- **Fecha compromiso** igual que el portal: G + 2 días hábiles a la misma hora (3 si G es antes del 9-nov); sin sábados, domingos ni Feriados; inhábil → desde el siguiente hábil 9:00; Coapa (lun/mié/vie) y Ecatepec (mar/jue) desde la visita 9:00 (mismo día si G antes de 13:00).
- **Semáforo** verde/amarillo/rojo/gris y texto "Vence: mié 11 nov, 10:20". Lista "Por recolectar · BOTICAN" ordenada por fecha compromiso.
- **Ruta del momento** en el inicio (pestaña Rutas; hasta 15 min después de su hora), con Coapa lun/mié/vie y Ecatepec mar/jue.
- **Duplicados:** al escanear un pedido ya recolectado por alguien → aviso con quién y cuándo ("No registrar" / "Es otro bulto"). Si no existe en Envios ni en Operaciones → aviso y número parecido. Avisos `DIS-04` y `DIS-05`. Sin señal se registra y el servidor avisa.
- **Envios columna H:** al registrar la recolección de un pedido BOTICAN, el robot escribe la hora SOLO si H está vacía y sin fórmula (`BOT_ESCRIBIR_H`).
- **APP_Recolecciones:** columna nueva **Nota** al final (A–N sin cambios).
- **Más rápido:** al abrir/actualizar la app el servidor trae lo nuevo de Operaciones (máx. cada 20 s); OPERACIONES guarda su memoria 20 s (antes 60).
- **Pendientes por recoger** (nuevo `11_PENDIENTES.gs`, pestaña nueva **APP_Apartados**): una sola lista por lugar con pedidos BOTICAN listos, pedidos FADERMEX "PENDIENTE PARA RECOLECTAR" (acción nueva `porRecolectar` de OPERACIONES) y traspasos NUEVO/EN_LOGISTICA. Lo que alguien ya lleva no sale.
- **"Lo recojo yo"** (apartar): los demás lo ven "Va Fulano · desde 10:40"; se libera solo a las `APARTADO_HORAS` (2) o al soltarlo. Apartar NO registra: eso solo al escanear. Si otro escanea algo apartado: aviso "lo apartó X" con "Ya lo traigo yo" (queda anotado y a X le aparece "Lo recogió…").
- **"¿Es este?"** al teclear un folio a mano (evita el error de dedo).
- **Rutas (aviso visual):** pestaña Rutas con columnas opcionales C Hasta (ventana), D Ruta, E Realiza, F Qué lleva (A y B no cambian). La ruta del momento es la que está pasando (hasta 15 min después de su hora o ventana) o la siguiente. Pantalla "Rutas de hoy" con el recorrido en orden, quién la realiza, si entrega en Oficinas, visitas a Coapa/Ecatepec y la nota del viernes (lo de 16:00–17:00 sale el lunes). No cambian plazos ni quién puede recoger.
- **Avisos** (nuevo `12_AVISOS.gs`, pestaña **APP_Avisos**): la administradora los manda desde Administración → Avisos (o escribiéndolos en la pestaña). Para todos, Gestoría, Facturación o una persona; con vigencia; "Importante" sale en rojo, suena y pide "Enterado". Se ve quién ya lo leyó.
- App 2.6.0 (service worker `gestores2-v12`). Pruebas: `prueba-botican.js` 91/91 (nueva), `pruebas.js` 60/60, `prueba-integrada.js` 65/65, `prueba-perfiles.js` 109/109, `prueba-celular.js` 32/32.

## 0.4.4 · 6-nov-2026 · Si usan "Registrar entrega" para un pedido suyo, se arregla solo
- **Robot (paso nuevo `ligarLibres`):** si en una "entrega sin asignar" escribieron el número de un pedido o TAREA abierto a su nombre, la pasa sola a ese pedido (foto, quién recibió, ubicación, hora real) y Operaciones queda marcado. La "sin asignar" queda ANULADA con nota. Revisa los últimos 3 días.
- **App 2.3.1:** en "+ Registrar entrega" avisa "¿Es un pedido que te asignaron? Entrégalo desde Pedidos (tienes N)" y, si escriben el número de uno de sus pedidos, ofrece "Entregarlo como pedido" con la foto y quién recibió ya puestos.
- Caso del 6-nov corregido: #16139 pasado a Operaciones.

## 0.4.3 · 5-nov-2026 · Nombre del gestor sin importar espacios
- **Robot:** reconoce al gestor aunque en Operaciones esté escrito distinto ("JoseLuis" / "Jose Luis", acentos, comillas) y manda a Operaciones el nombre tal como está en la columna I.
- **Aviso DIS-03:** si alguien registra como "entrega sin asignar" algo con número de pedido o TAREA, llega a Administración → Por revisar.
- Caso del 4–5 nov corregido a mano: #16112, #16113, #16114 y TAREA # 15247 pasados a Operaciones con su evidencia.

## 0.4.2 · 3-nov-2026 · WhatsApp en todo y traspasos que ya recibió la sucursal
- **WhatsApp** con la información (y foto, o "Agregar una foto") al terminar de **recolectar** (de dónde → a dónde, qué, quién lo lleva), al **entregar** traspasos y recolecciones, en **retorno, cancelado y no entregué** (con el motivo), en cada folio leído del escáner y en cada tarjeta de "Lo que llevo". Para todos los perfiles.
- **Robot:** si un traspaso que recolectó el gestor cambia en el Sistema de Traspasos a otro estatus (ej. EN_RECEPCION), sale de "Lo que llevo" (Estado `YA NO LO TRAE (…)`).
- **La app se actualiza sola:** busca versión nueva al abrirla y cada 30 min, y se recarga cuando no estás capturando.
- App 2.3.0 (service worker `gestores2-v8`). Pruebas: `prueba-celular.js` 32/32, `prueba-perfiles.js` 103/103.

## 0.4.1 · 3-nov-2026 · Entregas sin asignar y WhatsApp en Facturación
- **"+ Registrar entrega"** (perfil Facturación): lo que entregan sin que esté en su ruta. Qué (Medicamento, Facturas, Documentos, Efectivo con monto opcional, Insumos, Otro), dónde (IMSS unidad y área, sucursal u otro lugar), foto, quién recibió, matrícula, quién lo pidió. Folio `E-MMDD-` + iniciales + número (ej. E-1103-A1), funciona sin señal.
- Se guarda **solo en la app**: APP_Cierres con Tipo `LIBRE` y Estado `LOCAL` (no va a Operaciones). Se ve en Administración → Hoy y Buscar. Ajuste nuevo `CARPETA_LIBRES` para sus fotos (vacío = la de traspasos).
- **WhatsApp** al terminar cualquier entrega de Facturación (parada con varios, efectivo, IMSS, sin asignar), con lo capturado y la foto.
- **Vehículos:** "Sin vehículo", "A pie", etc. siempre los pueden elegir varios a la vez.
- **También para Gestoría** (app 2.2.1): "+ Registrar entrega" en su inicio, con su lista "Registrado por ti hoy". No cambia ningún script.
- App 2.2.1 (service worker `gestores2-v7`). Pruebas: `prueba-perfiles.js` 99/99.

## 0.4.0 · 3-nov-2026 · Perfiles: Gestoría, Facturación (traslados) y Administrador
- **APP_Usuarios:** columnas nuevas **Area** (Gestoría / Facturación, con lista) y **VehiculoNota**; Rol con lista (Gestor / Administrador). INSTALAR deja en Gestoría a quien no tenga área.
- **Facturación (app verde):** ruta por parada, entregar varios con una foto (`cerrarVarios`), efectivo con monto opcional y aviso si no cuadra (`CAP-09`), IMSS con área, foto del acuse (obligatoria, `EXIGIR_ACUSE_IMSS`) y matrícula, "por recoger" en cada sucursal (lo calcula el robot).
- **Administrador (app oscura):** acción `admin` con Hoy, Un gestor, Buscar, Corregir, Reasignar, Por revisar, Equipo, Vehículos y Ajustes. Nuevo `08_ADMIN.gs`. Puede cerrar a nombre de un gestor y entrar en mantenimiento.
- **Vehículos:** motivo al cambiar a medio día; columna **EnTaller** en APP_Vehiculos.
- **APP_Cierres:** columnas Monto, Clase y Corregido. Estados nuevos ANULADO y CORREGIDO.
- **Robot:** ahora pasa las recolecciones ANTES que los cierres (si alguien recoge y entrega en el mismo minuto, el traspaso ya está RECOLECTADO).
- **OPERACIONES `04_Backend_App.gs`:** acciones `reasignarGestor` (columna I) y `corregirCierre` (quita la casilla vieja, pone la nueva, el renglón viejo de APP_Entregas queda "(CORREGIDO)").
- **App 2.1.0:** `v2/perfiles.js` nuevo; service worker `gestores2-v5`.
- **Sonidos nuevos** (elegidos el 3-nov): tarea nueva = tres notas que suben · traspaso por recoger = doble marimba · escaneo correcto = doble bip · no se pudo escanear = toc-toc · entrega = ta-da · error = tres notas bajan · retorno/no entregué = dos notas iguales · volvió la señal = whoosh. Cada uno con su vibración.
- **Pruebas:** `pruebas.js` 60/60, `prueba-integrada.js` 65/65, `prueba-celular.js` 29/29, `prueba-perfiles.js` 85/85 (nuevo).

## 0.2.0 · 2-nov-2026 · Etapas 2 y 3: robot, conexión y la app del celular
- **Servidor (App Gestores · Datos):** nuevos `04_OPERACIONES.gs` (habla con la API), `05_TRASPASOS.gs` (Sistema de Traspasos), `06_GESTOR.gs` (inicio, vehículo, cerrar, recolectar, problema, documentos) y `07_ROBOT.gs` (cada minuto: pedidos, cierres, recolecciones y limpieza de lo ya entregado). Cambian `00_CONFIG`, `01_INSTALAR`, `03_API` y `09_PRUEBAS`.
- **Fotos** a las carpetas de siempre; si una carpeta no acepta (Firmas), van a "App Gestores · Respaldo fotos" y queda en APP_Problemas (`DRV-01`).
- **Efectivo, Factura, Cortes** en el contenido: exigen quién recibió y firma.
- **API de OPERACIONES** (repositorio OPERACIONES, misma rama): `04_Backend_App.gs` nuevo, rol App, el Gestor solo cierra sus pedidos, memoria de 60 s.
- **App del celular** en `v2/`: entrar una vez, vehículo y revisión, inicio con avisos y sonido, pedidos, entregar con cámara dentro de la app, firma, no entregué, paquetería, WhatsApp, escáner para recolectar y entregar, lo que llevo, manual, fila sin señal y borrador si se cierra la app.
- **Pruebas:** `pruebas.js` 45/45, `prueba-integrada.js` 61/61 (código real de OPERACIONES), `prueba-celular.js` 23/23 (navegador real).
- Puesta en marcha: [PUESTA_EN_MARCHA.md](2-MANUALES/PUESTA_EN_MARCHA.md).

## 0.1.0 · 29-oct-2026 · Etapa 1: el archivo de la app y el inicio de sesión
- **Archivos nuevos** (proyecto de Apps Script de "App Gestores · Datos"): `00_CONFIG.gs`, `01_INSTALAR.gs`, `02_SESION.gs`, `03_API.gs`, `09_PRUEBAS.gs`.
- `INSTALAR()` crea las 11 pestañas `APP_*` con sus encabezados, configuración inicial (foto obligatoria; firma y quién recibió opcionales; palabras Efectivo/Factura/Cortes exigen firma) y los 11 motivos de la app actual. Se puede correr de nuevo para reparar: nunca borra ni duplica.
- Menú **⚙ App Gestores**: Instalar / reparar, Nuevo gestor (número G-01…, contraseña temporal), Restablecer contraseña, Dar de baja, Probar etapa 1.
- Inicio de sesión con usuario y contraseña:
  - contraseñas cifradas;
  - sesión sin caducidad;
  - baja inmediata;
  - restablecer cierra las sesiones abiertas;
  - bloqueo de 15 minutos tras 5 intentos;
  - modo mantenimiento (`APP_BLOQUEADA`).
- Acciones `login`, `cambiarClave` y `yo` del contrato. Las demás responden `APP-09` hasta la etapa 2.
- Errores con los códigos de la guía (`APP-01`, `APP-02`, `APP-07`, `APP-09`, `CEL-06`, `CAP-01`).
- Pruebas: `pruebas/pruebas.js` (45/45 en el simulador). `PRUEBA_ETAPA1()` repite lo principal dentro de tu archivo.
- **No toca** Logística FED 2026, el Sistema de Traspasos ni la app actual.

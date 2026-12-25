---
title: La consola web
---

# La consola web

La consola web es la interfaz de Arkvory en el navegador. Forma parte del servidor, por lo que no se instala por separado. Abra `/console/` en la dirección de su servidor, por ejemplo `http://127.0.0.1:8080/console/` en el propio servidor o `https://arkvory.example/console/` después de configurar [HTTPS](../install/https).

La consola usa la misma API HTTP que el [cliente de línea de comandos](../protocols/cli) y el [SDK](../protocols/sdk). El servidor comprueba cada solicitud. Si un botón no aparece, significa únicamente que su cuenta o su clave no pueden usar esa operación.

## Disposición {#layout}

La barra lateral muestra las secciones. Si una sección tiene varias páginas, estas aparecen como pestañas debajo del título. En una pantalla estrecha, las secciones se abren con el botón [[ui:navigationMenu]].

| Sección              | Páginas                                                                        |
| -------------------- | ------------------------------------------------------------------------------ |
| [[ui:sectionFiles]]  | [[ui:catalog]], [[ui:packages]], [[ui:history]]                                |
| [[ui:navTransfers]]  | [[ui:upload]], [[ui:downloads]]                                                |
| [[ui:repositories]]  | [[ui:repositories]], [[ui:capacity]]                                           |
| [[ui:access]]        | [[ui:administration]], [[ui:services]]                                         |
| [[ui:sectionServer]] | [[ui:updates]], [[ui:backups]], [[ui:modules]], [[ui:cluster]], [[ui:privacy]] |
| [[ui:fleet]]         | [[ui:fleet]], [[ui:mirrors]]                                                   |
| [[ui:sectionHelp]]   | [[ui:navStart]], [[ui:help]]                                                   |
| [[ui:settings]]      | [[ui:account]], [[ui:settingsConsole]]                                         |

Las páginas de archivos trabajan con un solo repositorio. Elíjalo en la lista [[ui:repository]], junto a las pestañas: la página abierta pasa a mostrar el otro repositorio. El botón [[ui:uploadFile]] está en la parte superior de estas páginas.

[[ui:paletteOpen]], o Ctrl+K (Cmd+K en un Mac), abre una página, inicia una acción o encuentra un archivo por su nombre.

Su nombre, en la parte inferior de la barra lateral, abre un menú: [[ui:accountOpen]], [[ui:settingsConsole]], la apariencia, el idioma, [[ui:tourStart]], [[ui:reportOpen]] y [[ui:signOut]]. En un teléfono, este menú está en la barra superior.

Cada página tiene su propia dirección, como `#/catalog`, `#/packages` o `#/backups`. Un artefacto abierto tiene la dirección `#/artifact/<repository>/<id>`. Puede guardar estas direcciones como marcadores y enviarlas a otras personas. La dirección nunca contiene una contraseña, una clave ni un texto de búsqueda. Si abre un enlace antes de iniciar sesión, la consola lo abre después de que inicie sesión.

Usted solo ve las páginas que su cuenta o su clave puede usar:

| Página                                                                              | Quién la ve                                                              |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [[ui:administration]], [[ui:updates]], [[ui:modules]], [[ui:privacy]], [[ui:fleet]] | Administradores                                                          |
| [[ui:backups]]                                                                      | Los administradores y la clave de recuperación                           |
| [[ui:services]]                                                                     | La clave de recuperación y las claves de operador con derechos delegados |
| [[ui:cluster]]                                                                      | Los administradores de un [clúster](../operate/cluster)                  |

Un punto junto a [[ui:sectionServer]] significa que algo allí requiere atención, por ejemplo una versión nueva.

## Inicio de sesión {#signing-in}

Antes de iniciar sesión, la consola muestra solo la tarjeta de inicio de sesión. Las dos páginas de [[ui:sectionHelp]] se pueden abrir sin una cuenta.

1. Rellene los campos [[ui:accountName]] y [[ui:password]].
2. Seleccione [[ui:signIn]]. Una sesión dura 12 horas.
3. La consola abre los archivos del primer repositorio que usted puede leer.

Para conectarse con una clave en lugar de una contraseña, abra [[ui:keySignIn]], pegue la clave y seleccione [[ui:connect]]. La clave permanece en la memoria de esta pestaña del navegador. La consola nunca la guarda.

El botón [[ui:signUp]] aparece solo cuando el administrador permite el autorregistro. [[ui:signOut]], en el menú de su cuenta, termina la sesión.

Para cambiar su contraseña o crear un token de acceso personal, abra [[ui:accountOpen]] en el mismo menú. Un token de acceso personal es una clave para sus propias herramientas. Consulte [Cuentas y acceso](../use/accounts).

### El primer propietario {#the-first-owner}

Una instalación nueva no tiene cuentas. El instalador gráfico de Windows `Arkvory-Setup-x64.exe` emite él mismo el código de instalación y abre la consola con él, así que usted empieza en el paso 3. Con el script de Windows PowerShell, Linux o Docker, siga todos los pasos:

1. En el servidor, ejecute `arkvory owner-code` como administrador. Muestra un código de instalación de un solo uso y una dirección de la consola que ya lo incluye.
2. Abra la dirección, o abra [[ui:navStart]], expanda [[ui:welcomeOwner]] e introduzca el código en [[ui:welcomeSetupCode]].
3. Introduzca un nombre y una contraseña de al menos 10 caracteres, y seleccione [[ui:welcomeCreate]]. La consola inicia su sesión.

Un código vale durante 24 horas y una sola vez; un código nuevo sustituye al anterior. El formulario funciona solo mientras no existan cuentas. La clave de recuperación nunca se introduce en el navegador. El propietario es administrador. Además, obtiene acceso de escritura al repositorio `releases` mediante el grupo `arkvory-owners`.

## Archivos {#library}

### Todos los archivos {#artifacts}

La página [[ui:catalog]] muestra los archivos publicados del repositorio. Busque por nombre o por un valor de metadatos. En [[ui:filters]] puede indicar además una etiqueta, y una clave y un valor exactos. Cada fila muestra el nombre, el tamaño, la hora de publicación, las etapas y las etiquetas. Seleccione el nombre para ver los detalles de un archivo, o [[ui:download]] para guardarlo. El botón [[ui:more]] muestra la página siguiente.

### Paquetes {#packages}

La página [[ui:packages]] muestra las versiones de UPack registradas. Introduzca el [[ui:packageName]] exacto, o abra [[ui:filters]] para elegir [[ui:packageGroup]], [[ui:sortBy]] y [[ui:groupBy]]. La lista cambia al instante. La columna de etapas muestra dónde se ha promovido cada versión. Consulte [Paquetes](../use/packages).

### Historial de archivos {#file-history}

Una ruta de archivo, como `builds/game/1.4/GameSetup.exe`, puede apuntar a contenido nuevo muchas veces. Cada cambio es una versión nueva. En [[ui:history]], seleccione un archivo de la lista, o escriba su ruta y seleccione [[ui:historyLoad]]. Verá cada versión con su autor y su hora. Puede abrir cualquier versión para descargar su contenido original. Restaurar una versión antigua crea una versión nueva; no elimina nada. Consulte [Archivos y rutas](../use/files).

### Detalles del artefacto {#artifact-details}

La página de un archivo empieza con su nombre y los botones [[ui:download]] y [[ui:downloadLink]]; este último crea un enlace que funciona durante una hora sin clave. Debajo aparecen:

- **Resumen**: [[ui:summarySize]], [[ui:summaryCreated]] y [[ui:summaryHash]] con un botón [[ui:copyHash]].
- [[ui:stagesTitle]]: [[ui:stageAdd]] marca el artefacto con una etapa, como `qa` o `release`. [[ui:promoteTitle]] lo publica en otro repositorio. Consulte [Promoción](../use/promotion).
- **Propiedades**: [[ui:labels]], [[ui:collections]] y [[ui:metadataFields]]. Seleccione [[ui:save]] para guardarlos. El archivo en sí no cambia.
- [[ui:attachmentsTitle]]: [[ui:attachmentAdd]] vincula un manifiesto, un SBOM, una firma, un informe u otro archivo a esta compilación. [[ui:attachmentHistory]] muestra los conjuntos anteriores.
- [[ui:settingsAdvanced]]: [[ui:register]] indexa un archivo UPack y [[ui:assign]] convierte este artefacto en el contenido actual de una ruta de archivo. Aquí está también el ID del artefacto.
- [[ui:deletionTitle]]: [[ui:deletionInspect]] muestra qué sigue usando el artefacto. Para eliminarlo, pegue el ID del artefacto y seleccione [[ui:deletionSubmit]]. Eliminar requiere una clave de servicio con la acción `artifact.delete`: una sesión con contraseña, un token personal y la clave de recuperación no pueden eliminar.

## Transferencias {#transfers}

### Subida {#upload}

En [[ui:upload]], suelte un archivo o elíjalo. También puede soltarlo en cualquier otra página de la consola: va al repositorio elegido y esta página se abre sola. La subida empieza de inmediato: la consola calcula el SHA-256 del archivo y después lo envía en partes. Un archivo UPack se registra automáticamente como paquete. Los archivos terminados aparecen en la lista de abajo; seleccione un nombre para abrir el archivo. Puede elegir varios archivos a la vez: se suben uno tras otro. Si solo puede leer el repositorio, la página lo indica y no ofrece la subida. Un archivo que añada mientras otro está en pausa va primero; el que está en pausa espera a [[ui:uploadContinue]].

[[ui:pause]] detiene la transferencia y conserva las partes ya subidas; [[ui:uploadContinue]] envía el resto. Para continuar más tarde, guarde el [[ui:uploadId]]: introdúzcalo en [[ui:resumeTitle]] y después elija el mismo archivo. El navegador le avisa antes de que abandone la página durante una subida. Consulte [Transferencias](../use/transfers).

### Descargas {#downloads}

La página [[ui:downloads]] es una cola de los archivos que descarga desde la consola. La consola comprueba el SHA-256 de cada archivo antes de guardar el archivo final.

- Los botones [[ui:downloadsPause]], [[ui:downloadsResume]], [[ui:downloadsClearWaiting]], [[ui:downloadsCancel]] y [[ui:downloadsClearFinished]] controlan toda la cola.
- En [[ui:downloadSettings]] se establecen [[ui:downloadConcurrency]] (de 1 a 8), [[ui:downloadInterval]] y [[ui:downloadWait]]. Allí mismo, [[ui:downloadsHold]] hace esperar las nuevas descargas antes de que haya algo en la cola.
- Tras recargar la página, vuelva a iniciar sesión y abra esta página: la cola vuelve sola. Después reanude cada archivo y elija dónde guardarlo.

Las descargas grandes requieren Chrome o Edge en una dirección segura (HTTPS o el equipo local). Los datos temporales se quedan en el almacenamiento privado del navegador.

## Repositorios, acceso y servidor {#resources}

### Usuarios y acceso {#users-and-access}

Los administradores gestionan las cuentas de las personas en [[ui:administration]]. [[ui:createUser]] pide un nombre, una contraseña y el acceso: lectura o escritura en un repositorio, un grupo o derechos de administrador. Con eso, la persona ya puede empezar a trabajar. [[ui:accessManage]], en la fila de una persona o de un grupo, reúne todo en una sola ventana: los grupos o los miembros, el acceso a los repositorios, una contraseña nueva y [[ui:disableUser]].

Un repositorio no tiene un paso de creación independiente: existe en cuanto lo nombra un grupo o una política de servicio. Consulte [Cuentas y acceso](../use/accounts).

### Repositorios {#repositories}

La página [[ui:repositories]] muestra los repositorios que usted puede ver, con el apartado [[ui:repositoryRights]]. El nombre de un repositorio abre sus archivos. Cada fila tiene [[ui:repositoryStorage]] (cuota, limpieza automática y limpieza física, debajo de la lista; requiere una clave de servicio con las acciones `storage.read` o `storage.manage`) y, para los administradores, [[ui:repositoryAccess]]. Un repositorio espejo muestra la insignia [[ui:mirrorBadge]]. Consulte [Repositorios](../use/repositories) y [Almacenamiento](../operate/storage).

### Claves de servicio {#service-access}

La página [[ui:services]] reúne las cuentas de herramientas y sistemas de CI. Para ver esta página, conéctese con la clave de recuperación o con una clave de operador. Seleccione [[ui:serviceCreate]], introduzca un nombre y elija el repositorio y sus permisos: [[ui:bindingRead]] y [[ui:bindingPublish]] rellenan conjuntos habituales.

La cuenta nueva se abre con el formulario de su primera clave. Seleccione [[ui:keyIssue]]. El secreto se muestra una sola vez: cópielo, confirme la opción [[ui:keySaved]] y seleccione [[ui:keyActivate]]. Una clave que no se activa caduca a los 15 minutos. Use [[ui:keyRotate]] para sustituir una clave por otra y [[ui:keyRevoke]] para cancelarla de forma definitiva. [[ui:delegations]] permite al propietario conceder a un operador derechos administrativos limitados.

### Actualizaciones {#updates}

La página [[ui:updates]] indica primero si hay una versión nueva lista. Seleccione [[ui:updateCheck]] o [[ui:updateInstall]]. En [[ui:updateSettings]], active [[ui:updateAutomatic]] y elija la [[ui:updateHour]]. Consulte [Actualizaciones](../install/updates).

### Copias de seguridad {#backups}

La página [[ui:backups]] indica primero si las copias de seguridad están en buen estado y después muestra la última copia, la próxima ejecución, el agente de copias de seguridad y el almacén de copias. Cada aviso indica el paso siguiente; el botón [[ui:backupScheduleOn]] pone en marcha la programación diaria con un solo clic. Seleccione [[ui:backupRun]] para iniciar una copia. El apartado [[ui:backupPoints]] enumera los puntos de restauración; puede verificar cada byte de un punto o fijarlo. El apartado [[ui:backupPlan]] define la hora diaria, la zona horaria y cuántos puntos se conservan. La restauración es un comando que se ejecuta en el servidor. Consulte [Copias de seguridad](../operate/backups).

### Primeros pasos y referencia de la API {#getting-started-and-api-reference}

La página [[ui:navStart]] muestra los primeros pasos para un servidor nuevo. La página [[ui:help]] enumera comandos de ejemplo. Debajo están, por grupos, las operaciones de la API que puede invocar su cuenta o clave actual; [[ui:helpLoad]] las lee de nuevo.

## Comentarios {#feedback}

Después de iniciar sesión, el botón [[ui:reportOpen]] envía un mensaje a ProAnima Studio a través del hub. Puede agregar hasta 6 imágenes y una dirección de correo electrónico para recibir la respuesta. Los administradores pueden adjuntar el registro del servidor. Seleccione [[ui:reportShow]] para ver exactamente qué se envía.

## Apariencia e idioma {#appearance-and-language}

El control [[ui:theme]] tiene tres opciones: [[ui:system]], [[ui:light]] y [[ui:dark]]. El control [[ui:language]] empieza por [[ui:languageSystem]], la opción predeterminada: la consola sigue los idiomas del navegador y, si ninguno coincide, recurre al inglés. Después enumera todos los idiomas de la consola con su propio nombre: Русский, English, Deutsch, Français, Español, Português (Brasil), 简体中文, 日本語, 한국어, हिन्दी y العربية. La página cambia al instante, sin recargarse y sin perder lo que haya escrito; en árabe se lee de derecha a izquierda. El botón [[ui:helpDocs]] de la sección [[ui:help]] abre esta documentación en el idioma de la consola. El navegador guarda solo el tema y el idioma, nada sobre su cuenta ni sobre sus repositorios.

La página [[ui:settingsConsole]] se abre con Ctrl+, o Cmd+, y ordena estas opciones igual que los demás productos de ProAnima: [[ui:settingsGeneral]] (idioma), [[ui:settingsAppearance]] (tema), [[ui:settingsAccount]], [[ui:updates]], [[ui:privacy]], [[ui:settingsAdvanced]] y [[ui:settingsAbout]]. Cada cambio se aplica al instante. Los administradores ven además enlaces a las páginas de licencia, actualizaciones y estadísticas. [[ui:settingsReset]] devuelve el idioma y el tema de este navegador a sus valores predeterminados. [[ui:settingsAbout]] muestra la versión a los administradores y enlaza el sitio del producto, las notas de versión, las licencias de terceros, la información legal y la privacidad; [[ui:aboutCopy]] copia lo que necesita un mensaje de comentarios.

## Recorridos guiados {#guided-tours}

Tras el primer inicio de sesión, un recorrido breve muestra las partes principales de la ventana: las secciones, la lista de repositorios, la búsqueda rápida, los ajustes y el menú de su cuenta. Cada pantalla clave (artefactos, paquetes, detalles del artefacto, subida, descargas, usuarios y acceso, sitios, copias de seguridad, módulos y ajustes) muestra su propio recorrido la primera vez que la abre. [[ui:tourSkip]] siempre está visible; [[ui:tourSkip]], Escape y [[ui:tourDone]] terminan un recorrido, y no vuelve a abrirse solo. [[ui:tourStart]], en el menú de su cuenta, muestra en cualquier momento el recorrido de la pantalla actual. En [[ui:settingsConsole]] › [[ui:settingsGeneral]], desactive [[ui:settingsTours]] o elija [[ui:tourRestart]]; [[ui:settingsReset]] también vuelve a activar los recorridos. El navegador solo guarda qué recorridos ha terminado.

## Arkvory Pro {#arkvory-pro}

[[ui:proOpen]] en [[ui:modules]] y en [[ui:settingsConsole]] › [[ui:settingsAccount]] muestra lo que añaden los módulos de pago: deduplicación y transferencias delta; sin licencia, los datos siguen siendo legibles. La consola no vende Pro: desde la misma ventana puede escribir a ProAnima Studio, y [[ui:licenceHaveKey]] muestra el comando que activa una clave en el servidor. Consulte [Licencias](../operate/licenses).

## Páginas relacionadas {#related-pages}

- [Inicio rápido](./quick-start)
- [Conceptos](./concepts)
- [Cuentas y acceso](../use/accounts)
- [Solución de problemas](../operate/troubleshooting)

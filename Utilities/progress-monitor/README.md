# Monitor reutilizable de lotes

Enlace fijo: https://davidruizgarci.github.io/chondrichthyan_smears/progress/

La página consulta exclusivamente http://127.0.0.1:8770/api/status en el ordenador del navegador. No sube imágenes, anotaciones, rutas locales ni el registro de lotes a GitHub. No utiliza analítica ni dependencias externas. Funciona con Chrome/Edge de escritorio; la primera conexión puede pedir permiso para acceder a las aplicaciones del dispositivo. Véase la documentación de Chrome: https://developer.chrome.com/blog/local-network-access . No desactivar protecciones ni cambiar políticas del navegador. Alternativa local: http://127.0.0.1:8770/.

## Registrar cada lote nuevo (lo hace el agente que lo inicia)

Desde esta carpeta, ejecutar Node con register.cjs y los argumentos --root (raíz local del proyecto), --id (identificador único), --specimen, --state, --progress, --publication y --outputs. Estos cuatro últimos son rutas relativas a la raíz; outputs es RevisionWeb del individuo. Crear primero los archivos de estado/progreso. Ejecutar después node start.cjs --root <raíz>. start.cjs reutiliza un servicio compatible o lo inicia sin ventana y registra su PID en CONTINUIDAD/monitor_pid.txt. No volver a arrancar inferencia para registrar su progreso.

El registro privado queda en 00_Documentation/CONTINUIDAD/monitor_jobs.json; no añadirlo a Git. Contiene activeId y jobs; cada trabajo guarda solo las rutas necesarias para leer el estado. Compartir ese archivo por OneDrive no traslada permisos de navegador ni inicia procesos en otro ordenador.

## Contrato de un lote compatible

- state: JSON con status: inference_running, associating_manual_labels, verifying_and_publishing, completed o failed. completed solo después de comprobar y guardar todos los formatos.
- progress: JSON con images_complete, images_total, tiles_complete, tiles_total, current_image. Actualizar con escritura atómica. No presupone diez imágenes.
- publication: status published, summary con una entrada por imagen y outputs con path relativo a outputs y sha256 por archivo generado. No incluir fotos en la lista de exportaciones.
- El monitor no ejecuta inferencia ni cambia datos. Solo anuncia listo tras completed y verificación de todos los archivos del manifiesto. Falta de actualización se muestra como aviso, no como prueba de caída. La disponibilidad puede cambiar si las exportaciones se alteran posteriormente.

El servicio escucha únicamente en loopback. Admite GET/OPTIONS, rutas explícitas, Host local y CORS solo desde el origen oficial de Pages o localhost. No hay endpoints de escritura, arranque, parada o lectura de archivos. Una página de GitHub no puede arrancar por sí misma un proceso del ordenador: el servicio se inicia junto a cada lote. El monitor no permite consultar otro ordenador ni un móvil sin infraestructura adicional.

## Verificación

node test.cjs prueba tamaños de lote variables, estados, SHA-256, corrupción de exportaciones, rutas, CORS y solicitudes privadas. Usa un directorio temporal; no cambia datos científicos.

Optional registry field kind can be comparison or annotations (default). Experimental comparisons show an experiment-completed message and do not display instructions implying that the results are an Automatic annotation package.

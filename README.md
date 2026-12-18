# Chondrichthyan smears

Revisión y análisis de recuentos celulares en frotis de condrictios y comparación con recuentos en fresco.

## Editor web

[**Abrir Smear Review**](https://davidruizgarci.github.io/chondrichthyan_smears/editor/) — versión 2026-12-18.

Abre una foto local y su JSON, o selecciona RevisionWeb y continúa la revisión del destino. La aplicación prefiere HumanReviewed cuando existe y, en su defecto, Automatic. Usa Chrome o Edge de escritorio para guardar en carpetas.

Permite ajustar y eliminar rectángulos, elegir una categoría persistente para clasificar cajas con un clic y heredarla al dibujar cajas nuevas. La cuadrícula opcional divide la foto en zonas de 500 px: pulsa el botón de la esquina superior derecha para alternar cada zona entre rojo y verde. Editar una caja vuelve a dejar pendiente su zona. Arrastra para seleccionar varias cajas o usa «Seleccionar varias». Ctrl + clic izquierdo añade o quita cajas del grupo. Ctrl + clic derecho elimina la caja o el grupo seleccionado. Los controles de edición están en el menú Herramientas, en la esquina superior derecha de la imagen. Marca «Solo dudosas» para revisar las observaciones y asignar una clasificación final que retire la duda. La pestaña Imagen permite marcar la revisión como pendiente o definitiva. Los cambios posteriores devuelven el estado a pendiente; este estado de trabajo no equivale a aprobación científica.

Guardar todo en sus carpetas escribe JSON/ROI/YOLO/Recuentos/HumanReviewed/<foto>, archiva cada estado anterior dentro de cada carpeta <formato>/HumanReviewed/<foto>/VersionAnterior_AAMMDDHHmm (añade un sufijo si coincide el minuto) antes de escribir la revisión actual y registra la procedencia automática. Guardar JSON revisado, Exportar ROI y Exportar YOLO actualizan solo su formato; la web crea las carpetas y recuerda el destino autorizado. Descargar ZIP completo genera una copia portátil con JSON, ROI y YOLO, sin fotografías y sin actualizar las carpetas. Los indicadores distinguen guardados parciales de un guardado completo. Automatic y las fotografías no se modifican. El JSON permite reabrir el trabajo; cada foto exporta un único TODAS.zip ImageJ con todas las cajas activas, categorías, dudas y metadatos de revisión. Las etiquetas YOLO pendientes no son datos aprobados para entrenar. Un guardado no valida clases, cajas ni cobertura.

Los datos se procesan en el navegador y se guardan en la carpeta local autorizada. No se suben a GitHub ni se sincronizan entre revisores. Al pasar de localhost al sitio oficial hay que autorizar el destino de nuevo. La web no ejecuta Cellpose, YOLO o SAM2; las propuestas se generan por scripts locales. Para rescatar una edición abierta existe una descarga JSON independiente.

## Estructura del repositorio

- Scripts R numerados: preparación, seguimiento y análisis de recuentos.
- Utilities/: utilidades del proyecto R.
- docs/editor/: aplicación web estática y módulos de cálculo y exportación.
- docs/index.html: entrada pública e instrucciones.
- PUBLISHING.md: pasos para activar Pages y configurar la descripción del repositorio.

Los datos originales, resultados científicos, entornos Python y pesos de modelos permanecen fuera del repositorio. docs contiene únicamente la interfaz pública. Las carpetas del proyecto completo y el repositorio de código no son equivalentes.

## Estrategia de automatización prevista

Reutilizar componentes existentes y adaptarlos a los datos del taxón: YOLO para detección y clasificación, SAM2 para contornos guiados por cajas y Cellpose-SAM como referencia comparativa. AutoCBC es un ejemplo de integración existente, no un modelo validado para nuestros condrictios. Todavía no se ha implementado el flujo local YOLO+SAM2.

Fuentes: [AutoCBC](https://github.com/marcoom/auto-cbc), [Cellpose](https://github.com/MouseLand/cellpose), [SAM2](https://github.com/facebookresearch/sam2).

La validación separará individuos de entrenamiento y evaluación. Los criterios celulares, campos parcialmente anotados y correspondencia temporal con fresco requieren revisión explícita.

La primera vez selecciona la carpeta RevisionWeb correspondiente. Chrome y Edge recuerdan el permiso y el destino por conjunto de fotos. El navegador no comparte la ruta absoluta de una foto abierta; por eso la primera selección requiere autorización manual. El editor verifica la identidad de la foto antes de guardar.

Para abrir la copia local desde PowerShell ejecuta el script tools/Iniciar_editor.ps1 en la raíz del repositorio. Requiere Node.js y abre http://127.0.0.1:8790/editor/.

# Chondrichthyan smears

Revisión y análisis de recuentos RBC/WBC en frotis de condrictios y comparación con recuentos en fresco.

## Editor web

Editor publicado y carga comprobada el 11 de diciembre de 2026:
https://davidruizgarci.github.io/chondrichthyan_smears/editor/

La web permite abrir una carpeta local, revisar puntos, cajas y contornos y guardar una carpeta nueva sin ZIP. Usar Chrome o Edge de escritorio. Las imágenes y anotaciones de investigación se comparten por OneDrive, fuera del sitio público. El guardado no sobrescribe las fuentes ni sincroniza cambios entre revisores.

El piloto de importación preparado es SPD_51_78. Puede abrir una revisión exportada con project.json e images/, o su contexto con Contexto/Imagenes y Derivados/anotaciones.json. Otras especies e individuos requieren preparar datos compatibles, aunque sus ROI ya estén archivados.

Los borradores Cellpose quedan separados de los contornos humanos y pendientes de revisión. La corrección del redibujado rosa pasó pruebas técnicas, pero la comprobación visual en la sesión de David continúa pendiente. La web no ejecuta YOLO, SAM2 o Cellpose y no es todavía un contador automático validado.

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

# Publicar el editor en GitHub Pages

## 1. Estado de esta preparación

Publicación autorizada y completada el 11 de diciembre de 2026. Commit inicial de publicación: f8d5cc7. Pages sirve main/docs y About enlaza al editor. Se comprobó la carga de la URL pública sin errores de consola. Los datos no se han subido y los scripts R existentes se conservan. El ensayo de revisión y guardado con datos del usuario sigue pendiente.

## 2. Revisar y subir

Desde el checkout local de chondrichthyan_smears, revisar git status y el diff de README.md y .gitignore. La regla que ignoraba docs/ debe permitir versionar el sitio.

Añadir los archivos concretos de la publicación: docs/, PUBLISHING.md, README.md y .gitignore. Revisar separadamente los archivos locales ya existentes sin seguimiento (0_setup.R, Utilities/ y el .Rproj) antes de decidir si se incluyen. No usar la carpeta científica completa como raíz de publicación.

Comprobar el contenido preparado y hacer el commit y push mediante el flujo habitual de David.

## 3. Activar Pages

En https://github.com/davidruizgarci/chondrichthyan_smears/settings/pages:

1. Source: Deploy from a branch.
2. Branch: main.
3. Folder: /docs.
4. Guardar y esperar a que el despliegue termine correctamente.

URL esperada de entrada: https://davidruizgarci.github.io/chondrichthyan_smears/
URL esperada del editor: https://davidruizgarci.github.io/chondrichthyan_smears/editor/

Comprobar ambas URL antes de enviar el correo. Hasta entonces son enlaces previstos.

## 4. Descripción y enlace del repositorio

En About, usar como Website la URL del editor ya comprobada.

Descripción propuesta:
RBC/WBC smear annotation and review for chondrichthyans, with R workflows for comparison against fresh counts.

Topics propuestos: chondrichthyes, hematology, microscopy, annotation, cell-counting, imagej, r.

## 5. Ensayo desde la URL pública

- Abrir en Chrome o Edge de escritorio y comprobar que no aparecen los cargadores exclusivos de localhost.
- Abrir una revisión local de prueba sin tocar los originales.
- Comprobar puntos, cajas y capas Cellpose/humana, especialmente WBC_0002 y WBC_0004.
- Guardar una nueva carpeta de prueba y reabrirla para confirmar geometría y procedencia.
- Verificar que la consola/red no intenta cargar fotografías desde rutas Windows ni del servidor de David.
- Confirmar que no se requiere un ZIP y que la carga local de imágenes no se presenta como sincronización con OneDrive.

## 6. Datos y modelos

No se han incluido JPEG, TIFF, ROI, JSON de investigación, CSV de recuentos, entornos o pesos en docs/. Los paquetes de propuestas se importan desde el equipo del revisor. GitHub Pages sirve HTML/CSS/JavaScript, no un proceso Python. La inferencia futura necesitará un proceso local o servicio específico.

La licencia del repositorio existente se conserva. Citar recursos no equivale a incorporar su código. Antes de integrar o distribuir AutoCBC, Ultralytics o pesos Cellpose/SAM2, comprobar las licencias concretas de código, datos y pesos y su compatibilidad con el modo de distribución elegido.

Referencia oficial: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

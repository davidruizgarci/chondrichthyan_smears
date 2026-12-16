# Publicación del editor

Sitio: https://davidruizgarci.github.io/chondrichthyan_smears/editor/

GitHub Pages sirve main/docs. Actualización 2026-12-16: editor actual por fotografía con taxonomía v2 y guardado organizado Automatic/HumanReviewed. Se conserva la licencia y los scripts científicos existentes.

Solo se publican HTML, CSS, módulos JavaScript, instrucciones y un marcador VERSION.json. No incluir fotos, ROI, JSON de investigación, CSV de recuentos, máscaras, pesos, entornos o servidores locales. Los modelos se ejecutan fuera del sitio estático.

## Verificación

Las pruebas sobre copias temporales comprueban apertura de JSON, prioridad HumanReviewed/fallback Automatic, escritura por foto, preservación del borrador automático, backup, rechazo de revisiones obsoletas y hashes de fotografías. Revisar además el despliegue Pages y los recursos publicados. La selección nativa y permisos deben probarse desde Chrome/Edge en el origen público.

Al cambiar de localhost a Pages se debe autorizar de nuevo el destino. Conservar un JSON de rescate antes de recargar una sesión con trabajo abierto. El sitio no copia datos de investigación al servidor ni sincroniza OneDrive.

Para actualizar, preparar el diff de docs/editor, docs/index.html y documentación, comprobar que no haya rutas privadas o recursos de localhost, publicar el commit autorizado y verificar el workflow de Pages y VERSION.json. El historial Git permite recuperar la interfaz anterior.

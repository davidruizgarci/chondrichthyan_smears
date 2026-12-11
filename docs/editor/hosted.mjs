import './app.mjs';

// 1. Hide localhost-only loaders after the application has installed its controls.
for (const id of ['pilot', 'cpDavid', 'cpLoad']) {
  document.getElementById(id).hidden = true;
}

// 2. Explain local file access without implying cloud synchronisation or inference.
document.getElementById('notice').textContent = 'Abre una carpeta de revisión con project.json e imágenes, o el contexto preparado de SPD_51_78. Las imágenes se leen en tu equipo. Guardar crea una carpeta nueva. Usa Chrome o Edge de escritorio.';
const help = document.createElement('p');
help.className = 'muted';
help.textContent = 'En la web pública, importa un paquete Cellpose local si hace falta. Este editor revisa anotaciones: no ejecuta YOLO, SAM2 o Cellpose ni sincroniza cambios con OneDrive. Los contornos Cellpose siguen pendientes y separados de los humanos.';
document.getElementById('cpFile').closest('label').after(help);

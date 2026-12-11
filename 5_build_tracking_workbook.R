# 1. Define project inputs and the generated workbook ----------------------------
# Run this after 3_prepare_fresh_counts.R. All scientific calculations remain in R.
project_dir <- "C:/Users/david/OneDrive/Projects_Groups/IEO/Frotis/Elasmobranch_BloodSmears"
args <- commandArgs(trailingOnly = TRUE)
if (length(args) >= 1) project_dir <- args[1]
output_dir <- file.path(project_dir, "03_FreshCounts")
if (length(args) >= 2) output_dir <- args[2]
dir.create(output_dir, recursive = TRUE, showWarnings = FALSE)
fresh_file <- file.path(project_dir, "03_FreshCounts/FreshCounts_all_individuals.csv")
smear_source <- "C:/Users/david/OneDrive/Students/2026_Internship_Camila_Isa_Mar/ELASMOBRANQUIOS/RecuentoCelular/Smears"
manual_dir <- file.path(project_dir, "02_ManualCounts")
decision_file <- file.path(project_dir, "03_FreshCounts/Review_decisions.csv")
workbook_file <- file.path(output_dir, "Seguimiento_Frotis.xlsx")

# 2. Read fresh records without inheriting old photograph flags -------------------
# One fresh source row remains one assessment record; raw strings are preserved.
fresh <- read.csv2(fresh_file, stringsAsFactors = FALSE, check.names = FALSE)
stopifnot(nrow(fresh) > 0, !anyDuplicated(fresh$Source_row))
fresh$Registro <- sprintf("FRESH_%04d", fresh$Source_row)
fresh$SpecimenID_original <- fresh$SpecimenID
fresh$SpecimenID <- trimws(fresh$SpecimenID)

# 3. Inventory photographs from source and consolidated manual folders -----------
# The fixed species list prevents camera names such as IMG_2024_09 becoming IDs.
files <- unique(c(list.files(smear_source, recursive = TRUE, full.names = TRUE), list.files(manual_dir, recursive = TRUE, full.names = TRUE)))
files <- files[!grepl("[/\\\\]YOLO[/\\\\]|David_Draft", files, ignore.case = TRUE)]
id_pattern <- "(SPD|BSH|CYP|ETB|GSH|SND|PDG|CSQ|SSK|CYO|AML|HYP|LCH|PLS|SCH)_[0-9]+_[0-9]+"
file_ids <- regmatches(files, regexpr(id_pattern, files))
matched <- grepl(id_pattern, files)
files <- files[matched]
file_ids <- sub("SPD_80_91", "SPD_86_91", file_ids, fixed = TRUE)
images <- grepl("\\.(jpg|jpeg|png|tif|tiff)$", files, ignore.case = TRUE)
photo_files <- data.frame(Individuo = file_ids[images], Archivo = basename(files[images]), Ruta = files[images], stringsAsFactors = FALSE)
photo_files$Archivo <- sub("SPD_80_91", "SPD_86_91", photo_files$Archivo, fixed = TRUE)
photo_files$Consolidada <- startsWith(normalizePath(photo_files$Ruta, winslash = "/"), normalizePath(manual_dir, winslash = "/"))

# Collapse versions by specimen plus filename; this is not verified field identity.
photo_key <- paste(photo_files$Individuo, photo_files$Archivo, sep = "|")
photo_order <- order(!photo_files$Consolidada, photo_files$Ruta)
photos <- photo_files[photo_order, ]
photos$Clave <- photo_key[photo_order]
photo_versions <- table(photo_key)
photos <- photos[!duplicated(photos$Clave), ]
photos$Versiones_localizadas <- as.integer(photo_versions[photos$Clave])
photos$Consolidada <- ifelse(photos$Clave %in% photo_key[photo_files$Consolidada], "Si", "No")
photos$Evaluacion <- "Sin vincular"
photos <- photos[c("Individuo", "Archivo", "Consolidada", "Versiones_localizadas", "Evaluacion", "Ruta")]

# 4. Inventory local ROI without pooling reviewer alternatives -------------------
# Principal means direct ROI under one of the six explicitly selected specimens.
selected <- read.csv(file.path(project_dir, "00_Documentation/Selection_2026-12-11/selected_counts.csv"), fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE)
roi_paths <- list.files(manual_dir, pattern = "\\.roi$", recursive = TRUE, full.names = TRUE, ignore.case = TRUE)
roi_paths <- roi_paths[!grepl("David_Draft", roi_paths, fixed = TRUE)]
roi_ids <- regmatches(roi_paths, regexpr(id_pattern, roi_paths))
roi_status <- ifelse(grepl("/Draft/|\\\\Draft\\\\", roi_paths), "Draft", "Alternativa pendiente")
for (specimen_id in selected$specimen) {
  # Only direct files are principal: nested reviewer copies remain alternatives.
  is_direct <- normalizePath(dirname(roi_paths), winslash = "/") == normalizePath(file.path(manual_dir, "SPD", specimen_id), winslash = "/")
  roi_status[is_direct] <- "Principal"
}
roi <- data.frame(Individuo = roi_ids, Archivo = basename(roi_paths), Estado = roi_status, Clase = ifelse(grepl("RBC", basename(roi_paths), ignore.case = TRUE), "RBC", ifelse(grepl("WBC", basename(roi_paths), ignore.case = TRUE), "WBC", "Sin clasificar")), Ruta = roi_paths, stringsAsFactors = FALSE)
roi$Revisor <- selected$reviewer[match(roi$Individuo, selected$specimen)]
roi$Revisor[is.na(roi$Revisor)] <- "Ver procedencia Draft"

# 5. Build the specimen overview using exact IDs --------------------------------
# Zero-padding aliases remain explicit candidates; only SPD_80_91 was confirmed.
ids <- sort(unique(c(fresh$SpecimenID, photos$Individuo, roi$Individuo)))
individuals <- data.frame(Individuo = ids, Especie = sub("_.*", "", ids), stringsAsFactors = FALSE)
individuals$Fotos <- ifelse(ids %in% photos$Individuo, "Si", "No localizada")
individuals$Archivos_foto <- as.integer(table(factor(photos$Individuo, levels = ids)))
individuals$Fotos_en_proyecto <- ifelse(ids %in% photos$Individuo[photos$Consolidada == "Si"], "Si", "No")
individuals$ROI <- ifelse(ids %in% roi$Individuo, "Si", "No localizado")
individuals$Referencia_ROI <- ifelse(ids %in% roi$Individuo[roi$Estado == "Principal"], "Principal", ifelse(ids %in% roi$Individuo[roi$Estado == "Draft"], "Draft", ifelse(ids %in% roi$Individuo, "Pendiente", "Sin ROI")))
individuals$Fresco <- ifelse(ids %in% fresh$SpecimenID[!is.na(fresh$RBC_mm3_numeric) | !is.na(fresh$WBC_used)], "Si", ifelse(ids %in% fresh$SpecimenID, "Registro sin valores", "No localizado"))
individuals$Registros_fresco <- as.integer(table(factor(fresh$SpecimenID, levels = ids)))
individuals$Enlace_foto_muestra <- ifelse(individuals$Fotos == "Si" & individuals$Registros_fresco > 0, "Por verificar", "Sin enlace")
individuals$Nota_ID <- ""
alias_file <- file.path(project_dir, "00_Documentation/Meeting_Miguel/ID_equivalence_candidates.csv")
aliases <- read.csv(alias_file, fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE)
for (i in seq_len(nrow(aliases))) {
  # Display both IDs instead of assuming they identify the same biological sample.
  individuals$Nota_ID[ids == aliases$fresh_id[i]] <- paste("Posible foto como", aliases$image_id[i])
  individuals$Nota_ID[ids == aliases$image_id[i]] <- paste("Posible fresco como", aliases$fresh_id[i])
}

# 6. Keep manual decisions separate from generated output ------------------------
# Never overwrite this input when refreshing; the workbook shows a read-only copy.
if (!file.exists(decision_file)) {
  decisions <- data.frame(Individuo = ids, Prioridad = "", Accion = "", Revisor = "", Notas = "", stringsAsFactors = FALSE)
} else {
  decisions <- read.csv2(decision_file, stringsAsFactors = FALSE)
  stopifnot(!anyDuplicated(decisions$Individuo))
  # Append newly discovered IDs without replacing any previous manual decisions.
  new_ids <- setdiff(ids, decisions$Individuo)
  if (length(new_ids) > 0) decisions <- rbind(decisions, data.frame(Individuo = new_ids, Prioridad = "", Accion = "", Revisor = "", Notas = ""))
}
decision_index <- match(ids, decisions$Individuo)
individuals$Prioridad <- decisions$Prioridad[decision_index]
individuals$Accion <- decisions$Accion[decision_index]
individuals <- individuals[order(individuals$Referencia_ROI != "Principal", individuals$Fotos != "Si", individuals$Especie, individuals$Individuo), c("Individuo", "Especie", "Fotos", "ROI", "Fresco", "Referencia_ROI", "Archivos_foto", "Fotos_en_proyecto", "Registros_fresco", "Enlace_foto_muestra", "Nota_ID", "Prioridad", "Accion")]

# 7. Build simple assessment and concentration views -----------------------------
# Missing values remain blank; measured zero is retained as numeric zero.
samples <- data.frame(Registro = fresh$Registro, Individuo = fresh$SpecimenID, Tiempo_postcaptura = fresh$TimePostCapture_numeric, Fecha = fresh$Date, Fecha_laboratorio = fresh$Lab.Date, Foto_asignada = "Por verificar", Fila_fuente = fresh$Source_row)
counts <- data.frame(Registro = fresh$Registro, Individuo = fresh$SpecimenID, RBC_por_mm3 = fresh$RBC_mm3_numeric, Granulocitos_por_mm3 = fresh$Granu_mm3_numeric, Linfocitos_por_mm3 = fresh$Lymph_mm3_numeric, Trombocitos_por_mm3 = fresh$Trombo_mm3_numeric, WBC_usado_por_mm3 = fresh$WBC_used, Origen_WBC = fresh$WBC_source, Ratio_WBC_RBC = fresh$Ratio_fresh, Revisar_numero = fresh$Numeric_issue)
guide <- data.frame(Tema = c("Actualizar", "Decisiones", "Fotos", "ROI", "Fresco", "Identidad", "Evaluacion", "Procedencia"), Explicacion = c("Ejecutar 3_prepare_fresh_counts.R y despues 5_build_tracking_workbook.R. El libro es una instantanea calculada en R.", "Editar Review_decisions.csv; regenerar el libro. Los cambios escritos solo en Excel no se importan.", "Si significa archivo localizado. El numero agrupa por ID y nombre; no demuestra campos independientes.", "Principal: Pablo/Mariana aprobados por David. Draft: anotaciones sin adjudicar. David_Draft se excluye.", "Cada fila en Muestras/Fresco es un registro de la fuente, no un individuo distinto. Valores en celulas/mm3.", "Los posibles ceros iniciales se muestran como duda; no se fusionan automaticamente. SPD_86_91 esta confirmado.", "Las fotos aun no estan vinculadas a la evaluacion temporal del recuento en fresco.", "Fuentes: Source/RBC_WCB.csv, FreshCounts_all_individuals.csv, Smears y 02_ManualCounts. Rutas en Fotografias y ROI."))
sheets <- list(Individuos = individuals, Muestras = samples, Fotografias = photos, ROI = roi, Fresco = counts, Decisiones = decisions, Guia = guide)

# 8. Export XLSX using the project-local base-R writer ---------------------------
# R packages for XLSX are absent; this isolated writer uses standard OOXML and zip.
source(file.path(project_dir, "04_Code/Utilities/write_tracking_xlsx.R"))
write_tracking_xlsx(sheets, workbook_file, file.path(project_dir, "04_Code/Utilities/tracking_theme.xml"))

# Save the initial decision template only after successful export.
write.csv2(decisions, file.path(output_dir, "Review_decisions.csv"), row.names = FALSE, na = "")
write.csv2(individuals, file.path(output_dir, "Individuals_tracking.csv"), row.names = FALSE, na = "")
input_manifest <- data.frame(Input = c(fresh_file, alias_file), MD5 = unname(tools::md5sum(c(fresh_file, alias_file))))
write.csv2(input_manifest, file.path(output_dir, "Tracking_input_manifest.csv"), row.names = FALSE)
# Record the inventory used on this run without hashing every large source image.
inventory_info <- file.info(files)
inventory <- data.frame(Archivo = files, Individuo = file_ids, Bytes = inventory_info$size, Modificado_UTC = format(inventory_info$mtime, tz = "UTC", usetz = TRUE))
write.csv2(inventory, file.path(output_dir, "Tracking_inventory.csv"), row.names = FALSE)
cat("Workbook:", workbook_file, "\nIndividuals:", nrow(individuals), " Photos:", nrow(photos), " ROI:", nrow(roi), " Fresh:", nrow(fresh), "\n")

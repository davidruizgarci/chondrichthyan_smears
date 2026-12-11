# 1. Define the local project ----------------------------------------------------
# Keep the existing project_dir when sourced by 01_prepare_fresh_counts.R.
if (!exists("project_dir")) source("0_setup.R")
manual_dir <- file.path(project_dir, "02_ManualCounts/SPD")
result_dir <- file.path(project_dir, "06_Results")
selection <- read.csv(file.path(project_dir, "00_Documentation/Selection_2026-12-11/selected_counts.csv"), fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE)

# 2. Read principal ImageJ point ROI files directly ------------------------------
# Do not recurse: David_Draft and unresolved reviewer alternatives are excluded.
roi_rows <- list()
for (specimen_id in selection$specimen) {
  roi_files <- list.files(file.path(manual_dir, specimen_id), pattern = "\\.roi$", full.names = TRUE, ignore.case = TRUE)
  for (roi_file in roi_files) {
    # ImageJ stores the ROI type at byte 6 and point count at bytes 16-17 (zero based).
    connection <- file(roi_file, "rb")
    header <- readBin(connection, "raw", n = 18)
    close(connection)
    stopifnot(length(header) == 18, rawToChar(header[1:4]) == "Iout", as.integer(header[7]) == 10)
    points <- as.integer(header[17]) * 256L + as.integer(header[18])
    filename <- basename(roi_file)
    cell_type <- if (grepl("RBC", filename, ignore.case = TRUE)) "RBC" else if (grepl("WBC", filename, ignore.case = TRUE)) "WBC" else NA_character_
    stopifnot(!is.na(cell_type))
    field_id <- regmatches(filename, regexpr("^[A-Z]{3}_[0-9]+_[0-9]+_[0-9]+", filename))
    stopifnot(length(field_id) == 1, nzchar(field_id))
    roi_rows[[length(roi_rows) + 1L]] <- data.frame(specimen = specimen_id, field = field_id, cell_type = cell_type, points = points, source = roi_file)
  }
}
roi_counts <- do.call(rbind, roi_rows)

# 3. Check paired fields before summing -----------------------------------------
# One RBC ROI and one WBC ROI must exist for each of the ten fields per specimen.
field_check <- table(roi_counts$specimen, roi_counts$cell_type)
stopifnot(all(field_check == 10), !anyDuplicated(roi_counts[c("specimen", "field", "cell_type")]))
paired_fields <- table(roi_counts$field, roi_counts$cell_type)
stopifnot(all(paired_fields == 1))
totals <- aggregate(points ~ specimen + cell_type, roi_counts, sum)
manual_counts <- reshape(totals, idvar = "specimen", timevar = "cell_type", direction = "wide")
names(manual_counts) <- sub("points.", "", names(manual_counts), fixed = TRUE)
manual_counts$reviewer <- selection$reviewer[match(manual_counts$specimen, selection$specimen)]
manual_counts$ratio_smear <- manual_counts$WBC / manual_counts$RBC

# 4. Save traceable current counts ----------------------------------------------
# These totals are recomputed from principal ROI files on every run.
write.csv2(roi_counts, file.path(result_dir, "Manual_counts_by_ROI.csv"), row.names = FALSE)
write.csv2(manual_counts, file.path(result_dir, "Manual_counts_by_individual.csv"), row.names = FALSE)

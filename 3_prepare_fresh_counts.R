# 1. Define local inputs and outputs --------------------------------------------
# Set this path when running the script interactively in RStudio.
project_dir <- "C:/Users/david/OneDrive/Projects_Groups/IEO/Frotis/Elasmobranch_BloodSmears"
args <- commandArgs(trailingOnly = TRUE)
if (length(args) >= 1) project_dir <- args[1]
fresh_file <- file.path(project_dir, "03_FreshCounts/Source/RBC_WCB.csv")
photo_file <- file.path(project_dir, "00_Documentation/photo_register.csv")
fresh_dir <- file.path(project_dir, "03_FreshCounts")
results_dir <- file.path(project_dir, "06_Results")

# 2. Read the unmodified raw fresh-count source ----------------------------------
# Keep original strings and unique column names, including repeated Squares/Area.
fresh <- read.table(fresh_file, header = TRUE, sep = ";", quote = "\"", dec = ",", colClasses = "character", na.strings = c("", "NA"), check.names = TRUE, fill = TRUE, comment.char = "")
# Normalize the BOM-bearing first header without transcoding mixed source text.
stopifnot(grepl("SpecimenID$", names(fresh)[1]))
names(fresh)[1] <- "SpecimenID"
photos <- read.csv(photo_file, stringsAsFactors = FALSE, fileEncoding = "UTF-8-BOM")
stopifnot(all(c("SpecimenID", "TimePostCapture", "RBC_mm3", "Granu_mm3", "Lymph_mm3", "WBC_mm3") %in% names(fresh)))
stopifnot(!anyDuplicated(photos$SpecimenID))

# 3. Add specimen-level photograph availability ---------------------------------
# Yes means at least one source image exists for this specimen, at any assessment.
# No means no image was located in the audited source; it does not prove none exists.
photo_index <- match(fresh$SpecimenID, photos$SpecimenID)
fresh$Photo_taken <- ifelse(is.na(photo_index), "No_localizada", "Si")
fresh$Photo_fields_located <- photos$Photo_fields_located[photo_index]
fresh$Photo_fields_located[is.na(fresh$Photo_fields_located)] <- 0
fresh$Photo_consolidated <- ifelse(is.na(photo_index), "No", photos$Photo_consolidated[photo_index])
fresh$Photo_assessment_match <- "Not_verified"
fresh$Manual_reference_selected <- fresh$SpecimenID %in% c("SPD_47_10", "SPD_107_91", "SPD_47_24", "SPD_51_78", "SPD_47_61", "SPD_51_54")
fresh$Source_row <- seq_len(nrow(fresh)) + 1L

# 4. Convert cell concentrations without silently repairing malformed numbers ----
# Keep the original fields beside numeric versions and flag conversion failures.
count_fields <- c("RBC_mm3", "Granu_mm3", "Trombo_mm3", "Lymph_mm3", "WBC_mm3")
fresh$Numeric_issue <- FALSE
for (column in count_fields) {
  raw_value <- fresh[[column]]
  numeric_value <- suppressWarnings(as.numeric(sub(",", ".", raw_value, fixed = TRUE)))
  fresh[[paste0(column, "_numeric")]] <- numeric_value
  fresh$Numeric_issue <- fresh$Numeric_issue | (!is.na(raw_value) & is.na(numeric_value))
}

# Prefer measured total WBC, otherwise use granulocytes plus lymphocytes.
# Thrombocytes are excluded; missing components remain missing.
fresh$WBC_used <- ifelse(!is.na(fresh$WBC_mm3_numeric), fresh$WBC_mm3_numeric, fresh$Granu_mm3_numeric + fresh$Lymph_mm3_numeric)
fresh$WBC_source <- ifelse(!is.na(fresh$WBC_mm3_numeric), "WBC_mm3", "Granu_plus_Lymph")
fresh$Ratio_fresh <- ifelse(fresh$RBC_mm3_numeric > 0, fresh$WBC_used / fresh$RBC_mm3_numeric, NA_real_)
fresh$TimePostCapture_numeric <- suppressWarnings(as.numeric(sub(",", ".", fresh$TimePostCapture, fixed = TRUE)))
fresh$Sample_key <- paste(fresh$SpecimenID, fresh$TimePostCapture, sep = "|")
fresh$Duplicate_sample_key <- duplicated(fresh$Sample_key) | duplicated(fresh$Sample_key, fromLast = TRUE)

# 5. Save all individuals and assessments, plus the photographed subset -----------
# One row remains one original fresh-count record; no assessment is dropped.
write.csv2(fresh, file.path(fresh_dir, "FreshCounts_all_individuals.csv"), row.names = FALSE, na = "")
write.csv2(fresh[fresh$Photo_taken == "Si", ], file.path(fresh_dir, "FreshCounts_photographed.csv"), row.names = FALSE, na = "")
write.csv2(fresh[fresh$Numeric_issue | fresh$Duplicate_sample_key, ], file.path(results_dir, "FreshCounts_quality_flags.csv"), row.names = FALSE, na = "")

# 6. Reconstruct the selected manual reference -----------------------------------
# Only principal ROI totals are used; David_Draft is excluded by construction.
source(file.path(project_dir, "04_Code/2_count_manual_roi.R"), local = TRUE)
manual <- manual_counts
manual$ratio_smear <- manual$WBC / manual$RBC
manual$WBC_per_10000_RBC <- manual$ratio_smear * 10000
baseline <- fresh[!is.na(fresh$TimePostCapture_numeric) & fresh$TimePostCapture_numeric == 0, ]
baseline <- baseline[baseline$SpecimenID %in% manual$specimen, ]
stopifnot(!anyDuplicated(baseline$SpecimenID))
comparison <- merge(manual, baseline, by.x = "specimen", by.y = "SpecimenID", all.x = TRUE, sort = FALSE)
comparison$Difference_ratio <- comparison$ratio_smear - comparison$Ratio_fresh
comparison$Photo_assessment_match <- "Not_verified"
write.csv2(comparison, file.path(results_dir, "Comparison_Pablo_Mariana_vs_fresh_time0.csv"), row.names = FALSE, na = "")

# 7. Make a practical review queue ----------------------------------------------
# These workflow groups are not a biological or haematocrit-based ranking.
queue <- unique(fresh[c("SpecimenID", "Species", "Photo_taken", "Photo_consolidated", "Manual_reference_selected")])
queue$Next_action <- ifelse(queue$Manual_reference_selected, "Reference selected: verify assessment and cell criteria", ifelse(queue$Photo_taken == "Si", "Review existing photographs and annotations", "Locate smear and plan photography"))
write.csv2(queue, file.path(results_dir, "Smear_review_queue.csv"), row.names = FALSE, na = "")
cat("Fresh rows:", nrow(fresh), " Individuals:", length(unique(fresh$SpecimenID)), " Photographed rows:", sum(fresh$Photo_taken == "Si"), "\n")



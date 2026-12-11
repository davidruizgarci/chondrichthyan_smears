# 1. Define the exported review, project and output paths -------------------------
# The editor exports cells.csv and fields.csv alongside the editable project.json.
project_dir <- "C:/Users/david/OneDrive/Projects_Groups/IEO/Frotis/Elasmobranch_BloodSmears"
review_dir <- "CHANGE_TO_EXPORTED_REVIEW_FOLDER"
output_dir <- file.path(project_dir, "06_Results/Editor_reviews")
args <- commandArgs(trailingOnly = TRUE)
if (length(args) >= 1) project_dir <- args[1]
if (length(args) >= 2) review_dir <- args[2]
if (length(args) < 3) output_dir <- file.path(project_dir, "06_Results/Editor_reviews", basename(review_dir))
if (length(args) >= 3) output_dir <- args[3]
stopifnot(dir.exists(review_dir))
dir.create(output_dir, recursive = TRUE, showWarnings = FALSE)

# 2. Read stable cell identities and independently recorded field coverage --------
# Each cell row is one annotated cell, not one geometry or detection plus point.
cells <- read.csv(file.path(review_dir, "cells.csv"), fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE, na.strings = c("", "NA"))
fields <- read.csv(file.path(review_dir, "fields.csv"), fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE, na.strings = c("", "NA"))
stopifnot(all(c("specimen", "reviewer", "image_id", "cell_id", "class", "x", "y", "x1", "y1", "x2", "y2", "excluded") %in% names(cells)))
stopifnot(all(c("specimen", "reviewer", "image_id", "width", "height", "rbc_complete", "wbc_complete", "reviewed") %in% names(fields)))
stopifnot(!anyDuplicated(cells[c("specimen", "image_id", "cell_id")]), !anyDuplicated(fields[c("specimen", "image_id")]))
stopifnot(all(cells$class %in% c("RBC", "WBC")), length(unique(fields$specimen)) == 1, length(unique(fields$reviewer)) == 1)
stopifnot(all(cells$specimen %in% fields$specimen), all(cells$reviewer %in% fields$reviewer), all(cells$image_id %in% fields$image_id))
stopifnot(all(is.finite(fields$width) & fields$width > 0), all(is.finite(fields$height) & fields$height > 0))

# Convert browser boolean strings explicitly and reject unknown/missing flags.
for (column in c("rbc_complete", "wbc_complete", "reviewed")) {
  stopifnot(all(tolower(fields[[column]]) %in% c("true", "false")))
  fields[[column]] <- tolower(fields[[column]]) == "true"
}
stopifnot(all(tolower(cells$excluded) %in% c("true", "false")))
cells$excluded <- tolower(cells$excluded) == "true"

# Earlier editor exports did not record boundary review; never assume approval.
if (!("box_reviewed" %in% names(cells))) cells$box_reviewed <- FALSE
stopifnot(all(tolower(cells$box_reviewed) %in% c("true", "false")))
cells$box_reviewed <- tolower(cells$box_reviewed) == "true"

# 3. Validate image bounds and each geometry without filling missing values --------
# A box-only annotation is valid; a point is optional and is never a second cell.
numeric_columns <- c("x", "y", "x1", "y1", "x2", "y2")
for (column in numeric_columns) {
  original <- cells[[column]]
  cells[[column]] <- suppressWarnings(as.numeric(original))
  stopifnot(!any(!is.na(original) & is.na(cells[[column]])))
}
field_index <- match(cells$image_id, fields$image_id)
cells$has_point <- !is.na(cells$x) & !is.na(cells$y)
cells$has_box <- !is.na(cells$x1) & !is.na(cells$y1) & !is.na(cells$x2) & !is.na(cells$y2)
stopifnot(all(cells$has_point | cells$has_box))
stopifnot(all(is.na(cells$x) == is.na(cells$y)))
stopifnot(all(rowSums(!is.na(cells[c("x1", "y1", "x2", "y2")])) %in% c(0, 4)))
stopifnot(all(!cells$has_point | (is.finite(cells$x) & is.finite(cells$y) & cells$x >= 0 & cells$y >= 0 & cells$x < fields$width[field_index] & cells$y < fields$height[field_index])))
stopifnot(all(!cells$has_box | (is.finite(cells$x1) & is.finite(cells$y1) & is.finite(cells$x2) & is.finite(cells$y2) & cells$x1 >= 0 & cells$y1 >= 0 & cells$x2 > cells$x1 & cells$y2 > cells$y1 & cells$x2 <= fields$width[field_index] & cells$y2 <= fields$height[field_index])))

# 4. Count boxes, manual points and unique cells separately -----------------------
# Keep every declared field, including complete zero-cell fields in fields.csv.
field_counts <- fields[c("specimen", "reviewer", "image_id", "rbc_complete", "wbc_complete", "reviewed")]
for (i in seq_len(nrow(fields))) {
  active <- cells[cells$image_id == fields$image_id[i] & !cells$excluded, ]
  field_counts$RBC_cells[i] <- sum(active$class == "RBC")
  field_counts$WBC_cells[i] <- sum(active$class == "WBC")
  field_counts$RBC_boxes[i] <- sum(active$class == "RBC" & active$has_box)
  field_counts$WBC_boxes[i] <- sum(active$class == "WBC" & active$has_box)
  field_counts$RBC_points[i] <- sum(active$class == "RBC" & active$has_point)
  field_counts$WBC_points[i] <- sum(active$class == "WBC" & active$has_point)
  field_counts$missing_boxes[i] <- sum(!active$has_box)
  field_counts$missing_points[i] <- sum(!active$has_point)
  field_counts$box_boundaries_reviewed[i] <- all(active$has_box & active$box_reviewed)
}

# A class declared incomplete prevents a valid ratio even when zero rows exist.
field_counts$coverage_complete <- field_counts$rbc_complete & field_counts$wbc_complete
field_counts$ratio_boxes <- ifelse(field_counts$coverage_complete & field_counts$missing_boxes == 0 & field_counts$RBC_boxes > 0, field_counts$WBC_boxes / field_counts$RBC_boxes, NA_real_)
field_counts$ratio_points <- ifelse(field_counts$coverage_complete & field_counts$missing_points == 0 & field_counts$RBC_points > 0, field_counts$WBC_points / field_counts$RBC_points, NA_real_)
field_counts$ratio_cells <- ifelse(field_counts$coverage_complete & field_counts$RBC_cells > 0, field_counts$WBC_cells / field_counts$RBC_cells, NA_real_)
print(field_counts)
write.csv2(field_counts, file.path(output_dir, "Editor_counts_by_field.csv"), row.names = FALSE, na = "")

# 5. Use boxes directly in the existing specimen-level comparison format -----------
# Ratios use pooled counts across fields, never the mean of individual field ratios.
individual <- data.frame(specimen = unique(fields$specimen), reviewer = unique(fields$reviewer), method = "boxes", RBC = sum(field_counts$RBC_boxes), WBC = sum(field_counts$WBC_boxes), n_fields = nrow(fields), coverage_complete = all(field_counts$coverage_complete) & sum(field_counts$missing_boxes) == 0, review_complete = all(fields$reviewed) & all(field_counts$box_boundaries_reviewed))
individual$ratio_smear <- ifelse(individual$coverage_complete & individual$RBC > 0, individual$WBC / individual$RBC, NA_real_)
individual$ratio_smear_reviewed <- ifelse(individual$review_complete, individual$ratio_smear, NA_real_)
individual$WBC_per_10000_RBC <- individual$ratio_smear * 10000
individual$edited_by <- if ("edited_by" %in% names(fields) && length(unique(na.omit(fields$edited_by))) == 1) unique(na.omit(fields$edited_by)) else NA_character_

# Read the same prepared fresh source used by the point-based workflow.
fresh <- read.csv2(file.path(project_dir, "03_FreshCounts/FreshCounts_all_individuals.csv"), stringsAsFactors = FALSE)
baseline <- fresh[fresh$SpecimenID == individual$specimen & !is.na(fresh$TimePostCapture_numeric) & fresh$TimePostCapture_numeric == 0, ]
stopifnot(nrow(baseline) <= 1)
individual$ratio_fresh <- if (nrow(baseline) == 1) baseline$Ratio_fresh else NA_real_
individual$Difference_ratio <- individual$ratio_smear - individual$ratio_fresh
individual$assessment_match <- "Not_verified"
individual$review_folder <- normalizePath(review_dir, winslash = "/")
print(individual)
write.csv2(individual, file.path(output_dir, "Editor_boxes_vs_fresh.csv"), row.names = FALSE, na = "")

# Compare representations side by side; these rows are not independent specimens.
methods <- data.frame(specimen = individual$specimen, reviewer = individual$reviewer, method = c("cells", "points", "boxes"), RBC = c(sum(field_counts$RBC_cells), sum(field_counts$RBC_points), sum(field_counts$RBC_boxes)), WBC = c(sum(field_counts$WBC_cells), sum(field_counts$WBC_points), sum(field_counts$WBC_boxes)), coverage_complete = c(all(field_counts$coverage_complete), all(field_counts$coverage_complete) & sum(field_counts$missing_points) == 0, all(field_counts$coverage_complete) & sum(field_counts$missing_boxes) == 0))
methods$ratio_smear <- ifelse(methods$coverage_complete & methods$RBC > 0, methods$WBC / methods$RBC, NA_real_)
methods$ratio_fresh <- individual$ratio_fresh
methods$Difference_ratio <- methods$ratio_smear - methods$ratio_fresh
write.csv2(methods, file.path(output_dir, "Editor_counts_by_method.csv"), row.names = FALSE, na = "")

# Interpretation: a box counts as one cell; centres exported to Fiji are derivatives.
# Review status and temporal pairing remain explicit. An unreviewed geometric
# proposal can be counted descriptively but is not a validated manual reference.
manifest <- data.frame(source = c(file.path(review_dir, "cells.csv"), file.path(review_dir, "fields.csv")), MD5 = unname(tools::md5sum(c(file.path(review_dir, "cells.csv"), file.path(review_dir, "fields.csv")))))
write.csv2(manifest, file.path(output_dir, "Editor_review_input_manifest.csv"), row.names = FALSE)

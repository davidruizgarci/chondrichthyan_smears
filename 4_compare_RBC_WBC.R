# R code to count RBC and WBC points from ImageJ/Fiji ROI .zip files (editable ROIs)
# Assumes you save:  field01.tif, field01_RBC.zip, field01_WBC.zip  (same base name)

library(RImageJROI)
library(dplyr)
library(stringr)
library(tidyr)
library(tidyverse)
library(purrr)
library(tibble)
library(ggplot2)
library(ggrepel)

# 1. Make a list of all ROIs----------------------------------------------------
# Base directory
source("0_setup.R")
dir_path <- file.path(project_dir, "02_ManualCounts")

# Variables
species <- "SPD"
#reviewer <- c("Mariana", "Pablo")
specimen <- c("SPD_47_10", "SPD_107_91", "SPD_47_24", "SPD_51_78", "SPD_51_54", "SPD_47_61") #"SPD_86_91", 
#full_path <- c("Revisado", "David", "probando")

# 1. Create all combinations
all_paths <- expand.grid(
  #reviewer = reviewer,
  species = species,
  specimen = specimen,
  #folder = full_path,
  stringsAsFactors = FALSE
)

# 2. Build full paths
all_paths$path <- file.path(dir_path,
                            #all_paths$reviewer,
                            species = species,
                            all_paths$specimen)#,
                            #all_paths$folder)

# 3. Keep only existing directories
existing_paths <- all_paths$path[dir.exists(all_paths$path)]

# 4. List ROI files from each valid directory
roi_files_list <- lapply(existing_paths, function(p) {
  list.files(p, pattern = "\\.roi$", full.names = TRUE, ignore.case = TRUE)
})

# 5. Flatten into a single vector (optional)
roi_files <- unlist(roi_files_list)

# Inspect
roi_files

# Make a df to track data:
roi_files_df <- do.call(rbind, lapply(seq_along(existing_paths), function(i) {
  files <- list.files(existing_paths[i],
                      pattern = "\\.roi$",
                      full.names = TRUE,
                      ignore.case = TRUE)
  
  if (length(files) == 0) return(NULL)
  
  data.frame(
    #reviewer = all_paths$reviewer[dir.exists(all_paths$path)][i],
    species = all_paths$species[dir.exists(all_paths$path)][i],
    specimen = all_paths$specimen[dir.exists(all_paths$path)][i],
    stringsAsFactors = FALSE
  )
}))

# 2. Count points inside a .roi-------------------------------------------------
# 2.1. Function to count points-------------------------------------------------
total_files <- length(roi_files)
counter <- 0

count_points_in_roi_verbose <- function(roi_path) {
  counter <<- counter + 1
  cat(sprintf("[%d/%d] Processing: %s\n", counter, total_files, basename(roi_path)))
  
  tryCatch({
    roi <- RImageJROI::read.ijroi(roi_path)
    
    n <- if (!is.null(roi$n) && !is.na(roi$n)) {
      as.integer(roi$n)
    } else if (!is.null(roi$coords)) {
      as.integer(nrow(roi$coords))
    } else {
      NA_integer_
    }
    
    cat(sprintf("       -> Points counted: %s\n", ifelse(is.na(n), "NA", n)))
    return(n)
    
  }, error = function(e) {
    warning(sprintf("No pude leer: %s | %s", roi_path, e$message), call. = FALSE)
    cat("       -> ERROR reading ROI\n")
    return(NA_integer_)
  })
}

# 2.2. Count points across all ROIs---------------------------------------------
# Count all ROI files
cat("\nReading ROI files and extracting metadata...\n")

counts_long <- tibble(roi_file = roi_files) %>%
  mutate(
    file_base = tools::file_path_sans_ext(basename(roi_file)),
    
    type = case_when(
      str_detect(str_to_upper(file_base), "RBC") ~ "RBC",
      str_detect(str_to_upper(file_base), "WBC") ~ "WBC",
      TRUE ~ NA_character_
    ),
    
    image_id = file_base %>%
      str_replace(regex("(_|-)?RBC\\d*$", ignore_case = TRUE), "") %>%
      str_replace(regex("(_|-)?WBC\\d*$", ignore_case = TRUE), ""),
    
    # folder structure:
    # .../Reviewer/Specimen/Pending_Revisar_X/file.roi
    specimen = basename(dirname(roi_file)),
    
    n_points = purrr::map_int(roi_file, count_points_in_roi_verbose)
  ) %>%
  filter(!is.na(type))

cat("\n--- SUMMARY AFTER READING ROI FILES ---\n")
cat("Total classified ROI files:", nrow(counts_long), "\n")
cat("RBC files:", sum(counts_long$type == "RBC"), "\n")
cat("WBC files:", sum(counts_long$type == "WBC"), "\n")
cat("Files with NA counts:", sum(is.na(counts_long$n_points)), "\n\n")

# Show problematic files if any
problem_files <- counts_long %>%
  filter(is.na(n_points))

if (nrow(problem_files) > 0) {
  cat("⚠ Files with NA counts:\n")
  print(problem_files %>% select(roi_file, specimen, type))
  cat("\n")
}


# 2.2.1. summary per image------------------------------------------------------
counts_df <- counts_long %>%
  dplyr::select(specimen, image_id, type, n_points) %>%
  pivot_wider(
    names_from = type,
    values_from = n_points,
    values_fill = 0
  ) %>%
  mutate(
    TOTAL = RBC + WBC
  ) %>%
  arrange(specimen, image_id)

cat("--- COUNTS BY IMAGE_ID ---\n")
print(counts_df, n = Inf)


# 2.2.2. summary per specimen---------------------------------------------------
# 2.2.2.1. number of fields-----------------------------------------------------
cat("\n--- CHECK NUMBER OF ROI FILES PER SPECIMEN ---\n")

file_count_check <- counts_long %>%
  count(specimen, type) %>%
  pivot_wider(
    names_from = type,
    values_from = n,
    values_fill = 0
  ) %>%
  rename(
    n_RBC_files = RBC,
    n_WBC_files = WBC
  )

print(file_count_check, n = Inf)

unexpected_counts <- file_count_check %>%
  filter(n_RBC_files != 10 | n_WBC_files != 10)

if (nrow(unexpected_counts) > 0) {
  cat("\n⚠ Warning: some specimens do not have exactly 10 RBC and 10 WBC ROI files.\n")
  print(unexpected_counts, n = Inf)
} else {
  cat("\nAll specimens have exactly 10 RBC and 10 WBC ROI files.\n")
}

# 2.2.2.2. number of cells------------------------------------------------------
cat("\nSumming all RBC and WBC counts per specimen...\n")

specimen_counts <- counts_long %>%
  group_by(specimen, type) %>%
  summarise(total_points = sum(n_points, na.rm = TRUE), .groups = "drop") %>%
  pivot_wider(
    names_from = type,
    values_from = total_points,
    values_fill = 0
  ) %>%
  rename(
    `10field_RBC` = RBC,
    `10field_WBC` = WBC
  ) %>%
  arrange(specimen)

cat("\n--- TOTAL COUNTS PER SPECIMEN ---\n")
print(specimen_counts, n = Inf)


# 2.2.3. Join totals back to roi_files_df---------------------------------------
cat("\nJoining specimen totals back to roi_files_df...\n")

roi_files_df <- roi_files_df %>%
  dplyr::left_join(specimen_counts, by = "specimen")

cat("\n--- roi_files_df WITH TOTALS ---\n")
print(roi_files_df)


# 3. Calculate ratios-----------------------------------------------------------
# 3.1. Calculate WBC/RBC smear ratio--------------------------------------------
roi_files_df <- roi_files_df %>%
  mutate(
    ratio_smear = `10field_WBC` / `10field_RBC`)


# 3.2. Bring data from fresh counts---------------------------------------------
sp <- "ALL" 
file <- file.path(project_dir, "03_FreshCounts/FreshCounts_all_individuals.csv")
data <- read.csv2(file)
# Recreate the baseline indicator explicitly; original raw records have no AssessmentNumber.
data$AssessmentNumber <- ifelse(data$TimePostCapture_numeric == 0, 1, NA)
stopifnot(!anyDuplicated(data$SpecimenID[!is.na(data$AssessmentNumber)]))
print(names(data))

specimens_used <- specimen

bios_subset <- data %>%
  filter(
    SpecimenID %in% specimens_used
    ,
    AssessmentNumber == 1 ## ATENTIOOOOON: IN CASE WE USE ANY NON FIRST ASSESSMENT CHECK THIS!!!!
  ) %>%
  dplyr::select(
    SpecimenID,
    AssessmentNumber,
    RBC_mm3,
    Granu_mm3,
    Trombo_mm3,
    Lymph_mm3,
    commets,
    WBC_mm3
  )
cat("\n--- BIOS subset ---\n")
print(bios_subset)


# 3.3. Create calc_WBC_mm3 and choose the usable WBC value----------------------
# make them numerical:
bios_subset <- bios_subset %>%
  mutate(
    across(
      c(RBC_mm3, Granu_mm3, Trombo_mm3, Lymph_mm3, WBC_mm3),
      ~ as.numeric(gsub(",", ".", .))))
head(bios_subset)

bios_subset <- bios_subset %>%
  dplyr::mutate(
    calc_WBC_mm3 = Granu_mm3 + Lymph_mm3,
    # Use WBC_mm3 if available, otherwise use calc_WBC_mm3
    final_WBC_mm3 = ifelse(!is.na(WBC_mm3), WBC_mm3, calc_WBC_mm3),
    # Calculate ratio WBC/RBC
    ratio_mm3 = final_WBC_mm3 / RBC_mm3
  )

cat("\n--- BIOS subset with calculated fields ---\n")
print(bios_subset)

# Check: how many non-NA values in each source?
bios_subset %>%
  transmute(
    SpecimenID,
    has_WBC_mm3 = !is.na(WBC_mm3),
    has_calc_WBC_mm3 = !is.na(calc_WBC_mm3)
  ) %>%
  print()


# 3.4. Join BIOS values back to roi_files_df------------------------------------
roi_files_df <- roi_files_df %>%
  left_join(
    bios_subset %>%
      rename(specimen = SpecimenID) %>%
      dplyr::select(
        specimen,
        RBC_mm3,
        Granu_mm3,
        Lymph_mm3,
        Trombo_mm3,
        final_WBC_mm3,
        ratio_mm3),
    by = "specimen")

cat("\n--- Final roi_files_df ---\n")
print(roi_files_df)


# 4. Compare means--------------------------------------------------------------
# Mean values
mean_smear <- mean(roi_files_df$ratio_smear, na.rm = TRUE)
mean_mm3   <- mean(roi_files_df$ratio_mm3, na.rm = TRUE)

cat("Mean ratio_smear:", mean_smear, "\n")
cat("Mean ratio_mm3:", mean_mm3, "\n")

# Difference per specimen
roi_files_df <- roi_files_df %>%
  mutate(diff = ratio_smear - ratio_mm3)

cat("\nMean difference (smear - mm3):", mean(roi_files_df$diff), "\n")

# specimen-specific differences:
roi_files_df <- roi_files_df %>%
  mutate(
    abs_error = abs(ratio_smear - ratio_mm3),
    rel_error = abs_error / ratio_mm3)

print(roi_files_df %>%
        dplyr::select(specimen, abs_error, rel_error))

# How many cells mean this change?
roi_files_df <- roi_files_df %>%
  mutate(
    delta_WBC_mm3 = diff * RBC_mm3)

roi_files_df <- roi_files_df %>%
  mutate(
    percent_error = rel_error * 100)

print(roi_files_df)

# 4.1. save dataset-------------------------------------------------------------
roi_filtered <- roi_files_df %>%
  dplyr::select(
    #reviewer,
    specimen,
    `10field_RBC`,
    `10field_WBC`,
    ratio_smear,
    ratio_mm3,
    diff,
    rel_error,
    delta_WBC_mm3,
    RBC_mm3,
    Granu_mm3,
    Lymph_mm3,
    Trombo_mm3)

print(roi_filtered)

dir_path2 <- file.path(project_dir, "06_Results/Original_analysis_local")
dir.create(dir_path2, recursive = TRUE, showWarnings = FALSE)

file <- paste0(dir_path2, "/roi_comparison2.csv")
write.csv(roi_filtered, file, row.names = FALSE)

file_xlsx <- paste0(dir_path2, "/roi_comparison2.xlsx")
writexl::write_xlsx(roi_filtered, file_xlsx)

# 4.1. tests to check differences----------------------------------------------
# t-tests
t.test(
  roi_files_df$ratio_smear,
  roi_files_df$ratio_mm3,
  paired = TRUE)

# correlation
cor_test <- cor.test(
  roi_files_df$ratio_smear,
  roi_files_df$ratio_mm3,
  method = "pearson")
print(cor_test)

# 4.2. check means with a box plot----------------------------------------------
# figure:
plot_df <- roi_files_df %>%
  dplyr::select(specimen, ratio_smear, ratio_mm3) %>%
  pivot_longer(
    cols = c(ratio_smear, ratio_mm3),
    names_to = "method",
    values_to = "ratio"
  )

ggplot(plot_df, aes(x = method, y = ratio)) +
  geom_boxplot(alpha = 0.4, width = 0.5, outlier.shape = NA) +
  geom_jitter(width = 0.05, size = 3) +
  theme_minimal() +
  labs(
    title = "Comparison of WBC/RBC ratios",
    x = "",
    y = "Ratio"
  )

# 4.3. Check which samples are different----------------------------------------
# Bland–Altman plot (agreement analysis)
ba_df <- roi_files_df %>%
  mutate(
    mean_ratio = (ratio_smear + ratio_mm3) / 2,
    diff_ratio = ratio_smear - ratio_mm3
  )

# Bias and limits of agreement
bias <- mean(ba_df$diff_ratio)
sd_diff <- sd(ba_df$diff_ratio)

loa_upper <- bias + 1.96 * sd_diff
loa_lower <- bias - 1.96 * sd_diff

cat("Bias:", bias, "\n")
cat("Upper LoA:", loa_upper, "\n")
cat("Lower LoA:", loa_lower, "\n")

# Symmetric colour range around 0
max_abs_diff <- max(abs(ba_df$diff_ratio), na.rm = TRUE)

p_ba <- ggplot(ba_df, aes(x = mean_ratio, y = diff_ratio, colour = diff_ratio)) +
  geom_hline(yintercept = 0, linetype = "dotted", linewidth = 0.7, colour = "grey40") +
  geom_hline(yintercept = bias, linewidth = 0.9, colour = "black") +
  geom_hline(yintercept = loa_upper, linetype = "dashed", linewidth = 0.8, colour = "black") +
  geom_hline(yintercept = loa_lower, linetype = "dashed", linewidth = 0.8, colour = "black") +
  
  geom_point(size = 3.4, alpha = 0.9) +
  
  geom_text_repel(
    aes(label = specimen),
    size = 3.1,
    max.overlaps = 20,
    box.padding = 0.3,
    point.padding = 0.2,
    show.legend = FALSE
  ) +
  
  scale_colour_gradient2(
    low = "#2166AC",
    mid = "grey90",
    high = "#B2182B",
    midpoint = 0,
    limits = c(-max_abs_diff, max_abs_diff),
    name = "Difference\n(smear - mm3)"
  ) +
  
  annotate(
    "text",
    x = max(ba_df$mean_ratio, na.rm = TRUE),
    y = bias,
    label = paste0("Bias = ", round(bias, 3)),
    hjust = 1.02, vjust = -0.6,
    size = 3.5, fontface = "bold"
  ) +
  annotate(
    "text",
    x = max(ba_df$mean_ratio, na.rm = TRUE),
    y = loa_upper,
    label = paste0("+1.96 SD = ", round(loa_upper, 3)),
    hjust = 1.02, vjust = -0.6,
    size = 3.2
  ) +
  annotate(
    "text",
    x = max(ba_df$mean_ratio, na.rm = TRUE),
    y = loa_lower,
    label = paste0("-1.96 SD = ", round(loa_lower, 3)),
    hjust = 1.02, vjust = 1.4,
    size = 3.2
  ) +
  
  labs(
    title = "Bland–Altman plot",
    x = "Mean of smear and mm3 ratios",
    y = "Difference (smear - mm3)"
  ) +
  theme_classic(base_size = 13) +
  theme(
    plot.title = element_text(face = "bold"),
    axis.title = element_text(face = "bold"),
    axis.text = element_text(colour = "black"),
    legend.position = "right"
  )

p_ba

# what is the direction of the difference?
ggplot(roi_files_df, aes(x = specimen, y = delta_WBC_mm3)) +
  geom_col() +
  theme_minimal() +
  labs(
    title = "Difference in WBC (cells/mm³)",
    y = "Δ WBC (smear - mm3)",
    x = ""
  )

# 4.4. Scaling factor from one method to the other------------------------------
scaling_factor <- mean(roi_files_df$ratio_mm3 / roi_files_df$ratio_smear)
cat("Scaling factor:", scaling_factor, "\n")
# Interpretation: the descriptive scaling factor is not a validated calibration.
# The original predict(model) block was removed because model was never defined.
# No fitted calibration or independent validation is claimed.

# -----------------------------------------------------------------------------

# Title: 1_checkHematocrit (ok)

# Check hematocrit means to select smears with similar hematocrit level
#--------------------------------------------------------------------------------
library(dplyr)
library(stringr)
library(fs) # for directory creation

# 1. Filter those which have smear done:
source("0_setup.R")

# Read the preserved local blood dataset; tolerate its BOM-bearing first header.
Blood <- read.csv(file.path(input_data, "Blood_merged.csv"), sep = ";")
head(Blood)

Blood$Smear <- as.factor(Blood$Smear)
levels(Blood$Smear)

Blood <- Blood %>% 
  filter(str_to_lower(Smear) == "yes")

Blood$Species <- trimws(Blood$Species) # Remove leading/trailing whitespace
species_name <- unique(Blood$Species)
species_name <- sort(species_name)
species_list <- species_name[species_name != "????"]
species_list

# Loop over each species
for (species_name in species_list) {
  
  # Filter the data for the current species
  Blood_species <- Blood %>% 
    filter(Species == species_name)
  
  # Get the species name for folder creation
  Sp <- unique(Blood_species$Species)
  
  # Ensure TimePostCapture is numeric
  Blood_species <- Blood_species %>%
    mutate(TimePostCapture = as.numeric(gsub(",", ".", TimePostCapture)))
  
  # Filter for TimePostCapture == 0
  Blood_species <- Blood_species %>% 
    filter(TimePostCapture == 0)
  
  # Calculate the mean and standard deviation for Haematocrit column
  Blood_species$Haematocrit. <- as.numeric(gsub(",", ".", Blood_species$Haematocrit., fixed = TRUE))
  mean_species <- Blood_species %>% 
    summarise(
      Mean_Haematocrit = mean(Haematocrit., na.rm = TRUE),
      SD_Haematocrit = sd(Haematocrit., na.rm = TRUE)
    )
  
  # Select the mean Haematocrit value
  mean_haematocrit <- mean_species$Mean_Haematocrit
  
  # Select the 20 rows closest to the mean
  Blood_species <- Blood_species %>%
    # Ensure Haematocrit is numeric
    mutate(Haematocrit. = as.numeric(gsub(",", ".", Haematocrit., fixed = TRUE))) %>%
    # Calculate the absolute difference from the mean
    mutate(Diff_from_Mean = abs(Haematocrit. - mean_haematocrit)) %>%
    # Arrange by the difference in ascending order
    arrange(Diff_from_Mean) %>%
    # Select the top 20 rows
    slice_head(n = 20)
  
  # Create output directories if they don't exist
  dir.create(file.path(output_data, "selected_smears", Sp), recursive = TRUE, showWarnings = FALSE)
  
  # Write the filtered data and summary to CSV files
  write.csv2(Blood_species, file = file.path(output_data, "selected_smears", Sp, "ValidSmears.csv"), sep = ";", row.names = FALSE, quote = TRUE)
  write.csv2(mean_species, file = file.path(output_data, "selected_smears", Sp, "meanHematocrit.csv"), sep = ";", row.names = FALSE, quote = TRUE)
}

























# Interpretation: proximity to the species mean selects candidates, not approved smears.
# The redundant CYP-only overwrite from the original was removed.

https://saheenferoz.github.io/travel-portfolio/

## Gallery (GitHub)

Use **`main`**.

### Add

1. Put the image in **`photos/`** with a name like **`2026-04-12_Yosemite_National_Park.JPG`**: `YYYY-MM-DD`, then the location with **underscores** instead of spaces. If you already have that date and location, use **`_2`**, **`_3`**, … before the extension (e.g. `…_Park_2.JPG`).
2. **Commit and push** (GitHub’s “Add file” flow is fine).  
   **GitHub Actions** then updates **`photos.json`**, creates **`photos/thumbs/<same filename>`** and **`photos/pins/<same filename>`** (the round photo on the map), adds the photo's shape and colours to **`photo-info.json`**, re-sorts the list, and pushes a second commit with **`[skip ci]`**. Captions are empty until you edit them in **`photos.json`**.

### Remove

1. Delete the file from **`photos/`**.
2. **Commit and push.**  
   Actions removes the matching **`photos.json`** and **`photo-info.json`** entries and deletes its copies in **`photos/thumbs/`** and **`photos/pins/`**.

If the filename does not follow the pattern above, Actions skips that file (check the workflow log).

## Logs page

Countries, regions, places and entries come from **`logs/*.yaml`**, and photos appear under the place they were taken. The photo behind a country's name is its newest wide photo, unless **`COVERS`** at the top of **`logs.js`** names one.

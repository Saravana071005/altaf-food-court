# ALTHAF FOOD COURT — Windows Desktop Installation Guide (Windows 10 / 11)

## Requirements
- Windows 10 or Windows 11 (64-bit)
- Internet access to your shared **MongoDB Atlas** cluster (no local MySQL installation required)

## Installing the Desktop Control Center
1. Run `ALTHAF-FOOD-COURT-Setup-2.0.0.exe` (installer) or launch `ALTHAF-FOOD-COURT-Portable-2.0.0.exe` (no installation needed).
2. On first launch, a template `.env` is automatically created at:
   `%APPDATA%\ALTHAF FOOD COURT\.env`
3. Open `%APPDATA%\ALTHAF FOOD COURT\.env` and configure:
   - `MONGODB_URI` (your MongoDB Atlas connection string)
   - `MONGODB_DATABASE=altaf_food_court`
   - `JWT_SECRET` (random 32+ character secret)
   - `ADMIN_USERNAME` / `ADMIN_PASSWORD` and `CHEF_USERNAME` / `CHEF_PASSWORD` (optional if using the in-app Setup screen)
   - Optional `CLOUDINARY_*` keys for cloud dish photos (falls back automatically to `%APPDATA%\ALTHAF FOOD COURT\uploads`)
4. Restart **ALTHAF FOOD COURT** — the login screen badge will confirm **Connected to MongoDB Atlas Backend**.

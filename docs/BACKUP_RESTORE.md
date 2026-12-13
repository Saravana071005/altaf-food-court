# Backup & Restore Guide (MongoDB Atlas JSON Snapshots)

## 1. Backup from the Admin Desktop / Web Control Center
1. Sign in as **Admin** and open **Settings**.
2. Click **Create Backup Snapshot**.
3. A complete loss-free EJSON snapshot of all 10 collections (`users`, `categories`, `products`, `tables`, `settings`, `customers`, `coupons`, `orders`, `availability_history`, `audit_logs`) is saved to:
   - **Desktop EXE**: `%APPDATA%\ALTHAF FOOD COURT\backups\altaf_mongodb_backup_<timestamp>.json`
   - **Server/Dev**: `<project>/backups/altaf_mongodb_backup_<timestamp>.json`

## 2. Backup via Command Line
```powershell
npm run backup:mongo
```

## 3. Restore via Admin UI or Command Line
- **Admin UI**: In **Settings → MongoDB Atlas Backup & Restore Snapshots**, click **Restore** beside the desired snapshot and confirm.
- **Command Line**:
```powershell
npm --workspace=backend run restore:mongo -- --file="C:\path\to\altaf_mongodb_backup_2026-12-11T12-00-00.json"
```
Both methods validate the snapshot EJSON before modifying any collection and wrap multi-collection replacement in a MongoDB transaction when backed by a replica set / Atlas cluster.

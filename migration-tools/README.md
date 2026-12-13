# MySQL to MongoDB Atlas Migration Tools (Archival Folder)

This standalone folder is isolated outside `backend/`, `public-availability-api/`, and `apps/desktop/` so the production application and Windows `.exe` have **zero runtime dependency on MySQL**.

## Safe Migration Workflow

1. **Back up your MySQL database first**:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\mysql-archive\backup-mysql.ps1
   ```
2. **Configure `migration-tools/.env`** from `.env.example` with your source `MYSQL_*` and target `MONGODB_URI` / `MONGODB_DATABASE`.
3. **Install migration-only dependencies**:
   ```powershell
   cd migration-tools
   npm install
   ```
4. **Run the idempotent migration & reconciliation**:
   ```powershell
   npm run migrate
   ```
   A detailed count + financial reconciliation report will be printed and saved to `migration-tools/migration-report-*.json`.
5. **Cleanup (only after verifying MongoDB Atlas data)**:
   Once verified, you may delete the `migration-tools/` folder if no longer needed while keeping your SQL backup in a secure archive.

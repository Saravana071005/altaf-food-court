# MongoDB Atlas Setup Guide

## 1. Create / Configure Your Shared Atlas Cluster
1. Sign in to [MongoDB Atlas](https://cloud.mongodb.com/).
2. Create an M0/M2+ Replica Set cluster and a database named `altaf_food_court`.
3. Under **Database Access**:
   - Create a read/write application user for the **Backend API** (`backend/.env`).
   - Optionally create a **read-only (`read` on `altaf_food_court`)** database user for `public-availability-api/.env` (principle of least privilege).
4. Under **Network Access**:
   - Allowlist your restaurant PC / cloud host IPs (or server egress IPs).

## 2. Backend Environment Variables (`backend/.env` and Desktop `%APPDATA%\ALTHAF FOOD COURT\.env`)
```env
PORT=5000
HOST=127.0.0.1
MONGODB_URI=mongodb+srv://<app_user>:<password>@<cluster>.mongodb.net/altaf_food_court?retryWrites=true&w=majority
MONGODB_DATABASE=altaf_food_court
MONGODB_MAX_POOL_SIZE=20
JWT_SECRET=replace_with_at_least_32_random_characters
ADMIN_USERNAME=altaf_admin
ADMIN_PASSWORD=your_strong_admin_password
CHEF_USERNAME=altaf_chef
CHEF_PASSWORD=your_strong_chef_password
```

## 3. Public Availability API (`public-availability-api/.env`)
```env
PORT=5050
NODE_ENV=production
MONGODB_URI=mongodb+srv://<readonly_user>:<password>@<cluster>.mongodb.net/altaf_food_court?retryWrites=true&w=majority
MONGODB_DATABASE=altaf_food_court
CLIENT_AVAILABILITY_URL=https://your-public-site.example
```

## 4. Security Notes
- Never commit `.env` files to GitHub.
- Never place `MONGODB_URI` in `VITE_*` frontend variables or Electron renderer code.

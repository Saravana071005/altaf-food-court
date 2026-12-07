import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = () => {
  const configured = [
    process.env.CLIENT_ADMIN_URL,
    process.env.CLIENT_ORDERING_URL,
    process.env.CLIENT_AVAILABILITY_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '',
  ]
    .filter(Boolean)
    .flatMap((entry) => entry.split(',').map((s) => s.trim().replace(/\/+$/, '')))
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    configured.push(
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:5175',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5174',
      'http://127.0.0.1:5175'
    );
  }

  return Array.from(new Set(configured));
};

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  jwtSecret: (process.env.JWT_SECRET || 'dev-only-change-jwt-secret-in-production').trim(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // Official Admin & Chef env credentials (preserving legacy *_DEFAULT_* aliases if set)
  adminUsername: (process.env.ADMIN_USERNAME || process.env.ADMIN_DEFAULT_ID || '').trim(),
  adminPassword: (process.env.ADMIN_PASSWORD || process.env.ADMIN_DEFAULT_PASSWORD || '').trim(),
  chefUsername: (process.env.CHEF_USERNAME || process.env.CHEF_DEFAULT_ID || '').trim(),
  chefPassword: (process.env.CHEF_PASSWORD || process.env.CHEF_DEFAULT_PASSWORD || '').trim(),
  cloudinary: {
    cloudName: (process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
    apiKey: (process.env.CLOUDINARY_API_KEY || '').trim(),
    apiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim(),
  },
  allowedOrigins: parseOrigins(),
};

export function isMongoConfigured() {
  return Boolean(env.mongodbUri) && !env.mongodbUri.includes('<username>');
}

export function isCloudinaryConfigured() {
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  return (
    Boolean(cloudName && apiKey && apiSecret) &&
    cloudName !== 'your_cloud_name' &&
    apiKey !== 'your_api_key' &&
    apiSecret !== 'your_api_secret'
  );
}

import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import morgan from 'morgan';

dotenv.config();

function extractDatabaseFromMongoUri(rawUri) {
  const uri = String(rawUri || '').trim();
  if (!uri) return '';
  try {
    const parsed = new URL(uri);
    return (parsed.pathname.replace(/^\/+/, '').split('/')[0] || '').trim();
  } catch {
    return '';
  }
}

const PORT = Number(process.env.PORT || 5050);
const MONGODB_URI = (process.env.MONGODB_URI || '').trim();
const MONGODB_DATABASE = (
  process.env.MONGODB_DATABASE ||
  extractDatabaseFromMongoUri(MONGODB_URI) ||
  ''
).trim();
const ALLOWED_ORIGINS = [
  process.env.CLIENT_AVAILABILITY_URL,
  'http://localhost:5175',
  'http://127.0.0.1:5175',
]
  .filter(Boolean)
  .flatMap((v) => v.split(',').map((s) => s.trim().replace(/\/+$/, '')))
  .filter(Boolean);

// Read-only projections mapped directly to the shared MongoDB Atlas collections
const categorySchema = new mongoose.Schema(
  {
    name: String,
    slug: String,
    sortOrder: Number,
    isActive: Boolean,
  },
  { collection: 'categories' }
);

const productSchema = new mongoose.Schema(
  {
    productId: String,
    productName: String,
    description: String,
    categoryId: mongoose.Schema.Types.ObjectId,
    price: Number,
    offer: {
      isActive: Boolean,
      offerPrice: Number,
      label: String,
      startDate: Date,
      expiryDate: Date,
    },
    availability: String,
    isVisible: Boolean,
    isVeg: Boolean,
    imageUrl: String,
    displayOrder: Number,
    isDeleted: Boolean,
    updatedAt: Date,
  },
  { collection: 'products' }
);

const settingSchema = new mongoose.Schema(
  {
    key: String,
    restaurantName: String,
    tagline: String,
    address: String,
    phone: String,
    openingHours: String,
  },
  { collection: 'settings' }
);

const PublicCategory =
  mongoose.models.PublicCategory || mongoose.model('PublicCategory', categorySchema);
const PublicProduct =
  mongoose.models.PublicProduct || mongoose.model('PublicProduct', productSchema);
const PublicSetting =
  mongoose.models.PublicSetting || mongoose.model('PublicSetting', settingSchema);

function roundCurrency(val) {
  return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
}

function evaluatePublicOffer(product, now = new Date()) {
  const originalPrice = roundCurrency(product.price || 0);
  const offer = product.offer || {};
  const offerPrice = roundCurrency(offer.offerPrice || 0);
  const nowMs = now.getTime();
  const startMs = offer.startDate ? new Date(offer.startDate).getTime() : null;
  const expiryMs = offer.expiryDate ? new Date(offer.expiryDate).getTime() : null;

  const isOfferValid =
    Boolean(offer.isActive) &&
    offerPrice > 0 &&
    offerPrice < originalPrice &&
    (!Number.isFinite(startMs) || nowMs >= startMs) &&
    (!Number.isFinite(expiryMs) || nowMs <= expiryMs);

  const effectivePrice = isOfferValid ? offerPrice : originalPrice;
  const offerSavings = isOfferValid ? roundCurrency(originalPrice - offerPrice) : 0;
  const discountPercent =
    isOfferValid && originalPrice > 0 ? Math.round((offerSavings / originalPrice) * 100) : 0;

  return {
    originalPrice,
    effectivePrice,
    hasActiveOffer: isOfferValid,
    offerLabel: isOfferValid ? String(offer.label || '').trim() : '',
    offerSavings,
    discountPercent,
  };
}

let connectPromise = null;
let lastDbError = null;

async function ensureAtlasConnected() {
  if (mongoose.connection.readyState === 1) return true;
  if (!MONGODB_URI || MONGODB_URI.includes('<username>') || MONGODB_URI.includes('<password>')) {
    lastDbError = 'MONGODB_URI is not configured.';
    return false;
  }
  if (!connectPromise) {
    connectPromise = mongoose
      .connect(MONGODB_URI, {
        dbName: MONGODB_DATABASE || undefined,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 6000,
      })
      .then(() => {
        lastDbError = null;
        return true;
      })
      .catch((err) => {
        lastDbError = err?.message || 'MongoDB Atlas connection failed.';
        connectPromise = null;
        console.error('[PublicAtlasAPI] Connection failed:', err.message);
        return false;
      });
  }
  return connectPromise;
}

const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      const norm = origin.trim().replace(/\/+$/, '');
      if (ALLOWED_ORIGINS.includes(norm) || process.env.NODE_ENV !== 'production') {
        return cb(null, true);
      }
      return cb(new Error('Origin not allowed by CORS'));
    },
  })
);
app.use(morgan('tiny'));

app.get('/api/health', async (req, res) => {
  const connected = await ensureAtlasConnected();
  res.json({
    ok: true,
    data: {
      service: 'altaf-public-availability-api',
      primaryDatabase: 'mongodb-atlas',
      database: mongoose.connection.name || MONGODB_DATABASE || 'test',
      atlasConnected: connected,
      readOnlyPublic: true,
      error: connected ? null : lastDbError,
    },
    message: connected ? 'Public Availability Atlas API healthy.' : 'MongoDB Atlas not connected.',
  });
});

app.get('/api/availability', async (req, res) => {
  const connected = await ensureAtlasConnected();
  if (!connected) {
    return res.status(503).json({
      ok: false,
      message: 'Public availability service temporarily unavailable.',
    });
  }

  const [rawCats, rawProds, rawRestaurant] = await Promise.all([
    PublicCategory.find({ isActive: true })
      .select('_id name slug sortOrder')
      .sort({ sortOrder: 1, name: 1 })
      .lean(),
    PublicProduct.find({ isVisible: true, isDeleted: { $ne: true } })
      .select('_id productId productName description categoryId price offer availability isVeg imageUrl displayOrder updatedAt')
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean(),
    PublicSetting.findOne({ key: 'restaurant' })
      .select('restaurantName tagline address phone openingHours')
      .lean(),
  ]);

  const now = new Date();
  const categories = rawCats.map((c) => ({
    _id: String(c._id),
    name: c.name,
    slug: c.slug,
    sortOrder: Number(c.sortOrder || 0),
    isActive: true,
  }));

  const catLookup = new Map(categories.map((c) => [c._id, c]));
  const products = rawProds
    .filter((p) => catLookup.has(String(p.categoryId)))
    .map((p) => {
      const catObj = catLookup.get(String(p.categoryId));
      const offerEval = evaluatePublicOffer(p, now);
      return {
        _id: String(p._id),
        productId: p.productId,
        productName: p.productName,
        description: p.description || '',
        categoryId: catObj,
        price: Number(p.price || 0),
        originalPrice: offerEval.originalPrice,
        effectivePrice: offerEval.effectivePrice,
        hasActiveOffer: offerEval.hasActiveOffer,
        offerLabel: offerEval.offerLabel,
        offerSavings: offerEval.offerSavings,
        discountPercent: offerEval.discountPercent,
        offer: p.offer
          ? {
              isActive: Boolean(p.offer.isActive),
              offerPrice: p.offer.offerPrice ?? null,
              label: p.offer.label || '',
              startDate: p.offer.startDate || null,
              expiryDate: p.offer.expiryDate || null,
            }
          : { isActive: false, offerPrice: null, label: '' },
        availability: p.availability || 'AVAILABLE',
        isVisible: true,
        isVeg: Boolean(p.isVeg),
        imageUrl: p.imageUrl || '/assets/food/fried-rice.svg',
        updatedAt: p.updatedAt,
      };
    });

  const summary = {
    total: products.length,
    available: products.filter((p) => p.availability === 'AVAILABLE').length,
    limited: products.filter((p) => p.availability === 'LIMITED').length,
    outOfStock: products.filter((p) => p.availability === 'OUT_OF_STOCK').length,
    unavailable: products.filter((p) => p.availability === 'UNAVAILABLE').length,
  };

  return res.json({
    ok: true,
    data: {
      products,
      categories,
      summary,
      restaurant: rawRestaurant
        ? {
            restaurantName: rawRestaurant.restaurantName,
            tagline: rawRestaurant.tagline,
            address: rawRestaurant.address,
            phone: rawRestaurant.phone,
            openingHours: rawRestaurant.openingHours,
            lastSyncedAt: now.toISOString(),
          }
        : {},
    },
  });
});

if (!process.env.VERCEL && process.argv[1]?.endsWith('server.js')) {
  app.listen(PORT, () => {
    console.log(`[PublicAtlasAPI] Running read-only public endpoint on http://localhost:${PORT}`);
  });
}

export default app;

import mongoose from 'mongoose';
import { AVAILABILITY_LIST } from '../constants/availability.js';
import { withMongoTransaction } from '../config/db.js';
import { AvailabilityHistory } from '../models/AvailabilityHistory.js';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { recordAuditLog } from '../services/auditService.js';
import { deleteCloudinaryAsset, uploadImageBuffer } from '../services/cloudinaryService.js';
import { emitRealtimeEvent } from '../services/socketService.js';
import { asyncHandler, sendError, sendSuccess } from '../utils/apiResponse.js';
import { enrichProductWithOffer, parseOfferOrCouponDate, roundCurrency } from '../utils/pricing.js';

function serializeProduct(doc, now = new Date()) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  plain._id = String(plain._id);
  if (plain.categoryId && typeof plain.categoryId === 'object') {
    plain.categoryId = {
      _id: String(plain.categoryId._id),
      name: plain.categoryId.name,
      slug: plain.categoryId.slug,
      sortOrder: plain.categoryId.sortOrder,
    };
  } else if (plain.categoryId) {
    plain.categoryId = String(plain.categoryId);
  }
  return enrichProductWithOffer(plain, now);
}

async function findProductDocByParam(idParam, session = null) {
  const key = String(idParam || '').trim();
  if (!key) return null;
  const filter = mongoose.Types.ObjectId.isValid(key) ? { _id: key } : { productId: key };
  return Product.findOne(filter)
    .populate('categoryId', 'name slug sortOrder')
    .session(session);
}

async function generateNextProductCode(session = null) {
  const total = await Product.countDocuments().session(session);
  let index = total + 101;
  while (true) {
    const code = `AFC-${index}`;
    const exists = await Product.findOne({ productId: code })
      .select('_id')
      .session(session)
      .lean();
    if (!exists) return code;
    index += 1;
  }
}

export const listProducts = asyncHandler(async (req, res) => {
  const { includeHidden, search, categoryId, availability, sort } = req.query;
  const filter = {};

  if (includeHidden !== 'true') {
    filter.isVisible = true;
  }
  if (categoryId && mongoose.Types.ObjectId.isValid(String(categoryId))) {
    filter.categoryId = new mongoose.Types.ObjectId(String(categoryId));
  }
  if (availability && AVAILABILITY_LIST.includes(availability)) {
    filter.availability = availability;
  }
  if (search && String(search).trim()) {
    const regex = new RegExp(
      String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    filter.$or = [{ productName: regex }, { description: regex }, { productId: regex }];
  }

  let sortObj = { createdAt: -1, _id: -1 };
  switch (sort) {
    case 'price_asc':
      sortObj = { price: 1, _id: -1 };
      break;
    case 'price_desc':
      sortObj = { price: -1, _id: -1 };
      break;
    case 'name_asc':
      sortObj = { productName: 1, _id: -1 };
      break;
    case 'oldest':
      sortObj = { createdAt: 1, _id: 1 };
      break;
    default:
      sortObj = { createdAt: -1, _id: -1 };
  }

  const docs = await Product.find(filter)
    .populate('categoryId', 'name slug sortOrder')
    .sort(sortObj)
    .lean();

  const now = new Date();
  return sendSuccess(res, docs.map((d) => serializeProduct(d, now)));
});

export const getProductById = asyncHandler(async (req, res) => {
  const doc = await findProductDocByParam(req.params.id);
  if (!doc) {
    return sendError(res, 'Product not found.', 404);
  }
  return sendSuccess(res, serializeProduct(doc));
});

export const createProduct = asyncHandler(async (req, res) => {
  const {
    productName,
    description,
    categoryId,
    price,
    stockQuantity,
    availability,
    isVisible,
    isVeg,
    imageUrl,
  } = req.body || {};

  if (!String(productName || '').trim()) {
    return sendError(res, 'Product name is required.', 400);
  }
  if (!String(description || '').trim()) {
    return sendError(res, 'Product description is required.', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(String(categoryId || ''))) {
    return sendError(res, 'Valid categoryId is required.', 400);
  }

  const parsedPrice = roundCurrency(price);
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    return sendError(res, 'Price must be a positive number in INR.', 400);
  }

  const parsedStock =
    stockQuantity !== undefined && stockQuantity !== ''
      ? Math.max(0, Math.floor(Number(stockQuantity) || 0))
      : 100;

  let finalImageUrl = String(imageUrl || '').trim() || '/assets/food/fried-rice.svg';
  let cloudinaryPublicId = '';

  if (req.file) {
    const uploaded = await uploadImageBuffer(
      req.file.buffer,
      'altaf-food-court/products',
      req.file.mimetype
    );
    finalImageUrl = uploaded.imageUrl;
    cloudinaryPublicId = uploaded.cloudinaryPublicId || '';
  }

  const created = await withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const cat = await Category.findById(categoryId).select('_id').session(session).lean();
    if (!cat) {
      throw Object.assign(new Error('Selected category does not exist.'), { statusCode: 404 });
    }

    const productId = await generateNextProductCode(session);
    const cleanAvail = AVAILABILITY_LIST.includes(availability) ? availability : 'AVAILABLE';
    const visibleFlag =
      isVisible === undefined ? true : isVisible === 'true' || isVisible === true;
    const vegFlag = isVeg === 'true' || isVeg === true;

    const [inserted] = await Product.create(
      [
        {
          productId,
          productName: String(productName).trim(),
          description: String(description).trim(),
          categoryId: cat._id,
          price: parsedPrice,
          stockQuantity: parsedStock,
          imageUrl: finalImageUrl,
          cloudinaryPublicId,
          availability: cleanAvail,
          isVisible: visibleFlag,
          isVeg: vegFlag,
        },
      ],
      opts
    );

    const populated = await findProductDocByParam(inserted._id, session);
    await recordAuditLog(
      {
        actor: req.user,
        action: 'PRODUCT_CREATED',
        entityType: 'PRODUCT',
        entityId: String(inserted._id),
        summary: `Created dish "${populated.productName}" (${populated.productId}) at ₹${parsedPrice}`,
      },
      session
    );

    return serializeProduct(populated);
  });

  emitRealtimeEvent('menu:updated', { action: 'created', product: created });
  return sendSuccess(res, created, 'Product created.', 201);
});

export const updateProduct = asyncHandler(async (req, res) => {
  const existing = await findProductDocByParam(req.params.id);
  if (!existing) {
    return sendError(res, 'Product not found.', 404);
  }

  const {
    productName,
    description,
    categoryId,
    price,
    stockQuantity,
    availability,
    isVisible,
    isVeg,
    imageUrl,
  } = req.body || {};

  if (productName !== undefined) {
    if (!String(productName).trim()) return sendError(res, 'Product name cannot be empty.', 400);
    existing.productName = String(productName).trim();
  }

  if (description !== undefined) {
    if (!String(description).trim()) return sendError(res, 'Description cannot be empty.', 400);
    existing.description = String(description).trim();
  }

  if (categoryId !== undefined) {
    if (!mongoose.Types.ObjectId.isValid(String(categoryId))) {
      return sendError(res, 'Invalid categoryId.', 400);
    }
    const cat = await Category.findById(categoryId).select('_id').lean();
    if (!cat) return sendError(res, 'Category not found.', 404);
    existing.categoryId = cat._id;
  }

  if (price !== undefined) {
    const parsedPrice = roundCurrency(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      return sendError(res, 'Price must be greater than 0.', 400);
    }
    existing.price = parsedPrice;
  }

  if (stockQuantity !== undefined && stockQuantity !== '') {
    const parsedStock = Math.max(0, Math.floor(Number(stockQuantity)));
    if (Number.isFinite(parsedStock)) {
      existing.stockQuantity = parsedStock;
    }
  }

  const previousAvailability = existing.availability;
  if (availability !== undefined) {
    if (!AVAILABILITY_LIST.includes(availability)) {
      return sendError(res, 'Availability must be AVAILABLE, UNAVAILABLE, or LIMITED.', 400);
    }
    existing.availability = availability;
  }

  if (isVisible !== undefined) {
    existing.isVisible = isVisible === 'true' || isVisible === true;
  }
  if (isVeg !== undefined) {
    existing.isVeg = isVeg === 'true' || isVeg === true;
  }

  if (req.file) {
    const prevId = existing.cloudinaryPublicId || '';
    const uploaded = await uploadImageBuffer(
      req.file.buffer,
      'altaf-food-court/products',
      req.file.mimetype
    );
    existing.imageUrl = uploaded.imageUrl;
    existing.cloudinaryPublicId = uploaded.cloudinaryPublicId || '';
    if (prevId && existing.cloudinaryPublicId && prevId !== existing.cloudinaryPublicId) {
      await deleteCloudinaryAsset(prevId);
    }
  } else if (imageUrl !== undefined && String(imageUrl).trim()) {
    existing.imageUrl = String(imageUrl).trim();
  }

  const enriched = await withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    await existing.save(opts);

    if (existing.availability !== previousAvailability) {
      await AvailabilityHistory.create(
        [
          {
            productId: existing._id,
            productCode: existing.productId,
            productName: existing.productName,
            previousAvailability,
            nextAvailability: existing.availability,
            changedBy: req.user?.adminId || 'ADMIN',
          },
        ],
        opts
      );
    }

    const reloaded = await findProductDocByParam(existing._id, session);
    await recordAuditLog(
      {
        actor: req.user,
        action: 'PRODUCT_UPDATED',
        entityType: 'PRODUCT',
        entityId: String(existing._id),
        summary: `Updated "${reloaded.productName}" (₹${reloaded.price}, ${reloaded.availability})`,
      },
      session
    );

    return serializeProduct(reloaded);
  });

  emitRealtimeEvent('menu:updated', { action: 'updated', product: enriched });
  return sendSuccess(res, enriched, 'Product updated across ecosystem.');
});

export const updateProductAvailability = asyncHandler(async (req, res) => {
  const { availability } = req.body || {};
  if (!AVAILABILITY_LIST.includes(availability)) {
    return sendError(res, 'Availability must be AVAILABLE, UNAVAILABLE, or LIMITED.', 400);
  }

  const enriched = await withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const existing = await findProductDocByParam(req.params.id, session);
    if (!existing) {
      throw Object.assign(new Error('Product not found.'), { statusCode: 404 });
    }

    const previousAvailability = existing.availability;
    existing.availability = availability;
    await existing.save(opts);

    if (availability !== previousAvailability) {
      await AvailabilityHistory.create(
        [
          {
            productId: existing._id,
            productCode: existing.productId,
            productName: existing.productName,
            previousAvailability,
            nextAvailability: availability,
            changedBy: req.user?.adminId || 'ADMIN',
          },
        ],
        opts
      );
    }

    const reloaded = await findProductDocByParam(existing._id, session);
    await recordAuditLog(
      {
        actor: req.user,
        action: 'AVAILABILITY_UPDATED',
        entityType: 'PRODUCT',
        entityId: String(existing._id),
        summary: `Changed "${reloaded.productName}" availability: ${previousAvailability} -> ${availability}`,
      },
      session
    );

    return serializeProduct(reloaded);
  });

  emitRealtimeEvent('menu:updated', { action: 'availability_changed', product: enriched });
  return sendSuccess(res, enriched, `Availability updated to ${availability}.`);
});

export const updateProductOffer = asyncHandler(async (req, res) => {
  const { isActive, offerPrice, label, startDate, expiryDate } = req.body || {};
  const nextActive = Boolean(isActive);

  const enriched = await withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const existing = await findProductDocByParam(req.params.id, session);
    if (!existing) {
      throw Object.assign(new Error('Product not found.'), { statusCode: 404 });
    }

    const originalPrice = roundCurrency(existing.price);

    if (!nextActive && (offerPrice === null || offerPrice === undefined || offerPrice === '')) {
      existing.offer = {
        isActive: false,
        offerPrice: null,
        label: String(label ?? existing.offer?.label ?? '').trim(),
        startDate: null,
        expiryDate: null,
      };
    } else {
      const parsedOfferPrice = roundCurrency(offerPrice);
      if (!Number.isFinite(parsedOfferPrice) || parsedOfferPrice <= 0) {
        throw Object.assign(new Error('Offer price must be greater than 0.'), { statusCode: 400 });
      }
      if (parsedOfferPrice >= originalPrice) {
        throw Object.assign(
          new Error(
            `Offer price (₹${parsedOfferPrice}) must be strictly lower than original price (₹${originalPrice}).`
          ),
          { statusCode: 400 }
        );
      }

      const parsedStart = parseOfferOrCouponDate(startDate, { endOfDayIfDateOnly: false });
      const parsedExpiry = parseOfferOrCouponDate(expiryDate, { endOfDayIfDateOnly: true });
      if (startDate && !parsedStart) {
        throw Object.assign(new Error('Invalid offer start date.'), { statusCode: 400 });
      }
      if (expiryDate && !parsedExpiry) {
        throw Object.assign(new Error('Invalid offer expiry date.'), { statusCode: 400 });
      }
      if (parsedStart && parsedExpiry && parsedExpiry.getTime() <= parsedStart.getTime()) {
        throw Object.assign(new Error('Offer expiry date must be later than start date.'), {
          statusCode: 400,
        });
      }

      existing.offer = {
        isActive: nextActive,
        offerPrice: parsedOfferPrice,
        label: String(label || '').trim(),
        startDate: parsedStart,
        expiryDate: parsedExpiry,
      };
    }

    await existing.save(opts);

    const reloaded = await findProductDocByParam(existing._id, session);
    await recordAuditLog(
      {
        actor: req.user,
        action: 'PRODUCT_OFFER_UPDATED',
        entityType: 'PRODUCT',
        entityId: String(existing._id),
        summary: `Updated promotional offer for "${reloaded.productName}"`,
      },
      session
    );

    return serializeProduct(reloaded);
  });

  emitRealtimeEvent('menu:updated', { action: 'offer_updated', product: enriched });
  return sendSuccess(
    res,
    enriched,
    enriched.offer?.isActive
      ? `Promotional offer configured for ${enriched.productName}.`
      : `Promotional offer updated for ${enriched.productName}.`
  );
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const existing = await findProductDocByParam(req.params.id);
  if (!existing) {
    return sendError(res, 'Product not found.', 404);
  }

  const publicId = existing.cloudinaryPublicId || '';
  const deletedId = String(existing._id);

  await withMongoTransaction(async (session) => {
    await Product.deleteOne({ _id: existing._id }).session(session);
    await recordAuditLog(
      {
        actor: req.user,
        action: 'PRODUCT_DELETED',
        entityType: 'PRODUCT',
        entityId: deletedId,
        summary: `Deleted product "${existing.productName}" (${existing.productId})`,
      },
      session
    );
  });

  if (publicId) {
    await deleteCloudinaryAsset(publicId);
  }

  emitRealtimeEvent('menu:updated', { action: 'deleted', productId: deletedId });
  return sendSuccess(res, { deletedId }, 'Product deleted.');
});

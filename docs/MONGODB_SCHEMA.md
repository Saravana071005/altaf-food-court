# MongoDB Atlas Schema Reference

Database: `altaf_food_court` (configured via `MONGODB_DATABASE`, `MONGODB_URI`)

## Collections

1. **`users`** (`backend/src/models/User.js`)
   - `adminId` (unique), `name`, `role` (`ADMIN`, `CHEF`, `OWNER`, `STAFF`), `passwordHash` (bcrypt), `isActive`, `createdBy`, timestamps.
2. **`categories`** (`backend/src/models/Category.js`)
   - `name` (unique), `slug` (unique lowercase), `sortOrder`, `isActive`, timestamps.
3. **`products`** (`backend/src/models/Product.js`)
   - `productId` (unique e.g. `AFC-101`), `productName`, `description`, `categoryId` (ObjectId ref `Category`), `price`, `stockQuantity`, `offer` (`isActive`, `offerPrice`, `label`, `startDate`, `expiryDate`), `imageUrl`, `cloudinaryPublicId`, `availability` (`AVAILABLE`, `LIMITED`, `UNAVAILABLE`), `isVisible`, `isVeg`, timestamps.
   - Compound index: `{ isVisible: 1, availability: 1, categoryId: 1 }`.
4. **`tables`** (`backend/src/models/Table.js`)
   - `tableNumber` (unique `1..6`), `capacity`, `occupancyStatus`, `qrPath`, timestamps.
5. **`settings`** (`backend/src/models/Setting.js`)
   - `key: 'restaurant'` (unique), `restaurantName`, `tagline`, `address`, `phone`, `openingHours`, `serviceRadiusKm`, `upiId`, `upiMerchantName`, `upiQrImageUrl`, `upiQrPublicId`, `orderingAppUrl`.
6. **`customers`** (`backend/src/models/Customer.js`)
   - `mobileNumber` (unique canonical 10-digit Indian mobile `/^[6-9]\d{9}$/`), `name`, `alternateNames`, `firstOrderDate`, `lastOrderDate`, `totalOrders`, `totalAmountSpent`.
   - Consent & preferences: `orderUpdatesConsent`, `marketingConsent`, `marketingConsentUpdatedAt`, `privacyPolicyAcceptedAt`, `privacyPolicyVersion`, `preferences` (`spiceLevel`, `dietaryNotes`, `preferredOrderType`).
   - Indexes: `{ mobileNumber: 1 }` (unique), `{ lastOrderDate: -1, createdAt: -1 }`, `{ totalAmountSpent: -1 }`.
7. **`coupons`** (`backend/src/models/Coupon.js`)
   - `code` (unique uppercase), `name`, `description`, `discountType` (`PERCENTAGE` / `FIXED`), `discountValue`, `applicableScope` (`ALL` / `SELECTED`), `applicableProductIds`, `allowWithProductOffers`, `minCartValue`, `maxDiscountAmount`, `startDate`, `expiryDate`, `maxUsageLimit`, `perCustomerLimit`, `usedCount`, `totalDiscountGiven`, `status`, `createdBy`.
8. **`orders`** (`backend/src/models/Order.js`)
   - `orderCode` (unique e.g. `#5612`), `orderType` (`DINING` / `TAKEAWAY`), `tableNumber`, `customer` (ObjectId ref `Customer`), `customerName`, `customerMobile`, embedded `items[]` with product offer & coupon breakdown, `originalSubtotalAmount`, `productOfferDiscountAmount`, `eligibleSubtotalAmount`, `subtotalAmount`, `couponDiscountAmount`, `totalSavingsAmount`, `appliedCoupon`, `couponUsageReleased`, `taxAmount`, `totalAmount`, `paymentMethod` (`CASH` / `UPI`), `paymentStatus` (`PENDING` / `PAID`), `orderStatus`, stage timestamps, `cancellationTokenHash` (`select: false`).
9. **`availability_history`** (`backend/src/models/AvailabilityHistory.js`)
   - `productId` (ObjectId ref `Product`), `productCode`, `productName`, `previousAvailability`, `nextAvailability`, `changedBy`, `createdAt`.
10. **`audit_logs`** (`backend/src/models/AuditLog.js`)
    - `actorUserId`, `actorAdminId`, `actorRole`, `action`, `entityType`, `entityId`, `summary`, `metadata`, `createdAt`.

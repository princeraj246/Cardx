# CardX deployment notes

## Included
- Customer storefront: `index.html`
- Admin panel: `admin.html`
- API routes: `api/place-order.js`, `api/review.js`, `api/order-status.js`, `api/razorpay-webhook.mjs`
- Shared server code: `lib/core.js`
- Firestore rules, PWA manifest/icons, and `sw.js`.

## Before deployment
1. Back up the currently deployed site and existing Firestore rules.
2. Keep `FIREBASE_SERVICE_ACCOUNT`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` only in Vercel Environment Variables. Never put secrets in HTML, ZIP notes, or a public repository.
3. Confirm Firebase Authentication configuration and the project settings used by the storefront.
4. Confirm Vercel is configured for Node.js serverless functions and installs dependencies from `package.json`.
5. Deploy to a Vercel Preview URL first. Do not replace the live site until the checklist passes.
6. Compare Firestore rules with actual app queries before publishing. The returns read rule is restricted to the owner/team; customer list queries must filter by the signed-in user's `uid`.

## Payment status
- `place-order.js` handles COD orders and creates Razorpay orders.
- `order-status.js` and the webhook attempt to confirm paid Razorpay orders.
- Wallet top-up endpoints (`/api/wallet`, `/api/create-order`, `/api/verify-payment`) are referenced by the storefront but are NOT included in this ZIP. Wallet top-up will not work until implemented and tested. Do not advertise wallet top-up as active.
- Configure Razorpay test keys first. Configure webhook `/api/razorpay-webhook` with a separate `RAZORPAY_WEBHOOK_SECRET`, then test end-to-end before live keys.

## Speed changes
- Adds a conservative service worker for same-origin static images/icons and repeat-visit shell fallback.
- Navigation stays network-first; API/payment/order/Firebase responses are not cached.
- Static image/font assets get browser caching; HTML is revalidated and API responses are no-store.
- Existing storefront code already uses IndexedDB product cache, lazy image loading, Cloudinary resizing, and reduced-motion/low-power styling.

## Required live verification
- Test first visit and repeat visit on Android using Wi-Fi and mobile data.
- Confirm cached products render, then confirm product updates appear after admin changes.
- Test login, product search/filter, cart, COD, Razorpay test payment, webhook, order status, returns, reviews, admin roles, and seller permissions.
- Check browser console and Vercel function logs.
- A 2-second load target depends on hosting, network, device, Firebase response time, and image sizes; ZIP-only checks cannot guarantee it.updat

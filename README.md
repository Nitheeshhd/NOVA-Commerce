# NOVA Commerce — Curated Modern Living Store & Executive Dashboard

Full-stack e-commerce storefront, shopping cart, product details, order processing, user authentication, and live analytics dashboard.

## Live Demo

[nova-commerce-jz8c.onrender.com](https://nova-commerce-jz8c.onrender.com)

## Tech Stack
- **Frontend**: HTML5, CSS3, Vanilla JavaScript (ES Modules)
- **Backend**: Node.js + Express.js
- **Database**: SQLite (`node:sqlite`, built into Node.js v22.5+ / v24)

## Quick Start

```bash
npm install   # optional if node_modules is already included
npm start
```

Then open **http://localhost:3000** in your browser.

Set `JWT_SECRET` to a long, random value in your deployment environment to keep
sessions valid across server restarts. If it is not set, the server generates a
temporary secret at startup, so existing sessions expire when the server restarts.

## Run Tests

```bash
npm test
```

## Demo Accounts
- **Shopper**: `emma@novacommerce.co` / `Shop123!`
- **Admin**: `admin@novacommerce.co` / `Admin123!`

## Promo Codes
- `NOVA10` (10% off)
- `WELCOME15` (15% off)
- `CURATED20` (20% off)

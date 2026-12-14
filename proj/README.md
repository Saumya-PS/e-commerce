> **New:** AI support and live chat now run as a separate service. See `README_MICROSERVICE.md` and `HANDOFF_AI_SUPPORT_MICROSERVICE.md`.

# Week 4 Mini Project - E-Commerce Web Application

A simple full stack MERN e-commerce app: product listing, user auth (login/signup),
cart, order management, and an admin dashboard to manage products and orders.

## Folder structure

```
week4-ecommerce-app/
  backend/
    models/       -> User.js, Product.js, Order.js
    middleware/    -> auth.js (verifyToken, isAdmin)
    routes/        -> authRoutes.js, productRoutes.js, cartRoutes.js, orderRoutes.js
    server.js      -> main entry point
    seed.js        -> adds sample products to the database
  frontend/
    src/
      components/  -> Navbar, Login, Register, ProductList, Cart, Orders, AdminDashboard
      App.js        -> routes + login state
      api.js        -> backend URL (change this after deployment)
```

## Running locally

**1. Backend**
```
cd backend
npm install
npm start
```
Backend runs on `http://localhost:5000`.

**2. Frontend** (in a separate terminal)
```
cd frontend
npm install
npm start
```
Frontend opens at `http://localhost:3000`.


## API routes (quick reference)

| Method | Route                          | Who         | What it does              |
|--------|---------------------------------|-------------|----------------------------|
| POST   | /api/auth/register              | anyone      | create a new account       |
| POST   | /api/auth/login                 | anyone      | login, get a JWT token     |
| GET    | /api/products                   | anyone      | list products              |
| POST   | /api/products                   | admin       | add a product              |
| PUT    | /api/products/:id               | admin       | update a product           |
| DELETE | /api/products/:id               | admin       | delete a product           |
| GET    | /api/cart                       | logged in   | view your cart             |
| POST   | /api/cart/add                   | logged in   | add item to cart           |
| POST   | /api/orders/checkout            | logged in   | turn cart into an order    |
| GET    | /api/orders/my-orders           | logged in   | your own order history     |
| GET    | /api/orders/all                 | admin       | view every user's orders   |


## Deployed Link
https://e-commerce-frontend-ysia.onrender.com

## Vercel Deployed Link

https://e-commerce-blue-two-43.vercel.app/

## Git Link
https://github.com/Saumya-PS/e-commerce
## AI Customer Support add-on

This version also includes an AI support chat widget, order/product lookup tools, confirmation-based order cancellation, return request tickets, human handoff and an admin support-ticket dashboard. See `PROJECT_CONTEXT.md` for the full hand-off guide and `README_AI_SUPPORT.md` for quick setup.

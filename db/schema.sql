-- Every cart, confirmation and order row carries user_id. All queries filter on it.
CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY, name text NOT NULL, city text NOT NULL, cuisine text NOT NULL,
  description text NOT NULL, lat double precision NOT NULL, lng double precision NOT NULL,
  rating real NOT NULL, open_hours text NOT NULL, is_open boolean NOT NULL, price_band int NOT NULL
);
CREATE INDEX IF NOT EXISTS restaurants_city ON restaurants (city);
CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY, restaurant_id text NOT NULL REFERENCES restaurants(id), name text NOT NULL,
  veg_type text NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')), jain_friendly boolean NOT NULL,
  spice_level int NOT NULL, allergens text[] NOT NULL, price int NOT NULL CHECK (price > 0),
  prep_minutes int NOT NULL, rating real NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_restaurant ON dishes (restaurant_id);
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE, password_hash text,
  name text NOT NULL, is_eval boolean NOT NULL DEFAULT false,
  diet text NOT NULL CHECK (diet IN ('veg','jain','eggetarian','nonveg')),
  allergens text[] NOT NULL DEFAULT '{}', budget int CHECK (budget > 0),
  address text NOT NULL, city text NOT NULL, lat double precision NOT NULL, lng double precision NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Only the SHA-256 of a token is stored.
CREATE TABLE IF NOT EXISTS tokens (
  token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
-- One active cart per user. version changes on every edit.
CREATE TABLE IF NOT EXISTS carts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, restaurant_id text REFERENCES restaurants(id),
  avoid_allergens text[] NOT NULL DEFAULT '{}', max_total int, version int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS cart_items (
  user_id uuid NOT NULL REFERENCES carts(user_id) ON DELETE CASCADE, dish_id text NOT NULL REFERENCES dishes(id),
  quantity int NOT NULL CHECK (quantity BETWEEN 1 AND 50), PRIMARY KEY (user_id, dish_id)
);
CREATE TABLE IF NOT EXISTS confirmations (
  id text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, cart_hash text NOT NULL,
  total int NOT NULL, stage int NOT NULL DEFAULT 1, expires_at timestamptz NOT NULL, used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id), confirmation_id text NOT NULL UNIQUE REFERENCES confirmations(id),
  total int NOT NULL, address text NOT NULL, eta_minutes int NOT NULL,
  placed_at timestamptz NOT NULL DEFAULT now(), cancelled_at timestamptz
);
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, placed_at DESC);
CREATE TABLE IF NOT EXISTS order_items (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE, dish_id text NOT NULL, name text NOT NULL,
  price int NOT NULL, quantity int NOT NULL, PRIMARY KEY (order_id, dish_id)
);
CREATE TABLE IF NOT EXISTS chat_turns (
  id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_text text NOT NULL, reply text NOT NULL DEFAULT '', items jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_turns_user ON chat_turns (user_id, id);
CREATE TABLE IF NOT EXISTS rate_limits (key text PRIMARY KEY, count int NOT NULL, resets_at timestamptz NOT NULL)

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (id text PRIMARY KEY, value jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS budget_months (id text PRIMARY KEY, notes text, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS budget_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), month text NOT NULL REFERENCES budget_months ON DELETE CASCADE,
  grp text NOT NULL, name text NOT NULL DEFAULT '', owner text NOT NULL DEFAULT 'joint',
  planned numeric NOT NULL DEFAULT 0, actual numeric, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', amount numeric NOT NULL DEFAULT 0,
  frequency text NOT NULL DEFAULT 'monthly', start_date date NOT NULL DEFAULT CURRENT_DATE, owner text NOT NULL DEFAULT 'joint',
  category text NOT NULL DEFAULT 'bill', active boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', target numeric NOT NULL DEFAULT 0,
  monthly numeric NOT NULL DEFAULT 0, owner text NOT NULL DEFAULT 'joint', created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pot_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), pot_id uuid NOT NULL REFERENCES pots ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE, amount numeric NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', type text NOT NULL DEFAULT 'current',
  owner text NOT NULL DEFAULT 'joint', archived boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS account_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE, balance numeric NOT NULL, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', budget numeric NOT NULL DEFAULT 0,
  pot_id uuid REFERENCES pots ON DELETE SET NULL, archived boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS list_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), list_id uuid NOT NULL REFERENCES lists ON DELETE CASCADE,
  name text NOT NULL DEFAULT '', price numeric NOT NULL DEFAULT 0, bought boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT 'other',
  target numeric NOT NULL DEFAULT 0, target_date date, pot_id uuid REFERENCES pots ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '', done boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
ALTER TABLE pots ADD COLUMN IF NOT EXISTS color text;
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS weekly boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS spends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), line_id uuid NOT NULL REFERENCES budget_lines ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE, amount numeric NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz DEFAULT now());
ALTER TABLE spends ADD COLUMN IF NOT EXISTS shop jsonb; -- a food shop: { store, topUp, meals: { dinner: [names] }, items: ["2 onions"] }. null = any other spend
ALTER TABLE list_items ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0);
ALTER TABLE list_items ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS sort integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS bill_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bill_id uuid NOT NULL REFERENCES bills ON DELETE CASCADE,
  due_date date NOT NULL, amount numeric, status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'missed')),
  created_at timestamptz DEFAULT now(), UNIQUE (bill_id, due_date));
CREATE TABLE IF NOT EXISTS contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE, amount numeric NOT NULL CHECK (amount > 0), note text NOT NULL DEFAULT '', created_at timestamptz DEFAULT now());
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS apr numeric;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS payment numeric;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS in_net_worth boolean; -- null = default for the type
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS color text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS sort integer NOT NULL DEFAULT 0; -- your own order on Net worth. All 0 = never arranged
ALTER TABLE pots ADD COLUMN IF NOT EXISTS rate numeric; -- interest, % a year (AER), for projections
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS pot_id uuid REFERENCES pots ON DELETE SET NULL; -- a Savings line's pot: sets that pot's monthly top-up. On Needs and Wants: the pot it's paid from
ALTER TABLE pots ADD COLUMN IF NOT EXISTS held_in uuid REFERENCES accounts ON DELETE SET NULL; -- null = a bank-app pot
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS paid_from text NOT NULL DEFAULT ''; -- for joint lines: which shared account or pot
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS separate boolean NOT NULL DEFAULT false; -- its own transfer on payday (a joint line's is into the joint account)
ALTER TABLE bills ADD COLUMN IF NOT EXISTS grp text CHECK (grp IN ('needs', 'wants')); -- null = by type
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS leftover text; -- what happened to unspent weekly money: rolled | pot | kept
ALTER TABLE lists ADD COLUMN IF NOT EXISTS owner text NOT NULL DEFAULT 'joint';
ALTER TABLE lists ADD COLUMN IF NOT EXISTS private boolean NOT NULL DEFAULT false;
ALTER TABLE pots ADD COLUMN IF NOT EXISTS private boolean NOT NULL DEFAULT false;
ALTER TABLE lists ADD COLUMN IF NOT EXISTS secret text; -- scrypt hash of the item's password; never sent to the browser
ALTER TABLE pots ADD COLUMN IF NOT EXISTS secret text;
ALTER TABLE pots ADD COLUMN IF NOT EXISTS start_date date; -- no top-ups asked for before this day; null = straight away
ALTER TABLE pot_entries ADD COLUMN IF NOT EXISTS paid_by text; -- a | b: who moved it, so each of you sees only your own part still to do; null = not known
CREATE TABLE IF NOT EXISTS meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', ingredients text NOT NULL DEFAULT '',
  always boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now()); -- always = staples bought every week
ALTER TABLE meals ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT ''; -- recipe link or cooking notes
ALTER TABLE meals ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'dinner'; -- dinner | lunch | breakfast
ALTER TABLE meals ADD COLUMN IF NOT EXISTS emoji text NOT NULL DEFAULT '';
-- A bill can pay off a debt: ticking it adds a balance to that account (see debtBalances in shared/debts.js)
ALTER TABLE bills ADD COLUMN IF NOT EXISTS debt_id uuid REFERENCES accounts ON DELETE SET NULL;
ALTER TABLE account_balances ADD COLUMN IF NOT EXISTS paid numeric; -- null = a balance someone typed in; else the bill payment behind this one
ALTER TABLE account_balances ADD COLUMN IF NOT EXISTS rate numeric; -- the debt's interest rate when it was paid
ALTER TABLE account_balances ADD COLUMN IF NOT EXISTS payment_id uuid UNIQUE REFERENCES bill_payments ON DELETE SET NULL; -- null with paid set: the bill was deleted later
-- A bill can be paid from a pot. Ticking it, or logging a spend on a line that has a pot, adds a pot entry for the money out (see shared/frompot.js)
ALTER TABLE bills ADD COLUMN IF NOT EXISTS pot_id uuid REFERENCES pots ON DELETE SET NULL;
ALTER TABLE bills ADD COLUMN IF NOT EXISTS pot_since date; -- when it was given its pot: payments from before then didn't come out of it
ALTER TABLE pot_entries ADD COLUMN IF NOT EXISTS payment_id uuid UNIQUE REFERENCES bill_payments ON DELETE SET NULL; -- what this paid for. null later = that was deleted with its bill or month
ALTER TABLE pot_entries ADD COLUMN IF NOT EXISTS spend_id uuid UNIQUE REFERENCES spends ON DELETE SET NULL;
ALTER TABLE pot_entries ADD COLUMN IF NOT EXISTS line_id uuid UNIQUE REFERENCES budget_lines ON DELETE SET NULL; -- a line's actual, when it isn't tracked weekly
-- Routine: baseline things done every day, and desirables with a weekly target (train 3x a week).
-- auto = ticked by something else in the app ('checkin' = the Friday check-in's Done button).
CREATE TABLE IF NOT EXISTS routine_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', emoji text NOT NULL DEFAULT '',
  per text NOT NULL DEFAULT 'day' CHECK (per IN ('day', 'week')), target integer NOT NULL DEFAULT 1 CHECK (target > 0),
  auto text, sort integer NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS routine_ticks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), item_id uuid NOT NULL REFERENCES routine_items ON DELETE CASCADE,
  owner text NOT NULL CHECK (owner IN ('a', 'b')), date date NOT NULL, created_at timestamptz DEFAULT now(),
  UNIQUE (item_id, owner, date));
-- A short starter list for new installs; everyone edits it on the Routine page. Existing databases already have rows.
INSERT INTO routine_items (name, emoji, per, target, auto, sort)
SELECT * FROM (VALUES
  ('Drink some water', '💧', 'day', 1, NULL, 1), ('Get outside', '🌳', 'day', 1, NULL, 2),
  ('Exercise', '🏃', 'week', 3, NULL, 3), ('Weekly money check-in', '💰', 'week', 1, 'checkin', 4)) AS v
WHERE NOT EXISTS (SELECT 1 FROM routine_items);
-- Phones that asked for notifications. Kept out of the generic API (see below).
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint text PRIMARY KEY, owner text NOT NULL CHECK (owner IN ('a', 'b')), keys jsonb NOT NULL, created_at timestamptz DEFAULT now());
DROP TABLE IF EXISTS state;
-- Keys for the public API (/api/v1, /api/mcp). Only a hash is kept; the key itself is shown once when it's made.
CREATE TABLE IF NOT EXISTS todos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')), owner text NOT NULL DEFAULT 'joint' CHECK (owner IN ('a', 'b', 'joint')),
  due date, done_at timestamptz, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', scope text NOT NULL DEFAULT 'read' CHECK (scope IN ('read', 'write')),
  prefix text NOT NULL, hash text NOT NULL UNIQUE, last_used timestamptz, created_at timestamptz DEFAULT now());
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS expires_at timestamptz; -- null = never
`;

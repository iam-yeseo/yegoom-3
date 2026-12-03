ALTER TABLE users ADD COLUMN shop_mascot TEXT
  CHECK (shop_mascot IN ('bear', 'rabbit', 'fox', 'cat', 'puppy'));

ALTER TABLE experiments ADD COLUMN demo_template VARCHAR(20) NOT NULL DEFAULT 'checkout'
    CHECK (demo_template IN ('checkout', 'homepage'));

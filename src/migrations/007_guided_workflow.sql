ALTER TABLE experiments ADD COLUMN hypothesis TEXT NOT NULL DEFAULT '';
ALTER TABLE experiments ADD COLUMN goal VARCHAR(120) NOT NULL DEFAULT 'Purchase completed';
ALTER TABLE experiments ADD COLUMN mode VARCHAR(20) NOT NULL DEFAULT 'fixed' CHECK (mode IN ('fixed', 'adaptive'));
ALTER TABLE experiments ADD COLUMN decision TEXT NOT NULL DEFAULT '';

-- Historical events have unknown provenance. Preserve them without mixing them
-- with verified live traffic or the new demo dataset.
ALTER TABLE events ADD COLUMN source VARCHAR(12) NOT NULL DEFAULT 'legacy'
    CHECK (source IN ('live', 'demo', 'legacy'));
ALTER TABLE events ALTER COLUMN source SET DEFAULT 'live';
CREATE INDEX idx_events_source ON events (experiment_id, source, variant_id);
CREATE UNIQUE INDEX idx_events_once ON events (experiment_id, variant_id, user_id, type, source)
    WHERE source IN ('live', 'demo');
ALTER TABLE metrics ADD COLUMN source VARCHAR(12) NOT NULL DEFAULT 'legacy'
    CHECK (source IN ('live', 'demo', 'legacy'));
ALTER TABLE metrics DROP CONSTRAINT metrics_experiment_id_variant_id_key;
ALTER TABLE metrics ADD UNIQUE (experiment_id, variant_id, source);

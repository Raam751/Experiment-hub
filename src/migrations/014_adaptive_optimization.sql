-- Existing adaptive experiments stay manual. New schedules are chosen at creation.
-- Fail the deployment instead of holding up live requests behind a long lock.
SET LOCAL lock_timeout = '10s';
ALTER TABLE experiments
    ADD COLUMN min_exposures INTEGER NOT NULL DEFAULT 100 CHECK (min_exposures BETWEEN 20 AND 1000000),
    ADD COLUMN min_weight INTEGER NOT NULL DEFAULT 5 CHECK (min_weight BETWEEN 1 AND 49),
    ADD COLUMN optimizer_interval_minutes INTEGER NOT NULL DEFAULT 0
        CHECK (optimizer_interval_minutes IN (0, 15, 60, 360, 1440)),
    ADD COLUMN next_optimization_at TIMESTAMPTZ,
    ADD COLUMN last_optimized_at TIMESTAMPTZ,
    ADD COLUMN last_optimizer_events BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN optimizer_state TEXT CHECK (optimizer_state IN ('waiting', 'unchanged', 'updated', 'failed'));

CREATE INDEX idx_due_optimization ON experiments (next_optimization_at)
    WHERE mode = 'adaptive' AND status = 'running' AND next_optimization_at IS NOT NULL;

-- One short-lived claim per experiment. The callback must consume the exact
-- claim, so an expired response cannot overwrite a more recent allocation.
CREATE TABLE optimizer_runs (
    experiment_id INTEGER PRIMARY KEY REFERENCES experiments(id) ON DELETE CASCADE,
    run_id UUID NOT NULL,
    event_count BIGINT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE variants ADD CONSTRAINT variants_membership UNIQUE (experiment_id, id);
CREATE TABLE visitor_assignments (
    experiment_id INTEGER NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('live','demo')),
    user_id VARCHAR(255) NOT NULL,
    variant_id INTEGER NOT NULL,
    PRIMARY KEY (experiment_id, source, user_id),
    FOREIGN KEY (experiment_id, variant_id) REFERENCES variants(experiment_id, id) ON DELETE CASCADE
);

-- Preserve the earliest known experience, even if historical reweighting
-- already exposed a visitor to several variants. Leave event history intact.
INSERT INTO visitor_assignments (experiment_id, source, user_id, variant_id)
SELECT DISTINCT ON (ev.experiment_id, ev.source, ev.user_id)
    ev.experiment_id, ev.source, ev.user_id, ev.variant_id
FROM events ev JOIN experiments e ON e.id = ev.experiment_id
JOIN variants v ON v.experiment_id = e.id AND v.id = ev.variant_id
WHERE ev.type = 'exposure' AND ev.source IN ('live','demo') AND e.mode = 'adaptive'
ORDER BY ev.experiment_id, ev.source, ev.user_id, ev.created_at, ev.id;

-- Old optimizations could round an arm to zero. It would never reach the
-- sampling threshold. Keep existing visitor pins and transfer just enough
-- new traffic from the largest arms to meet a feasible floor.
-- Preserve only the pre-change weights of affected experiments, never visitor data.
CREATE TABLE optimizer_014_previous_weights (
    variant_id INTEGER PRIMARY KEY REFERENCES variants(id) ON DELETE CASCADE,
    experiment_id INTEGER NOT NULL,
    weight INTEGER NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);
REVOKE ALL ON optimizer_014_previous_weights FROM PUBLIC;

DO $$
DECLARE
    test RECORD;
    donor RECORD;
    floor_pct INTEGER;
    deficit INTEGER;
    transfer INTEGER;
BEGIN
    FOR test IN
        SELECT e.id, COUNT(*)::integer AS arms
        FROM experiments e JOIN variants v ON v.experiment_id=e.id
        WHERE e.mode='adaptive' AND e.status IN ('running','paused')
        GROUP BY e.id HAVING MIN(v.weight) < 5 AND SUM(v.weight)=100
    LOOP
        IF test.arms > 100 THEN
            RAISE WARNING 'Experiment % has more variants than available integer buckets', test.id;
            CONTINUE;
        END IF;
        floor_pct := LEAST(5, 100 / test.arms);
        INSERT INTO optimizer_014_previous_weights (variant_id,experiment_id,weight,updated_at)
            SELECT id,experiment_id,weight,updated_at FROM variants WHERE experiment_id=test.id;
        UPDATE experiments SET min_weight=floor_pct WHERE id=test.id;
        SELECT SUM(GREATEST(0, floor_pct-weight)) INTO deficit FROM variants WHERE experiment_id=test.id;
        UPDATE variants SET weight=floor_pct, updated_at=NOW()
            WHERE experiment_id=test.id AND weight<floor_pct;
        FOR donor IN SELECT id, weight FROM variants
                     WHERE experiment_id=test.id AND weight>floor_pct ORDER BY weight DESC, id
        LOOP
            EXIT WHEN deficit=0;
            transfer := LEAST(deficit, donor.weight-floor_pct);
            UPDATE variants SET weight=weight-transfer, updated_at=NOW() WHERE id=donor.id;
            deficit := deficit-transfer;
        END LOOP;
        IF deficit <> 0 OR (SELECT SUM(weight) FROM variants WHERE experiment_id=test.id) <> 100 THEN
            RAISE EXCEPTION 'Could not safely restore traffic shares for experiment %', test.id;
        END IF;
    END LOOP;
END $$;

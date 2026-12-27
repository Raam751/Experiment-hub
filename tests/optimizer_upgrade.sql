-- psql test for a database that predates the adaptive safeguards.
\set ON_ERROR_STOP on
BEGIN;
CREATE SCHEMA optimizer_upgrade_check;
SET LOCAL search_path TO optimizer_upgrade_check;
\ir ../src/migrations/001_create_users.sql
\ir ../src/migrations/002_create_experiments.sql
\ir ../src/migrations/003_create_variants.sql
\ir ../src/migrations/004_create_events.sql
\ir ../src/migrations/005_create_metrics.sql
\ir ../src/migrations/006_fix_conversion_rate_precision.sql
\ir ../src/migrations/007_guided_workflow.sql
\ir ../src/migrations/008_demo_templates.sql
\ir ../src/migrations/009_generic_experiments.sql
\ir ../src/migrations/010_dashboard_sessions.sql
\ir ../src/migrations/011_workspaces.sql
\ir ../src/migrations/012_assistant_usage.sql
\ir ../src/migrations/013_shared_assistant_usage.sql

INSERT INTO experiments (workspace_id,name,mode,status) VALUES
    (1,'old adaptive','adaptive','running'),(1,'old fixed','fixed','running'),
    (1,'paused many','adaptive','paused');
INSERT INTO variants (experiment_id,name,weight) VALUES
    (1,'A',0),(1,'B',100),(2,'A',0),(2,'B',100);
INSERT INTO variants (experiment_id,name,weight)
    SELECT 3, n::text, CASE WHEN n=1 THEN 100 ELSE 0 END FROM generate_series(1,25) AS n;
INSERT INTO events (experiment_id,variant_id,user_id,type,source) VALUES
    (1,1,'returning','exposure','live'),(1,2,'returning','exposure','live'),
    (1,2,'returning','exposure','demo'),(2,3,'fixed','exposure','live');
\ir ../src/migrations/014_adaptive_optimization.sql
DO $$
BEGIN
    ASSERT (SELECT array_agg(weight ORDER BY id) FROM variants WHERE experiment_id=1) = ARRAY[5,95];
    ASSERT (SELECT array_agg(weight ORDER BY variant_id) FROM optimizer_014_previous_weights WHERE experiment_id=1) = ARRAY[0,100];
    ASSERT NOT EXISTS (SELECT 1 FROM optimizer_014_previous_weights WHERE experiment_id=2);
    ASSERT (SELECT array_agg(weight ORDER BY id) FROM variants WHERE experiment_id=2) = ARRAY[0,100];
    ASSERT (SELECT min_weight FROM experiments WHERE id=3) = 4;
    ASSERT (SELECT MIN(weight)=4 AND SUM(weight)=100 FROM variants WHERE experiment_id=3);
    ASSERT (SELECT COUNT(*) FROM visitor_assignments)=2;
    ASSERT (SELECT variant_id FROM visitor_assignments WHERE source='live')=1;
    ASSERT (SELECT variant_id FROM visitor_assignments WHERE source='demo')=2;
    ASSERT (SELECT COUNT(*) FROM events)=4;
    ASSERT NOT EXISTS (SELECT 1 FROM experiments WHERE optimizer_interval_minutes <> 0);
END $$;
ROLLBACK;
